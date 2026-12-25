"""Login and user accounts for the client demo. Vercel runs this file as the backend.

Only user accounts are stored (MongoDB collection "users"). The demo tickets, assets and
so on stay inside the frontend.

Run locally:  python -m uvicorn index:app --app-dir api --port 8001
"""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from pymongo import MongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError

try:  # Local runs read backend/.env. On Vercel the values come from Environment Variables.
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / "backend" / ".env")
except ImportError:
    pass

TOKEN_HOURS = 12
MAX_FAILS = 10
LOCK_SECONDS = 15 * 60
EMAIL_RE = re.compile(r"^[^@\s/]+@[^@\s/]+\.[^@\s/]+$")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
_client = None


def setting(name: str, min_length: int = 1) -> str:
    value = os.getenv(name, "")
    if len(value) < min_length:
        raise HTTPException(503, f"Server setup: {name} is missing or shorter than {min_length} characters")
    return value


def users():
    global _client
    if _client is None:
        _client = MongoClient(setting("MONGO_URI"), serverSelectionTimeoutMS=8000)
    return _client[os.getenv("PORTAL_DB_NAME", "primaops_portal")]["users"]


@app.exception_handler(PyMongoError)
def database_down(_: Request, exc: PyMongoError):
    print("Database error:", type(exc).__name__, exc)
    return JSONResponse({"detail": "Can't reach the database. Check MONGO_URI and Atlas Network Access."}, 503)


# ---------- passwords and tokens ----------

def hash_password(password: str, salt: bytes) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 200_000).hex()


def password_fields(password: str) -> dict:
    salt = secrets.token_bytes(16)
    return {"salt": salt.hex(), "password_hash": hash_password(password, salt)}


def sign(text: str) -> str:
    return hmac.new(setting("AUTH_SECRET", 32).encode(), text.encode(), hashlib.sha256).hexdigest()


def same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def make_token(data: dict) -> str:
    body = {**data, "exp": int(time.time()) + TOKEN_HOURS * 3600}
    encoded = base64.urlsafe_b64encode(json.dumps(body).encode()).decode()
    return f"{encoded}.{sign(encoded)}"


def admin_email() -> str:
    return setting("ADMIN_EMAIL").strip().lower()


def admin_version() -> str:
    # Changing ADMIN_PASSWORD signs the admin out everywhere.
    return sign("admin:" + setting("ADMIN_PASSWORD", 10))


def current(authorization: Optional[str] = Header(None)) -> dict:
    """The signed-in account. Checked against the database on every call, so deactivating works at once."""
    expired = HTTPException(401, "Please sign in again")
    encoded, _, signature = (authorization or "").removeprefix("Bearer ").partition(".")
    if not encoded or not same(signature, sign(encoded)):
        raise expired
    data = json.loads(base64.urlsafe_b64decode(encoded))
    if data["exp"] < time.time():
        raise expired
    if data["role"] == "admin":
        if data["sub"] != admin_email() or data["v"] != admin_version():
            raise expired
        return {"email": data["sub"], "name": "Admin", "role": "admin"}
    user = users().find_one({"_id": data["sub"]})
    if not user or not user["active"] or user["version"] != data["v"]:
        raise expired
    return {"email": user["_id"], "name": user["name"], "role": "user"}


def admin_only(me: dict = Depends(current)) -> dict:
    if me["role"] != "admin":
        raise HTTPException(403, "Admin only")
    return me


# ---------- models ----------

class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class UserIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(max_length=200)
    password: str = Field(min_length=8, max_length=200)


class UserPatch(BaseModel):
    active: Optional[bool] = None
    password: Optional[str] = Field(None, min_length=8, max_length=200)


def public(user: dict) -> dict:
    return {"email": user["_id"], "name": user["name"], "active": user["active"],
            "created_at": user["created_at"], "last_login": user.get("last_login")}


# ---------- endpoints ----------

@app.post("/api/portal/login")
def login(body: LoginIn):
    email = body.email.strip().lower()
    wrong = HTTPException(401, "Wrong email or password")
    if email == admin_email():
        if not same(body.password, setting("ADMIN_PASSWORD", 10)):
            time.sleep(1)
            raise wrong
        return {"token": make_token({"sub": email, "role": "admin", "v": admin_version()}),
                "user": {"email": email, "name": "Admin", "role": "admin"}}

    col = users()
    user = col.find_one({"_id": email})
    if user and user.get("locked_until", 0) > time.time():
        raise HTTPException(429, "Too many wrong passwords. Try again in 15 minutes.")
    if not user or not same(hash_password(body.password, bytes.fromhex(user["salt"])), user["password_hash"]):
        if user:
            after = col.find_one_and_update({"_id": email}, {"$inc": {"fails": 1}}, return_document=ReturnDocument.AFTER)
            if after and after["fails"] >= MAX_FAILS:
                col.update_one({"_id": email}, {"$set": {"fails": 0, "locked_until": time.time() + LOCK_SECONDS}})
        time.sleep(1)
        raise wrong
    if not user["active"]:
        raise HTTPException(403, "This account has been deactivated")
    col.update_one({"_id": email}, {"$set": {"fails": 0, "last_login": int(time.time() * 1000)}})
    return {"token": make_token({"sub": email, "role": "user", "v": user["version"]}),
            "user": {"email": email, "name": user["name"], "role": "user"}}


@app.get("/api/portal/me")
def me(account: dict = Depends(current)):
    return account


@app.get("/api/portal/users", dependencies=[Depends(admin_only)])
def list_users():
    return [public(u) for u in users().find().sort("created_at", -1)]


@app.post("/api/portal/users", status_code=201, dependencies=[Depends(admin_only)])
def create_user(body: UserIn):
    email = body.email.strip().lower()
    name = body.name.strip()
    if not EMAIL_RE.match(email) or not name:
        raise HTTPException(422, "Enter a name and a valid email address")
    if email == admin_email():
        raise HTTPException(409, "That's the admin email. Use a different one.")
    user = {"_id": email, "name": name, "active": True, "version": 1,
            "created_at": int(time.time() * 1000), **password_fields(body.password)}
    try:
        users().insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(409, "A user with that email already exists")
    return public(user)


@app.patch("/api/portal/users/{email}", dependencies=[Depends(admin_only)])
def update_user(email: str, body: UserPatch):
    changes = {}
    if body.active is not None:
        changes["active"] = body.active
    if body.password:
        changes.update(password_fields(body.password), fails=0, locked_until=0)
    if not changes:
        raise HTTPException(422, "Nothing to change")
    # A new version signs the user out of any open session.
    user = users().find_one_and_update({"_id": email.lower()}, {"$set": changes, "$inc": {"version": 1}},
                                       return_document=ReturnDocument.AFTER)
    if not user:
        raise HTTPException(404, "No such user")
    return public(user)


@app.delete("/api/portal/users/{email}", status_code=204, dependencies=[Depends(admin_only)])
def delete_user(email: str):
    if not users().delete_one({"_id": email.lower()}).deleted_count:
        raise HTTPException(404, "No such user")
