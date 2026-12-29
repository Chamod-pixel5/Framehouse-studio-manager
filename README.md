# Framehouse

A studio manager for photographers, with a public page where customers find and book them.
("Framehouse" is a placeholder name.)

## What is inside

```
server/   the backend (Node + Express): logins, database, booking requests
public/   the frontend: app.js draws the screens, server-link.js talks to the backend
test/     one end-to-end test of the backend
render.yaml   settings for hosting on Render
```

## 1. Run it on your computer

1. Install **Node.js 20 or newer** from https://nodejs.org
2. Unzip, then in VS Code: **File > Open Folder** > choose `framehouse`
3. Open **Terminal > New Terminal** and type:

```
npm install
npm start
```

4. Open http://localhost:3000

No database setup is needed here. It is saved in the `data` folder.
To try it with example data, tick "Fill with sample data" when you create a studio.

## 2. Push it to GitHub

Create a new **empty, private** repository on github.com, then:

```
git init
git add .
git commit -m "First version"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/framehouse.git
git push -u origin main
```

`.gitignore` already keeps `data`, `.env` and `node_modules` out of Git.

## 3. Publish it (free to start)

**Database (Neon)**
1. Sign up at https://neon.com and create a project (pick the Singapore region, close to Sri Lanka).
2. Press **Connect** and copy the connection string (`postgresql://...`). Treat it like a password.

**Website (Render)**
1. Sign up at https://render.com with your GitHub account.
2. **New > Blueprint** > choose your repository. Render reads `render.yaml`.
3. When it asks for `DATABASE_URL`, paste the Neon string.
4. Wait for the build, then open the `onrender.com` address.

Every later `git push` updates the live site.

**Limits of the free plans** (check their pages, they change):
- Render sleeps after 15 minutes without visitors. The next visit takes about a minute. A paid plan removes this.
- Neon's free database has limited storage and compute hours. Package photos use the most space.

To use your own domain, add it in Render under **Settings > Custom Domains**.

## How people use it

- **Photographer:** creates a studio, gets a page at `/#book-studio-name`, manages bookings.
- **Customer:** books from that page without an account. After the photographer accepts,
  the photographer opens the booking and presses **Send on WhatsApp** to share a 6-digit code.
  The customer sees the booking under **My booking** with phone number + code.

## Forgotten password

There is no reset email yet. With `DATABASE_URL` set in your terminal, run:

```
npm run reset-password -- email@example.com new-password
```

## Not built yet

Online payments, automatic SMS or WhatsApp messages, email, photo gallery storage
(you paste a gallery link), 30-minute phone reminders, checking studios before they are
listed, database backups beyond what Neon gives, privacy policy and terms.

## Before you sell it

The screens come from the prototype and were built up in layers, so `app.js` is hard to
read and change. Each studio's data is saved as one block in the database. Both are fine
to test with a few photographers. Plan to have a developer reorganise them before you grow.
