# Running GradeWise AI locally on MongoDB Atlas

This is the setup used for the live demo: the app runs on the laptop (`localhost`), with a managed MongoDB Atlas database and the Gemini API. Nothing is hosted online. For hosting, see `deployment.md`.

## One-time setup

1. **Install:** Node 22 or newer, and Python 3.12 for the handwriting service (`htr/README.md`).
2. **Install packages:** `npm install` in the repository root.
3. **Create the database (MongoDB Atlas, free M0 tier):**
   - Create a project and a cluster.
   - Under *Database & Network Access*, create a database user (letters and numbers only in the password) and add your current IP address.
   - Under *Connect → Drivers*, copy the connection string.
4. **Create `server/.env`** (copy `server/.env.example`; never commit it) and set:

   | Variable | Value |
   |---|---|
   | `MONGODB_URI` | the Atlas string, with the password filled in and the database name `gradewise` after `.mongodb.net/` |
   | `JWT_SECRET` | 32 or more random characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `GEMINI_API_KEY` | a key from Google AI Studio |
   | `STORAGE_DRIVER` | `local` (uploaded scans are kept in the private folder `.data/storage`) |

5. **Check the configuration:** `npm run check:env`. It tests the JWT secret, the Atlas connection, the Gemini key and the handwriting service, and prints no secrets.

## Every time

```
npm run dev:atlas
```

This starts the handwriting service (port 8100), the API (4000), the grading worker (4199) and the web app. Open <http://localhost:5173>. The first handwriting reads load the model, which takes a short while.

`npm run dev` still exists and also starts an embedded local MongoDB (port 27027, data in `.data/mongo`). The app only uses it when `MONGODB_URI` is empty; with the Atlas string set, it is started but ignored, so use `dev:atlas`.

## Moving existing local data into Atlas

`npm run db:copy` copies every collection from the embedded local database (start it with `npm run db`) into the database in `MONGODB_URI`, keeping ids, then creates the indexes. It refuses to write into a database that already holds documents. Uploaded scans are files in `.data/storage`, so they need no copying while `STORAGE_DRIVER=local`.

## Where each secret lives

- All secrets are in `server/.env`, which git ignores. Nothing is in the source code.
- The Gemini key never reaches the browser: only the API process uses it, and only the *text* of answers is sent to Gemini, never the scans.
- Sessions are signed with `JWT_SECRET` and stored in `HttpOnly` cookies.
- If a secret is ever exposed, replace it (Atlas: edit the database user's password; Google AI Studio: create a new key; `JWT_SECRET`: any new random value, which signs everyone out).

## Troubleshooting

| Message | Meaning |
|---|---|
| `querySrv ENOTFOUND` | the cluster address in `MONGODB_URI` does not exist: copy a fresh string from Atlas |
| `bad auth : authentication failed` | wrong database user or password |
| connection timed out | your IP address is not in Atlas's IP Access List (it changes on other networks) |
| Gemini error | the key is wrong, or the free quota is used up for the day |
