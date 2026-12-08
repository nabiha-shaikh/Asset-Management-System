# Asset Register

Fixed asset management for multi-company groups. The application uses React for
the web interface, Node.js and Express for the API, and PostgreSQL through Prisma.

## Features

- Manage assets, businesses, asset types, vendors, employees, stations, and authorities.
- Suspend, restore, or permanently delete portal user accounts.
- Record repairs, movements, disposals, and other asset transactions.
- View asset registers and reports, and export table data to CSV.
- Generate a QR code from each asset code. The QR code links to the asset page.
- Print all asset QR labels on a generic A4, 3-column by 8-row layout, or save them
  as a PDF through the browser print dialog.
- Require a password and a six-digit email verification code when portal users sign in.
- Restrict user access by role and, where configured, by business.

## Requirements

- Node.js 20 or newer
- PostgreSQL 14 or newer, either local or hosted
- Docker, if you want to run the included local PostgreSQL container

## Local setup

### 1. Start PostgreSQL

From the project root:

```bash
docker compose up -d
```

Alternatively, use an existing PostgreSQL database and set its connection string
as `DATABASE_URL` in `server/.env`.

### 2. Configure and start the API

Copy `server/.env.example` to `server/.env`. Use `copy` instead of `cp` in
Windows Command Prompt:

```bash
cd server
cp .env.example .env
```

Set the required values in `server/.env`:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Private signing key for login tokens |
| `CREDENTIALS_ENCRYPTION_KEY` | Private 32-byte Base64 key for encrypted asset credentials |
| `PORT` | API port; defaults to `4000` |
| `CORS_ORIGIN` | Web application origin; local default is `http://localhost:5173` |
| `SMTP_HOST` | Outgoing email server; for Google Workspace, use `smtp.gmail.com` |
| `SMTP_PORT` | SMTP port; Google Workspace commonly uses `587` |
| `SMTP_SECURE` | Use `false` with port `587` |
| `SMTP_USER` | Sender mailbox used to send verification emails |
| `SMTP_PASS` | App password or other SMTP credential for the sender mailbox |
| `SMTP_FROM` | Email address shown as the sender |

For Google Workspace, `SMTP_USER` and `SMTP_FROM` should be the sender mailbox.
Use a Google App Password if your Workspace administrator allows it; do not use
the normal Google account password. Keep the real SMTP credential only in
`server/.env`. Never commit `.env` or paste credentials into source files.

Generate a private encryption key with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Before seeding, set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, and
`SEED_ADMIN_PASSWORD` in `server/.env`. Use an email address the administrator
can access for sign-in verification, and a unique password of at least 12
characters. These values are used to create the initial Administrator account;
they are not stored in the source code.

From the `server` directory, install dependencies, apply local migrations, seed
the development data, and start the API:

```bash
npm install
npx prisma migrate dev
npm run seed
npm run dev
```

The API starts at `http://localhost:4000`. The seed command is for development
data. It clears and recreates the database contents, including sample assets,
and creates only the initial Administrator specified by `SEED_ADMIN_*`. Never
run it against a production database.

### 3. Start the web application

Open a second terminal:

```bash
cd web
npm install
npm run dev
```

The web application starts at `http://localhost:5173`. Vite proxies `/api`
requests to the local API on port `4000`.

## QR codes and printed labels

The existing unique asset `code` is used to create each QR code. The QR value is
a link to `/assets/<asset-code>` on the current web origin. The QR image is
generated when needed; no QR image or extra QR field is stored in the database.

The asset detail page and label page are protected by portal sign-in. Scanning a
label while signed out opens the sign-in screen; after signing in, the asset page
can be viewed if the user has permission to access that business.

To print labels:

1. Sign in to the portal and open **Print QR labels**.
2. The page lists assets in the current company scope.
3. Select **Print labels / Save PDF**.
4. Choose A4 paper and 100% scale in the print dialog, then print or save as PDF.

The included layout is a generic 3-column by 8-row A4 grid. Sticker sheet margins
vary by manufacturer, so test on plain paper before printing on sticker stock.
For QR links that work on phones, create the PDF from the deployed website rather
than from a local `localhost` development address.

## Sign-in email verification

Every portal user signs in with their account email and password, then enters a
six-digit code sent to that same email address. Codes expire after five minutes,
can be used once, and are stored as hashes. Verification requests are rate-limited,
and a challenge allows up to five incorrect code attempts.

Make sure each portal user's email address is correct and accessible. The SMTP
sender only sends the code; the recipient is selected from the user's account.

## Asset codes and database

Each asset has a unique code, such as `LAP-AWMIT-0004`. The server validates the
code and the database prevents duplicate asset codes. The QR link is derived from
this code, so changing the website domain changes the link generated for new QR
codes.

Prisma models and migrations are in `server/prisma`. A login challenge record is
used for email verification. QR codes themselves do not require a database
migration.

## Project structure

```text
server/
  prisma/schema.prisma
  prisma/seed.js
  src/index.js
  src/auth.js
  src/db.js
  src/lib/mailer.js
  src/routes/

web/
  src/api.js
  src/components/AssetQrCode.jsx
  src/components/TagPlate.jsx
  src/components/Shell.jsx
  src/pages/AssetDetail.jsx
  src/pages/AssetLabels.jsx
  src/pages/
  src/styles.css
```

## Production deployment

Configure production values in the server's environment, including
`DATABASE_URL`, `JWT_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`, and the SMTP settings.
Do not copy a local development `DATABASE_URL` to the live server.

Build the web application and deploy `web/dist` to the static web host. On the
API server, install dependencies and apply committed migrations before restarting
the API:

```bash
cd server
npm ci
npx prisma migrate deploy
npm start
```

For a persistent process, run the API with the process manager used by your
deployment, such as PM2. Build the web application with:

```bash
cd web
npm ci
npm run build
```

If the web application and API use different origins, set `VITE_API_URL` when
building the web application and add the web origin to `CORS_ORIGIN` on the API.
Serve the API behind HTTPS and verify it is healthy at `/api/health`.

Before production:

- Set strong, private values for `JWT_SECRET` and `CREDENTIALS_ENCRYPTION_KEY`.
- Keep `.env` and all SMTP/database credentials out of Git.
- Change or remove seeded demo accounts.
- Use HTTPS for the API and web application.
- Back up PostgreSQL regularly.

## Current scope

- Depreciation uses the straight-line method.
- QR links require portal sign-in and the user must have permission to view the asset.
