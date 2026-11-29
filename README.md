# Shubh Muhurat 🪔

A free, mobile-first planner for Indian weddings. Couples create an account, set up their wedding, and invite family to plan together.

- **Functions:** Roka, Tilak, Haldi, Mehendi, Sangeet, Baraat & Phere, Vidaai, Reception (or your own), with date, time, venue and dress code
- **Guests:** sorted by side (ladkewale / ladkiwale) and family group, with headcount, food preference and stay / arrival details
- **WhatsApp invites:** a personal message for each guest, listing only the functions they're invited to
- **Guest RSVP:** every guest gets a private link to reply Yes / Maybe / No for each function, with no account needed. Replies appear live.
- **Budget & vendors:** amount agreed, advances paid, money still due, totals by category
- **Checklist:** 33 starter tasks from muhurat to shagun envelopes, with due dates and who's handling each one
- **Family access:** share an invite code. Every member can edit, and everyone sees the same data live.

Live app: **https://exploregopu.github.io/Shubh-Muhurat/**

---

## One-time setup (about 15 minutes, works from an iPhone in Safari)

### 1. Create the Firebase project
1. Go to **console.firebase.google.com** and sign in with Google.
2. **Create a project** and name it `shubh-muhurat`. You can turn Google Analytics off.

### 2. Turn on login
1. Left menu → **Build → Authentication → Get started**.
2. **Sign-in method** tab → enable **Email/Password** → Save.
3. **Add new provider → Google** → enable it, pick a support email → Save.
4. **Settings** tab → **Authorized domains** → **Add domain** → `exploregopu.github.io`.

### 3. Create the database
1. Left menu → **Build → Firestore Database → Create database**.
2. Pick a location close to your users (for India, `asia-south1` Mumbai). This can't be changed later.
3. Start in **production mode**.
4. Open the **Rules** tab, delete everything there, paste in the whole of [`firestore.rules`](firestore.rules), and tap **Publish**.

### 4. Connect the app
1. Gear icon ⚙ → **Project settings** → scroll to **Your apps** → **Web** (`</>`) → name it `web` → **Register app**. Leave Firebase Hosting off.
2. Copy the `firebaseConfig = { ... }` block and paste its values into [`config.js`](config.js) (or send them to Claude to do it).

The config values aren't secret. Every read and write is checked by `firestore.rules`.

---

## How the data is protected

| Data | Who can read | Who can write |
|---|---|---|
| A wedding and its functions, guests, vendors, tasks | That wedding's members only | That wedding's members only |
| A guest's RSVP page (`weddings/{id}/rsvp/{token}`) | Anyone holding that guest's 22-character link | Members fully; the guest only their own reply (answers, headcount 0–50, food, a short note) |
| Invite codes | Signed-in users, one code at a time (no listing) | Wedding members |

Joining with an invite code can only add *yourself* as an editor. Only the owner can delete a wedding.

## Files

- `index.html`, `app.js`: the planner (sign-in, weddings, Home/Events/Guests/Budget/Tasks)
- `rsvp.html`: the guest RSVP page
- `firestore.rules`: database security rules (paste into the Firebase console)
- `config.js`: your Firebase project's web config
- `privacy.html`: privacy notice

## Costs

Firebase's free Spark plan covers dozens of weddings. With heavy use, upgrade to the pay-as-you-go Blaze plan. Phone-number (OTP) login also needs Blaze, because SMS is billed.
