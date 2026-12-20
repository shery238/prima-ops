# PrimaOps service desk: full-stack project

This is the PrimaOps service desk (the main edition) as a full-stack project:

- **frontend/**: React 18 + Vite 5. It shows exactly the same screens, text and layout as the preview.
- **backend/**: Python FastAPI + MongoDB (motor). It serves every record the screens show and saves every change.
- **backend/seed.py**: loads the same sample data the preview shows: 83 tickets, 82 assets, 227 configuration items, the knowledge base, changes, problems, news, offices and helplines, printers, licences and settings.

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

`backend/.env` is included with working local values. `backend/.env.example` holds the same values for reference.

| Variable | Default | What it's for |
|---|---|---|
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `DB_NAME` | `primaops_servicedesk` | Database name |
| `PORT` | `8000` | Port when you run `python main.py` (uvicorn uses `--port`) |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Front-end addresses allowed to call the API |

### Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

`frontend/.env` is included, with `VITE_API_URL=http://localhost:8000`. If you run the API somewhere else, change it.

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

### Starting again from the sample data

Run `python seed.py` again, or call `POST /api/admin/reset`. Either one wipes PrimaOps' data and loads the sample data fresh.

The sample timestamps are moved forward to the time you seed. That keeps "opened 2 hours ago" and the SLA clocks the same as in the preview.

## How it fits together

1. When the page opens, React calls `GET /api/bootstrap` and gets every record, saved value and setting in one call.
2. The service desk screens (`frontend/src/legacy/`) are the same code as the preview, run inside the React app. They draw the screens from the data the API sent.
3. The screens used to save settings in the browser. `frontend/src/store.js` sends those settings to `/api/settings` instead.
4. Every two seconds, `store.js` checks what has changed and saves it to MongoDB:
   - a new record (for example, a ticket someone raises) is sent with `POST`
   - an edited record is sent with `PUT`
   - a removed record is sent with `DELETE`
   - lists and counters are saved with `PUT /api/state/{key}`
5. **Sign-in:** choosing an account under "Signed in as ..." calls `POST /api/auth/login`. You stay signed in as that person after a reload. The preview has no passwords (Entra ID handles that in the live system), so the API signs you in by name.
6. If the API can't be reached, a red note appears in the bottom-right corner. Changes are sent again when the API is back.

Reference lists that are part of the screens' own logic stay in the screen code. These include the staff directory, the IT team, suppliers, catalogue options and the PowerShell script templates. Every record on screen comes from MongoDB.

## MongoDB collections

| Collection | What's in it | Record key |
|---|---|---|
| `c_tickets` | Incidents, requests and their tasks, notes and approvals | `id` |
| `c_changes` | Change requests | `id` |
| `c_assets` | Laptops, phones, monitors (asset register) | `tag` |
| `c_lic` | Software licences | `id` |
| `c_cis` | Configuration items (CMDB) | `id` |
| `c_kb` | Knowledge articles | `id` |
| `c_problems` | Problem records | `id` |
| `c_news` | News banner posts | `id` |
| `c_audits` | Asset audits | `id` |
| `c_outbox` | Emails the desk has sent | `id` |
| `c_offices` | Countries, offices and helplines | `code` |
| `c_appw` | App version watch list | `id` |
| `state` | Single values: `archive`, `licLog`, `svc`, `catcats`, `synclog`, `reopens`, `miCfg`, `fav`, `svcHome`, `vip`, `kbSub`, `self`, `y2025`, `cols`, `drafts`, `counters`, `_prn` (printers) | key |
| `settings` | Screen settings, such as the menu layout, absences and renamed groups | key |
| `people` | Accounts you can sign in as | name |
| `sessions` | Sign-in tokens | token |

Each record document is stored as `{ _id, _order, data }`. `data` is the record exactly as the screens use it, and `_order` keeps the list order.

## API endpoints

All endpoints are under `http://localhost:8000`. `{name}` is one of: `tickets`, `changes`, `assets`, `lic`, `cis`, `kb`, `problems`, `news`, `audits`, `outbox`, `offices`, `appw`.

### Health and start-up

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Checks the API and MongoDB are up |
| GET | `/api/bootstrap` | Returns everything the screens need: `items` (every collection), `state`, `settings`, `me` (the signed-in person, if a token is sent), `collections`, `values` |

### Records (tickets, assets, knowledge, ...)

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

For example, these all work:
- `GET /api/collections/tickets/items/INC-10234`
- `POST /api/collections/tickets/items`
- `PUT /api/collections/assets/items/2558`
- `DELETE /api/collections/kb/items/{id}`
- `GET /api/collections/offices/items/OXF`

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
| PUT | `/api/settings/{key}` | Saves a setting. Body: `{ "value": "text" }` |
| DELETE | `/api/settings/{key}` | Removes a setting |

### Sign-in

| Method | Path | What it does |
|---|---|---|
| GET | `/api/auth/accounts` | Accounts you can sign in as, grouped: `staff`, `admin`, `it`, `asset`, `audit` |
| POST | `/api/auth/login` | Signs in. Body: `{ "name": "Hannah Clarke" }`. Returns `{ token, user }` |
| GET | `/api/auth/me` | The signed-in person. Header: `Authorization: Bearer <token>` |
| POST | `/api/auth/logout` | Signs out (ends the token) |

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
    seed_data.json     The sample data the preview shows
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
      legacy/          The service desk screens: app.css, body.html, script1-3.js
```
