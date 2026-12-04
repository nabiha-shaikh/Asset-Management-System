# Asset Register

Fixed asset management for multi-company groups. React on the front, Node and Express
on the API, PostgreSQL through Prisma underneath.

Same screens and same design as the prototype: master data, four transaction forms,
nine reports, live asset tags with scannable Code 39 barcodes, and straight line
depreciation calculated on the server.

---

## Running it

You need Node 20 or newer and either Docker or a local PostgreSQL 14+.

### 1. Database

```bash
docker compose up -d          # starts postgres on 5432
```

Or point `DATABASE_URL` at any existing PostgreSQL instance.

### 2. API

```bash
cd server
cp .env.example .env          # then set JWT_SECRET to something long and random
npm install
npx prisma migrate dev --name init
npm run seed                  # 26 assets across 3 companies, plus three user accounts
npm run dev                   # http://localhost:4000
```

### 3. Web

```bash
cd web
npm install
npm run dev                   # http://localhost:5173
```

Vite proxies `/api` to port 4000 in development, so there is nothing else to configure.

### Sign in

| Email                   | Password     | Role       | Can do                              |
| ----------------------- | ------------ | ---------- | ----------------------------------- |
| admin@example.com       | admin1234    | ADMIN      | Everything, including business setup |
| controller@example.com  | control1234  | CONTROLLER | Create assets and transactions       |
| viewer@example.com      | viewer1234   | VIEWER     | Read and export only                 |

Change these before the system goes anywhere near real data.

---

## How it is put together

```
server/
  prisma/schema.prisma     data model, enums, indexes
  prisma/seed.js           demo data
  src/index.js             express app, one error shape for the whole API
  src/auth.js              JWT issue and verify, role guards
  src/db.js                prisma client + Decimal/Date serialisation
  src/lib/depreciation.js  the only place depreciation is calculated
  src/lib/codes.js         asset code reservation
  src/routes/              auth, master, assets, transactions, reports

web/
  src/api.js               fetch wrapper, throws ApiError with per-field messages
  src/components/Form.jsx  schema-driven form engine
  src/components/DataTable.jsx  sorting, filtering, grouping, totals, CSV
  src/components/Shell.jsx nav rail, topbar, scope switch, reference data cache
  src/pages/               one file per section
  src/styles.css           design tokens and the whole visual system
```

### Asset codes

`LAP-AWMIT-0004` is type prefix, owning business, then a running number for that
pair. The number lives in a `CodeSequence` row with a unique constraint on
(assetTypeId, businessId), and it is reserved inside the same transaction that
inserts the asset. Two people saving at the same moment cannot receive the same
code, and a failed insert does not burn a number. The entry form asks the API for
a preview rather than guessing, so the code on the tag is the code that gets saved.

### Depreciation

Straight line, charged from the procurement date, in
`server/src/lib/depreciation.js`. Every figure the UI shows for a saved asset comes
from the API, so reports, the register and any export always agree. The browser
copy of the same function is used only to preview values that have been typed but
not yet saved.

Setting `salvageValue` on an asset floors the book value. It defaults to zero.

### Status transitions

Status is never set by hand. It moves as a side effect of a transaction:

| Action              | Status becomes | On the live register? |
| ------------------- | -------------- | --------------------- |
| Register            | ACTIVE or IDLE | yes                   |
| Repair              | REPAIR         | yes, cost is expensed |
| Sell                | SOLD           | no                    |
| Scrap               | SCRAPPED       | no                    |
| Dispose             | DISPOSED       | no                    |

A movement reads the from side from the register rather than trusting the client,
so movement history can never drift from where the asset actually is. Inter company
transfers are refused without a journal voucher reference.

Disposal freezes net book value into `Disposal.writtenOut`, so re-running the report
next year still shows the amount actually written out.

---

## API

All routes except `/api/health` and `/api/auth/login` need
`Authorization: Bearer <token>`. Errors always come back as
`{ message, fields? }`, where `fields` maps an input name to its message. The form
engine reads it and highlights the input, so a validation rule only has to exist on
the server to be enforced in the UI.

| Method | Path                                          | Notes                             |
| ------ | --------------------------------------------- | --------------------------------- |
| POST   | `/api/auth/login`                             | returns `{ token, user }`         |
| GET    | `/api/auth/me`                                |                                   |
| GET    | `/api/master/businesses`                      |                                   |
| GET,POST | `/api/master/asset-types`                   | POST needs CONTROLLER             |
| GET,POST | `/api/master/authorities`                   | `?business=`                      |
| GET,POST | `/api/master/vendors`                       | includes spend rollup             |
| GET,POST | `/api/master/stations`                      | includes asset count and NBV      |
| GET,POST | `/api/master/employees`                     |                                   |
| GET    | `/api/assets`                                 | `?business= &assetType= &station= &status= &live= &q=` |
| GET    | `/api/assets/next-code`                       | `?assetTypeId= &businessId=`      |
| GET    | `/api/assets/:code`                           | full history                      |
| POST   | `/api/assets`                                 | issues the code                   |
| PATCH  | `/api/assets/:code`                           | detail, location, custodian only  |
| GET,POST | `/api/transactions/activities`              | repair, sell, scrap               |
| GET,POST | `/api/transactions/movements`               |                                   |
| GET,POST | `/api/transactions/disposals`               |                                   |
| GET    | `/api/transactions/disposals/impact/:code`    | `?recovery=` write-off preview    |
| GET    | `/api/reports/overview`                       | dashboard                         |
| GET    | `/api/reports/category`                       | RP-01                             |
| GET    | `/api/reports/summary`                        | RP-02                             |
| GET    | `/api/reports/master`                         | RP-03 and RP-07                   |
| GET    | `/api/reports/vendors`                        | RP-08                             |
| GET    | `/api/reports/stations`                       | RP-09                             |

Movement, activity and disposal reports (RP-04, RP-05, RP-06) read the transaction
list endpoints directly.

Every report accepts `?business=` for the scope switch and `?asOf=YYYY-MM-DD` to
value the register at a past date.

---

## Deploying

```bash
cd web && npm run build       # static files land in web/dist
cd server && npx prisma migrate deploy && npm start
```

Serve `web/dist` from any static host or put it behind the same nginx that proxies
`/api` to the Node process. If the two are on different origins, set `VITE_API_URL`
at build time and add the web origin to `CORS_ORIGIN` on the server.

Before production:

- replace `JWT_SECRET` with a long random value
- delete or change the seeded accounts
- run the API behind HTTPS, since the token travels in a header
- take the usual PostgreSQL backups, because the register is the system of record

---

## Two things still open

**Employees** are a plain table with a create endpoint but no screen. If people come
from an HRMS, replace the table with a sync job and keep the id stable. If not, a
master data screen is about twenty lines using the same `Form` and `DataTable`
components.

**Depreciation method** is straight line only. Reducing balance would be an enum on
`AssetType` plus one more branch in `depreciation()`, which is the only place the
calculation lives. Say which categories need it and it is a small change.
