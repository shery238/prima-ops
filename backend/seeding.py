"""Loads seed_data.json into MongoDB. Used by seed.py and POST /api/admin/reset."""
import json
import time

import config

LOW, HIGH = 1_500_000_000_000, 2_100_000_000_000  # epoch milliseconds between 2017 and 2036


def shift(value, delta):
    """Move every timestamp forward so 'opened 2 hours ago' still reads that way today."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)) and LOW <= value <= HIGH:
        return type(value)(value + delta)
    if isinstance(value, list):
        return [shift(v, delta) for v in value]
    if isinstance(value, dict):
        return {k: shift(v, delta) for k, v in value.items()}
    return value


def shift_setting(text, delta):
    try:
        parsed = json.loads(text)
    except (TypeError, ValueError):
        return text
    if not isinstance(parsed, (dict, list)):
        return text
    return json.dumps(shift(parsed, delta), separators=(",", ":"), ensure_ascii=False)


async def seed(db):
    data = config.load_seed()
    delta = int(time.time() * 1000) - int(data["dump_now"])
    counts = {}
    for name, key in config.ITEMS.items():
        coll = db[config.PREFIX + name]
        await coll.delete_many({})
        docs = []
        for i, item in enumerate(data["items"].get(name, [])):
            item = shift(item, delta)
            docs.append({"_id": str(item[key]), "_order": i, "data": item})
        if docs:
            await coll.insert_many(docs)
        counts[name] = len(docs)
    await db[config.STATE].delete_many({})
    vals = [{"_id": k, "value": shift(v, delta)} for k, v in data["state"].items()]
    if vals:
        await db[config.STATE].insert_many(vals)
    counts["state"] = len(vals)
    await db[config.SETTINGS].delete_many({})
    sets = [{"_id": k, "value": shift_setting(v, delta)} for k, v in data["settings"].items()]
    if sets:
        await db[config.SETTINGS].insert_many(sets)
    counts["settings"] = len(sets)
    await db[config.PEOPLE].delete_many({})
    await db[config.PEOPLE].insert_many([{"_id": p["name"], **p} for p in data["people"]])
    counts["people"] = len(data["people"])
    await db[config.SESSIONS].delete_many({})
    return counts
