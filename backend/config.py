"""Settings and the list of collections the service desk keeps in MongoDB."""
import json
import os
from pathlib import Path

from dotenv import load_dotenv

BASE = Path(__file__).resolve().parent
load_dotenv(BASE / ".env")

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017")
DB_NAME = os.getenv("DB_NAME", "primaops_servicedesk")
PORT = int(os.getenv("PORT", "8000"))
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]

SEED_FILE = BASE / "seed_data.json"

# Every sample account signs in with this password, the same as the preview's sign-in screen.
TEST_PASSWORD = os.getenv("TEST_PASSWORD", "Demo2026!")

# Record collections: name -> the field that identifies each record.
ITEMS = {
    "tickets": "id",     # incidents, requests, tasks
    "changes": "id",     # change requests
    "assets": "tag",     # laptops, phones, monitors
    "lic": "id",         # software licences
    "cis": "id",         # configuration items (CMDB)
    "kb": "id",          # knowledge articles
    "problems": "id",    # problem records
    "news": "id",        # news banner posts
    "audits": "id",      # stock audits
    "outbox": "id",      # emails the desk has sent
    "offices": "code",   # countries, offices and helplines
    "appw": "id",        # app version watch list
}

# Single values (lists or objects saved whole).
VALUES = [
    "archive", "licLog", "svc", "catcats", "synclog", "reopens", "miCfg", "fav",
    "svcHome", "vip", "kbSub", "self", "y2025", "cols", "drafts", "counters",
    "_prn",  # printers, their toner levels and open toner requests
]

PREFIX = "c_"          # MongoDB collection for records is c_<name>
STATE = "state"        # single values
SETTINGS = "settings"  # browser settings the UI saves (menu layout, absences, ...)
PEOPLE = "people"      # accounts you can sign in as (password stored as a salted hash)
SESSIONS = "sessions"  # sign-in tokens


def load_seed():
    with open(SEED_FILE, encoding="utf-8") as f:
        return json.load(f)

# Product settings > Users and roles. Saving it also updates the sign-in accounts.
USERS_KEY = "sd.peopleov.v1"
