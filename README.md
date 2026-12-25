# PrimaOps service desk: full-stack project

This is the PrimaOps service desk (the main edition) as a full-stack project:

- **frontend/**: React 18 + Vite 5. Same screens, text, layout and colours as the preview.
- **backend/**: Python FastAPI + MongoDB (motor). It serves every record the screens show and saves every change.
- **backend/seed.py**: loads the data the preview shows today, taken from your saved preview. That's 203 tickets, 6 changes, 72 assets, 6 software licences, 182 configuration items, 8 knowledge articles, 4 problems, 5 news posts, 2 audits, 8 watched apps, your 34 saved settings and 42 sign-in accounts.

Countries and offices are exactly the five you have: **UK (Perivale), Ireland (Dublin), UAE (Dubai), Saudi Arabia (Riyadh) and South Africa (Johannesburg)**. No other countries are added. As in the preview, no phone numbers are stored for them.

## What you need

- Python 3.10 or newer
- Node.js 18 or newer
- MongoDB 6 or newer, running on `mongodb://localhost:27017`. To use MongoDB Atlas instead, put your connection string in `backend/.env`.

## Setup

### Backend

```bash
cd backend
pip install -r requirements.txt
python seed.py
uvicorn main:app --reload
```

The API runs on http://localhost:8000, with interactive docs at http://localhost:8000/docs.

`backend/.env` is included with working local values. `backend/.env.example` has the same values for reference.

| Variable | Default | What it's for |
|---|---|---|
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `DB_NAME` | `primaops_servicedesk` | Database name |
| `PORT` | `8000` | Port when you run `python main.py` (uvicorn uses `--port`) |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Front-end addresses allowed to call the API |
| `TEST_PASSWORD` | `Demo2026!` | Password for every sample account, set when you run `seed.py` |

### Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

`frontend/.env` is included, with `VITE_API_URL=http://localhost:8000`. `frontend/.env.example` has the same line. If you run the API somewhere else, change it.

### Signing in

The sign-in screen works the same as the preview:

- **Email and password:** any account's email, such as `hannah.clarke@demo.local` or `jordan.blake@demo.local`. The password is `Demo2026!`.
- **Pick an account:** click a name.

Either way, the API signs you in and you stay signed in after a reload. Passwords are stored as salted PBKDF2 hashes, never as plain text.

| Group | Accounts |
|---|---|
| End users | Niamh Byrne, Ciaran Doyle, Daan de Vries, Sanne Bakker, Omar Haddad, Layla Mansour, Hannah Clarke, Marcus Bell, Tom Walsh, Jo Turner, Laura Price, Omar Farouk, Chris Lane, Grace Ellis, Ben Harris, Ella Morgan, Aisha Khan (and six more staff in the directory) |
| IT staff | Jordan Blake (super admin), Helen Carter (IT manager), James Patel, Priya Shah, Dan Okafor, Sam Reid, Mo Ahmed, Ellie Grant |
| Approvers | Amy Ward, James Fry, Leah Brooks, Mark Ellison, Nadia Rahman, Paul Hughes, Rachel Green, Steve Cole |
| Asset management | Kate Lewis, Raj Mehta |
| Internal audit | Alex Morgan |

### Adding people and changing roles

Sign in as Jordan Blake and open **⚙ Product settings**. The **Users and roles** section lets you change anyone's role, department, team and admin level (Automatic, None, or L1 to L5), add new people and remove people.

Saving there also updates the sign-in accounts in MongoDB:

- **Someone new** can sign in straight away, by picking their name or with `first.last@demo.local` and `Demo2026!`.
- **Someone removed** can no longer sign in, and any session they had is ended.

### Run the frontend demo locally

The demo mode loads the checked-in sample seed data directly into the frontend. It does not call or change the backend; demo changes are temporary and reset when the page is reloaded.

In PowerShell, from the project root:

```powershell
cd frontend
$env:VITE_DEMO_MODE = "true"
npm run dev
```

Open http://localhost:5173. To return to the API-backed app, stop the dev server and run `Remove-Item Env:VITE_DEMO_MODE` before starting it again.

### Deploy a static demo to Vercel

The FastAPI backend does not need to be deployed for the demo. The Vercel project uses the repository root and the included `vercel.json` to build the frontend while bundling the existing `backend/seed_data.json`.

In the Vercel project settings, add the environment variable `VITE_DEMO_MODE=true` for the environments you want to demo, then deploy. The seed data is shown without a database or API connection. Demo edits only last until the page is reloaded.

For an API-backed deployment instead, set `VITE_DEMO_MODE=false` and `VITE_API_URL` to the deployed API URL. Configure `CORS_ORIGINS` on that API to allow the Vercel site. The backend code and behavior remain unchanged.

### Client demo with sign-in (Vercel and MongoDB Atlas)

The demo data stays in the frontend. `api/index.py` is a small backend that stores only user accounts, in the `users` collection. The admin signs in to add, deactivate or delete users, and each user signs in to see the demo.

In the Vercel project, set these Environment Variables, then redeploy:

| Variable | Value |
|---|---|
| `VITE_DEMO_MODE` | `true` |
| `VITE_AUTH` | `true` (without it, the site opens with no sign-in) |
| `MONGO_URI` | The Atlas `mongodb+srv://` connection string |
| `ADMIN_EMAIL` | The admin's email |
| `ADMIN_PASSWORD` | At least 10 characters |
| `AUTH_SECRET` | Random text, at least 32 characters |
| `PORTAL_DB_NAME` | Optional, default `primaops_portal` |

The full data API in `backend/` is not deployed. It has no sign-in protection on its data endpoints.

To run it locally, put `MONGO_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `AUTH_SECRET` in `backend/.env`, then from the project root:

```powershell
pip install -r requirements.txt uvicorn
python -m uvicorn index:app --app-dir api --port 8001
```

In a second terminal:

```powershell
cd frontend
$env:VITE_DEMO_MODE = "true"
$env:VITE_AUTH = "true"
npm run dev
```

### Starting again from the sample data

Run `python seed.py` again, or call `POST /api/admin/reset`. Either one wipes PrimaOps' data and loads the sample data fresh.

The sample timestamps are moved forward to the time you seed. That keeps "opened 2 hours ago" and the SLA clocks reading the same as in the preview.

## How it fits together

1. When the page opens, React calls `GET /api/bootstrap` and gets every record, saved value and setting in one call.
2. The service desk screens (`frontend/src/legacy/`) are the same code as the preview, run inside the React app. They draw the screens from the data the API sent.
3. The screens used to save settings in the browser. `frontend/src/store.js` sends those to `/api/settings` instead.
4. Assets and software licences load just after the first screen is drawn, the same moment as in the preview, so the devices look identical.
5. Every two seconds, `store.js` checks what has changed and saves it to MongoDB:
   - a new record (for example, a ticket someone raises) is sent with `POST`
   - an edited record is sent with `PUT`
   - a removed record is sent with `DELETE`
   - lists and counters are saved with `PUT /api/state/{key}`
6. If the API can't be reached, a red note appears in the bottom-right corner. Changes are sent again when the API is back.

Reference lists that are part of the screens' own logic stay in the screen code. These include the staff directory, the IT team, suppliers, catalogue options and the PowerShell script templates. Every record on screen comes from MongoDB.

Copilot, the AI agent and the grammar check use the built-in answers in this project, because the preview's AI connection only exists inside Claude. Downloads (reports, CSV files, scripts) save straight to your computer.

## MongoDB collections

| Collection | What's in it | Record key |
|---|---|---|
| `c_tickets` | Incidents, requests and their tasks, notes and approvals | `id` |
| `c_changes` | Change requests | `id` |
| `c_assets` | Laptops, phones, monitors and other kit (asset register) | `tag` |
| `c_lic` | Software licences | `id` |
| `c_cis` | Configuration items (CMDB) | `id` |
| `c_kb` | Knowledge articles | `id` |
| `c_problems` | Problem records | `id` |
| `c_news` | News banner posts | `id` |
| `c_audits` | Asset audits | `id` |
| `c_outbox` | Emails the desk has sent | `id` |
| `c_offices` | Countries, offices and helplines (your five) | `code` |
| `c_appw` | App version watch list | `id` |
| `state` | Single values: `archive`, `licLog`, `svc`, `catcats`, `synclog`, `reopens`, `miCfg`, `fav`, `svcHome`, `vip`, `kbSub`, `self`, `y2025`, `cols`, `drafts`, `counters`, `_prn` (printers) | key |
| `settings` | Screen settings: menu layout, absences, renamed groups, backup, automations, rules, on-call and the rest | key |
| `people` | Accounts you can sign in as, with hashed passwords | name |
| `sessions` | Sign-in tokens | token |

Each record document is stored as `{ _id, _order, data }`. `data` is the record exactly as the screens use it, and `_order` keeps the list order.

## API endpoints

All endpoints are under `http://localhost:8000`. `{name}` is one of: `tickets`, `changes`, `assets`, `lic`, `cis`, `kb`, `problems`, `news`, `audits`, `outbox`, `offices`, `appw`.

### Health and start-up

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Checks the API and MongoDB are up |
| GET | `/api/bootstrap` | Returns everything the screens need: `items` (every collection), `state`, `settings`, `me` (the signed-in person, if a token is sent), `collections`, `values` |

### Records (tickets, assets, knowledge and the rest)

| Method | Path | What it does |
|---|---|---|
| GET | `/api/collections` | Lists the collections, each with its key field and record count |
| GET | `/api/collections/{name}/items` | Lists records in order. Optional: `q` (text search), `skip`, `limit` |
| GET | `/api/collections/{name}/items/{id}` | Gets one record |
| POST | `/api/collections/{name}/items` | Creates a record (201). Body: the record, which must include its key field. Optional `position=start` or `end`. Gives 409 if the record already exists |
| PUT | `/api/collections/{name}/items/{id}` | Replaces a record, or creates it if it's missing |
| PATCH | `/api/collections/{name}/items/{id}` | Changes some fields of a record |
| DELETE | `/api/collections/{name}/items/{id}` | Deletes a record (204) |
| PUT | `/api/collections/{name}/order` | Sets the list order. Body: `{ "ids": [...] }` |
| PUT | `/api/collections/{name}/items` | Replaces the whole collection. Body: `{ "items": [...] }` |

For example:
- `GET /api/collections/tickets/items/INC-10239`
- `POST /api/collections/tickets/items`
- `PUT /api/collections/assets/items/2562`
- `DELETE /api/collections/kb/items/{id}`
- `GET /api/collections/offices/items/PRV`

### Single values

| Method | Path | What it does |
|---|---|---|
| GET | `/api/state` | All saved values |
| GET | `/api/state/{key}` | One value |
| PUT | `/api/state/{key}` | Saves a value. Body: `{ "value": ... }` |
| DELETE | `/api/state/{key}` | Removes a value |

### Screen settings

| Method | Path | What it does |
|---|---|---|
| GET | `/api/settings` | All settings |
| GET | `/api/settings/{key}` | One setting |
| PUT | `/api/settings/{key}` | Saves a setting. Body: `{ "value": "text" }`. Saving `sd.peopleov.v1` (Users and roles) also adds, updates or removes sign-in accounts |
| DELETE | `/api/settings/{key}` | Removes a setting |

### Sign-in

| Method | Path | What it does |
|---|---|---|
| GET | `/api/auth/accounts` | Accounts you can sign in as, grouped: `staff`, `admin`, `it`, `approver`, `asset`, `audit` |
| POST | `/api/auth/login` | Signs in. Body: `{ "email": "hannah.clarke@demo.local", "password": "Demo2026!" }`, or `{ "name": "Hannah Clarke" }` for "Pick an account". Returns `{ token, user }`. A wrong password gives 401 |
| GET | `/api/auth/me` | The signed-in person. Header: `Authorization: Bearer <token>` |
| POST | `/api/auth/logout` | Signs out and deletes the token (204) |

### Admin

| Method | Path | What it does |
|---|---|---|
| POST | `/api/admin/reset` | Wipes PrimaOps' data and loads the sample data again |

## Project layout

```
project/
  README.md
  backend/
    main.py            FastAPI app and every endpoint
    config.py          Settings and the list of collections
    db.py              MongoDB connection (motor)
    seeding.py         Loads the sample data (used by seed.py and /api/admin/reset)
    seed.py            python seed.py
    seed_data.json     The data your preview shows today
    requirements.txt
    .env, .env.example
  frontend/
    index.html
    package.json, package-lock.json
    vite.config.js
    .env, .env.example
    src/
      main.jsx         Starts React
      App.jsx          Loads data from the API, then shows the service desk
      api.js           axios client and API calls
      store.js         Saves settings and changes to the API
      collections.json Which collections and values are synced
      po.css           Loading and error screens
      legacy/          The service desk screens: app.css, body.html, script1-4.js
```
