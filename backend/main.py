"""PrimaOps service desk API (FastAPI + MongoDB).

Start:  uvicorn main:app --reload
Docs:   http://localhost:8000/docs
"""
import hashlib
import json
import hmac
import re
import secrets
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import Body, FastAPI, Header, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pymongo import UpdateOne

import config
from db import db
from seeding import seed

app = FastAPI(title="PrimaOps service desk API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

KEY_RE = re.compile(r"^[A-Za-z0-9_.\-]{1,120}$")


# ---------- helpers ----------

def coll_for(name: str):
    if name not in config.ITEMS:
        raise HTTPException(404, f"Unknown collection '{name}'. Known: {', '.join(config.ITEMS)}")
    return db[config.PREFIX + name], config.ITEMS[name]


def check_key(key: str, what: str):
    if not KEY_RE.match(key):
        raise HTTPException(400, f"{what} '{key}' has characters that aren't allowed")


def check_value_key(key: str):
    if key not in config.VALUES:
        raise HTTPException(404, f"Unknown value '{key}'. Known: {', '.join(config.VALUES)}")


async def ordered(name: str, query: Optional[dict] = None, skip: int = 0, limit: int = 0):
    coll, _ = coll_for(name)
    cur = coll.find(query or {}).sort("_order", 1).skip(skip)
    if limit:
        cur = cur.limit(limit)
    return [d["data"] async for d in cur]


async def next_order(coll, at_start: bool) -> float:
    doc = await coll.find_one(sort=[("_order", 1 if at_start else -1)])
    if not doc:
        return 0
    return doc["_order"] - 1 if at_start else doc["_order"] + 1


async def user_from_token(authorization: Optional[str]):
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    sess = await db[config.SESSIONS].find_one({"_id": token})
    if not sess:
        return None
    person = await db[config.PEOPLE].find_one({"_id": sess["name"]})
    return person_out(person) if person else None


def person_out(p: dict) -> dict:
    return {"name": p["name"], "email": p.get("email", ""), "dept": p.get("dept", ""), "country": p.get("country", ""),
            "group": p.get("group", "staff"), "role": p.get("role", "")}


def password_ok(person: dict, password: str) -> bool:
    salt, want = person.get("salt", ""), person.get("password_hash", "")
    got = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 200_000).hex() if salt else ""
    return bool(want) and hmac.compare_digest(got, want)


# ---------- models ----------

class ValueIn(BaseModel):
    value: Any


class SettingIn(BaseModel):
    value: str


class OrderIn(BaseModel):
    ids: list[str]


class BulkIn(BaseModel):
    items: list[dict]


class LoginIn(BaseModel):
    name: Optional[str] = None       # "Pick an account" on the sign-in screen
    email: Optional[str] = None      # email and password form on the sign-in screen
    password: Optional[str] = None


# ---------- health and bootstrap ----------

@app.get("/api/health")
async def health():
    await db.command("ping")
    return {"ok": True, "db": config.DB_NAME, "time": datetime.now(timezone.utc).isoformat()}


@app.get("/api/bootstrap")
async def bootstrap(authorization: Optional[str] = Header(None)):
    """Everything the UI needs to draw its first screen, in one call."""
    items = {name: await ordered(name) for name in config.ITEMS}
    state = {d["_id"]: d["value"] async for d in db[config.STATE].find({})}
    settings = {d["_id"]: d["value"] async for d in db[config.SETTINGS].find({})}
    return {
        "items": items,
        "state": state,
        "settings": settings,
        "me": await user_from_token(authorization),
        "collections": config.ITEMS,
        "values": config.VALUES,
    }


# ---------- record collections (tickets, assets, kb, ...) ----------

@app.get("/api/collections")
async def list_collections():
    out = []
    for name, key in config.ITEMS.items():
        out.append({"name": name, "key": key, "count": await db[config.PREFIX + name].count_documents({})})
    return out


@app.get("/api/collections/{name}/items")
async def list_items(name: str, q: Optional[str] = Query(None, description="Text to look for in any field"),
                     skip: int = Query(0, ge=0), limit: int = Query(0, ge=0, le=5000)):
    items = await ordered(name, None, skip if not q else 0, limit if not q else 0)
    if q:
        needle = q.lower()
        items = [i for i in items if needle in str(i).lower()]
        items = items[skip: skip + limit] if limit else items[skip:]
    return items


@app.get("/api/collections/{name}/items/{item_id}")
async def get_item(name: str, item_id: str):
    coll, _ = coll_for(name)
    doc = await coll.find_one({"_id": item_id})
    if not doc:
        raise HTTPException(404, f"{name} '{item_id}' not found")
    return doc["data"]


@app.post("/api/collections/{name}/items", status_code=201)
async def create_item(name: str, item: dict = Body(...), position: str = Query("end", pattern="^(start|end)$")):
    coll, key = coll_for(name)
    if item.get(key) in (None, ""):
        raise HTTPException(422, f"A {name} record needs a '{key}'")
    item_id = str(item[key])
    if await coll.find_one({"_id": item_id}, {"_id": 1}):
        raise HTTPException(409, f"{name} '{item_id}' already exists")
    await coll.insert_one({"_id": item_id, "_order": await next_order(coll, position == "start"), "data": item})
    return item


@app.put("/api/collections/{name}/items/{item_id}")
async def update_item(name: str, item_id: str, item: dict = Body(...)):
    coll, key = coll_for(name)
    item[key] = item.get(key, item_id)
    if str(item[key]) != item_id:
        raise HTTPException(422, f"The '{key}' in the body doesn't match the address")
    res = await coll.update_one({"_id": item_id}, {"$set": {"data": item}})
    if res.matched_count == 0:
        await coll.insert_one({"_id": item_id, "_order": await next_order(coll, False), "data": item})
    return item


@app.patch("/api/collections/{name}/items/{item_id}")
async def patch_item(name: str, item_id: str, changes: dict = Body(...)):
    coll, key = coll_for(name)
    doc = await coll.find_one({"_id": item_id})
    if not doc:
        raise HTTPException(404, f"{name} '{item_id}' not found")
    changes.pop(key, None)
    data = {**doc["data"], **changes}
    await coll.update_one({"_id": item_id}, {"$set": {"data": data}})
    return data


@app.delete("/api/collections/{name}/items/{item_id}", status_code=204)
async def delete_item(name: str, item_id: str):
    coll, _ = coll_for(name)
    res = await coll.delete_one({"_id": item_id})
    if res.deleted_count == 0:
        raise HTTPException(404, f"{name} '{item_id}' not found")
    return Response(status_code=204)


@app.put("/api/collections/{name}/order")
async def set_order(name: str, body: OrderIn):
    coll, _ = coll_for(name)
    if body.ids:
        await coll.bulk_write([UpdateOne({"_id": i}, {"$set": {"_order": n}}) for n, i in enumerate(body.ids)], ordered=False)
    return {"ok": True, "count": len(body.ids)}


@app.put("/api/collections/{name}/items")
async def replace_all(name: str, body: BulkIn):
    """Replace the whole collection in one go (the UI uses this after big changes)."""
    coll, key = coll_for(name)
    docs = []
    seen = set()
    for i, item in enumerate(body.items):
        if item.get(key) in (None, ""):
            raise HTTPException(422, f"Record {i} has no '{key}'")
        item_id = str(item[key])
        if item_id in seen:
            raise HTTPException(422, f"'{item_id}' appears twice")
        seen.add(item_id)
        docs.append({"_id": item_id, "_order": i, "data": item})
    await coll.delete_many({})
    if docs:
        await coll.insert_many(docs)
    return {"ok": True, "count": len(docs)}


# ---------- single values (archive, favourites, counters, ...) ----------

@app.get("/api/state")
async def list_state():
    return {d["_id"]: d["value"] async for d in db[config.STATE].find({})}


@app.get("/api/state/{key}")
async def get_state(key: str):
    check_value_key(key)
    doc = await db[config.STATE].find_one({"_id": key})
    if not doc:
        raise HTTPException(404, f"'{key}' has no value yet")
    return {"key": key, "value": doc["value"]}


@app.put("/api/state/{key}")
async def put_state(key: str, body: ValueIn):
    check_value_key(key)
    await db[config.STATE].update_one({"_id": key}, {"$set": {"value": body.value}}, upsert=True)
    return {"key": key, "value": body.value}


@app.delete("/api/state/{key}", status_code=204)
async def delete_state(key: str):
    check_value_key(key)
    await db[config.STATE].delete_one({"_id": key})
    return Response(status_code=204)


# ---------- UI settings (menu layout, absences, renamed groups, ...) ----------

@app.get("/api/settings")
async def list_settings():
    return {d["_id"]: d["value"] async for d in db[config.SETTINGS].find({})}


@app.get("/api/settings/{key}")
async def get_setting(key: str):
    check_key(key, "Setting")
    doc = await db[config.SETTINGS].find_one({"_id": key})
    if not doc:
        raise HTTPException(404, f"Setting '{key}' not found")
    return {"key": key, "value": doc["value"]}


@app.put("/api/settings/{key}")
async def put_setting(key: str, body: SettingIn):
    check_key(key, "Setting")
    await db[config.SETTINGS].update_one({"_id": key}, {"$set": {"value": body.value}}, upsert=True)
    if key == config.USERS_KEY:
        await sync_people(body.value)
    return {"key": key, "value": body.value}


ROLE_GROUP = {"Staff": "staff", "IT agent": "it", "Team leader": "it", "IT manager": "it", "System admin": "admin",
              "Asset management": "asset", "Auditor": "audit"}


async def sync_people(text: str):
    """Keeps sign-in accounts in step with Product settings > Users and roles."""
    try:
        changes = json.loads(text or "{}")
    except ValueError:
        return
    if not isinstance(changes, dict):
        return
    for name, u in changes.items():
        if not isinstance(u, dict):
            continue
        if u.get("removed"):
            await db[config.PEOPLE].delete_one({"_id": name})
            await db[config.SESSIONS].delete_many({"name": name})
            continue
        role = u.get("role")
        if not role:
            continue
        group = ROLE_GROUP.get(role, "staff")
        fields = {"group": group, "role": "" if role == "Staff" else ("Super admin" if role == "System admin" else role),
                  "dept": u.get("dept") or ("IT" if group in ("it", "admin", "asset") else "")}
        if u.get("country"):
            fields["country"] = u["country"]
        if await db[config.PEOPLE].find_one({"_id": name}):
            await db[config.PEOPLE].update_one({"_id": name}, {"$set": fields})
        else:
            salt = secrets.token_bytes(16)
            pw = hashlib.pbkdf2_hmac("sha256", config.TEST_PASSWORD.encode(), salt, 200_000).hex()
            email = ".".join(name.lower().split()) + "@demo.local"
            await db[config.PEOPLE].insert_one({"_id": name, "name": name, "email": email, **fields,
                                                "salt": salt.hex(), "password_hash": pw})


@app.delete("/api/settings/{key}", status_code=204)
async def delete_setting(key: str):
    check_key(key, "Setting")
    await db[config.SETTINGS].delete_one({"_id": key})
    return Response(status_code=204)


# ---------- sign-in (prototype accounts, as in the UI's "Pick an account") ----------

@app.get("/api/auth/accounts")
async def accounts():
    groups = {"staff": [], "admin": [], "it": [], "approver": [], "asset": [], "audit": []}
    async for p in db[config.PEOPLE].find({}):
        groups.setdefault(p.get("group", "staff"), []).append(person_out(p))
    return groups


@app.post("/api/auth/login")
async def login(body: LoginIn):
    if body.email:
        person = await db[config.PEOPLE].find_one({"email": body.email.strip().lower()})
        if not person or not password_ok(person, body.password or ""):
            raise HTTPException(401, "Wrong email or password. The test password is Demo2026!")
    elif body.name:
        person = await db[config.PEOPLE].find_one({"_id": body.name})
        if not person:
            raise HTTPException(401, f"There's no account for '{body.name}'")
    else:
        raise HTTPException(422, "Send an email and password, or the name of an account")
    token = secrets.token_urlsafe(32)
    await db[config.SESSIONS].insert_one({"_id": token, "name": person["name"], "at": datetime.now(timezone.utc)})
    return {"token": token, "user": person_out(person)}


@app.get("/api/auth/me")
async def me(authorization: Optional[str] = Header(None)):
    user = await user_from_token(authorization)
    if not user:
        raise HTTPException(401, "Not signed in")
    return user


@app.post("/api/auth/logout", status_code=204)
async def logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.lower().startswith("bearer "):
        await db[config.SESSIONS].delete_one({"_id": authorization.split(" ", 1)[1].strip()})
    return Response(status_code=204)


# ---------- admin ----------

@app.post("/api/admin/reset")
async def reset():
    """Wipe PrimaOps' data and load the sample data again (same as running seed.py)."""
    return {"ok": True, "counts": await seed(db)}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=config.PORT, reload=True)
