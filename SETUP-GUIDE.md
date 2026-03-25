# GreenDraw — Complete Setup & Connection Guide
## Supabase ↔ VS Code ↔ Vercel

---

## ❌ BUG FIX: "infinite recursion detected in policy for relation scores"

**Root cause:** The old RLS (Row Level Security) policies on the `profiles` and `scores`
tables used `EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')`.

When PostgreSQL evaluates this subquery on the `profiles` table, it triggers
the `profiles` RLS policy again — which triggers the same subquery — infinite loop.

**Fix applied in `supabase-schema.sql` v2:**
1. A `SECURITY DEFINER` function `public.is_admin()` was created.
   It runs as the table owner (bypassing RLS), so it never recurses.
2. All admin policies now call `public.is_admin()` instead of querying `profiles` directly.
3. The `enforce_score_limit` trigger was removed from the DB — the 5-score rolling
   limit is now enforced in JavaScript (dashboard.js `submitScore()`), which avoids
   trigger vs. RLS conflicts entirely.

---

## PART 1 — SUPABASE SETUP

### 1.1 Create Project
1. Go to https://supabase.com → Sign up with GitHub
2. Click **New Project**
3. Choose organisation → Set project name: `greendraw`
4. Set a strong database password (save it!)
5. Choose region closest to your users → **Create Project**
6. Wait ~2 minutes for the project to spin up

### 1.2 Get Your API Keys
1. In the Supabase dashboard → **Settings** (gear icon) → **API**
2. Copy:
   - **Project URL** → looks like `https://abcdefgh.supabase.co`
   - **anon public** key → long JWT string starting with `eyJ…`
3. Keep the **service_role** key secret — never put it in frontend code

### 1.3 Run the Schema
1. In Supabase dashboard → **SQL Editor** → **New Query**
2. Open `supabase-schema.sql` from your project folder
3. Select ALL (Ctrl+A) → Copy → Paste into SQL Editor
4. Click **Run** (Ctrl+Enter)
5. You should see: "Success. No rows returned."
6. Verify in **Table Editor** — you should see: profiles, charities, scores, draws, winners, notifications

### 1.4 Make Yourself Admin
1. Sign up via your live site first
2. In SQL Editor, run:
```sql
UPDATE public.profiles
SET role = 'admin'
WHERE email = 'your@email.com';
```
3. Confirm: `SELECT id, email, role FROM public.profiles;`

### 1.5 Verify Connection is Working
Go to **SQL Editor** and run:
```sql
-- Should return 4 charity rows
SELECT name, category FROM public.charities;

-- Should return your profile
SELECT id, email, role FROM public.profiles;

-- Should return 0 (no scores yet)
SELECT COUNT(*) FROM public.scores;
```

---

## PART 2 — VS CODE SETUP

### 2.1 Install VS Code
Download from https://code.visualstudio.com

### 2.2 Recommended Extensions
Install these from the Extensions panel (Ctrl+Shift+X):

| Extension | Purpose |
|-----------|---------|
| **Live Server** (Ritwick Dey) | Local dev server with hot reload |
| **Prettier** | Code formatting |
| **ESLint** | JavaScript linting |
| **GitLens** | Git history in editor |
| **Supabase** (official) | Supabase snippets |

### 2.3 Open the Project
1. Unzip `golf-charity-platform.zip`
2. VS Code → **File** → **Open Folder** → select `golf-charity-platform/`
3. You'll see the full project tree in the sidebar

### 2.4 Add Your Supabase Keys
Open `js/supabase.js` and replace:
```javascript
const SUPABASE_URL = 'https://YOUR_PROJECT_REF.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY_HERE';
```
With your actual values from Supabase Settings → API.

### 2.5 Run Locally with Live Server
1. Right-click `index.html` → **Open with Live Server**
2. Your browser opens at `http://127.0.0.1:5500`
3. Changes save and reload automatically

### 2.6 How to Verify Supabase is Connected
Open browser DevTools (F12) → Console tab.
When you load the dashboard, you should NOT see errors like:
- `Failed to fetch` → your Supabase URL is wrong
- `Invalid API key` → your anon key is wrong
- `relation does not exist` → schema hasn't been run yet

To test manually in DevTools Console:
```javascript
// Paste this in browser console on any page
const { createClient } = supabase;
const sb = createClient('https://YOUR_REF.supabase.co', 'YOUR_KEY');
const { data } = await sb.from('charities').select('name').limit(3);
console.log(data); // Should print the 3 charity names
```

---

## PART 3 — VERCEL DEPLOYMENT

### 3.1 Push to GitHub First (Recommended)
```bash
# In VS Code terminal (Ctrl+`)
git init
git add .
git commit -m "Initial GreenDraw MVP"
```
Then create a repo on github.com and push:
```bash
git remote add origin https://github.com/YOUR_USERNAME/greendraw.git
git push -u origin main
```

### 3.2 Deploy to Vercel
1. Go to https://vercel.com → **Sign up** (use a NEW account as required by assignment)
2. Click **Add New Project**
3. Connect GitHub → select your `greendraw` repo
4. Framework Preset: **Other** (static site, no build step)
5. Root Directory: leave as `/`
6. Click **Deploy**

### 3.3 Environment Variables in Vercel
This project uses client-side JS, so keys are in `js/supabase.js`.
If you later add serverless functions, add env vars in:
Vercel Dashboard → Your Project → **Settings** → **Environment Variables**

| Key | Value |
|-----|-------|
| `SUPABASE_URL` | `https://xxx.supabase.co` |
| `SUPABASE_ANON_KEY` | `eyJxxx…` |

### 3.4 Set Custom Domain (Optional)
Vercel Dashboard → Your Project → **Settings** → **Domains**
Add your domain and follow DNS instructions.

### 3.5 Verify Live Deployment
After deploy (~30 seconds):
1. Visit your Vercel URL (e.g. `greendraw.vercel.app`)
2. Sign up as a new user
3. Check Supabase → **Table Editor** → `profiles` — your row should appear
4. Log a score → check `scores` table in Supabase

---

## PART 4 — SUPABASE ↔ VERCEL INTERCONNECTION

```
User Browser
    │
    ▼
Vercel CDN (serves HTML/CSS/JS)
    │
    ▼
Supabase JS SDK (in browser)
    │
    ├── Auth API  → supabase.co/auth/v1
    ├── REST API  → supabase.co/rest/v1/[table]
    └── Realtime  → supabase.co/realtime/v1
```

The Supabase JS client (`@supabase/supabase-js`) runs entirely in the browser.
It authenticates users, then calls the Supabase REST API with a JWT token.
RLS policies on each table determine what data each user can see.

**No backend server needed** — Supabase IS the backend.

---

## PART 5 — TESTING CHECKLIST (PRD §16)

Run through every item before submitting:

- [ ] User signup with email/password
- [ ] User login → redirects to dashboard
- [ ] Subscription plan selection (monthly/yearly) at signup
- [ ] Score entry — add 5 scores, confirm 6th removes oldest
- [ ] Score validation — enter 0 or 46, should show error
- [ ] Charity selection at signup + change from dashboard
- [ ] Contribution % slider (10–50%)
- [ ] Contribution calculator updates live
- [ ] Draw history shows drawn numbers
- [ ] Password reset flow (check email)
- [ ] Profile name update saves
- [ ] Admin: login as admin user
- [ ] Admin: view all users table
- [ ] Admin: publish a draw with 5 numbers
- [ ] Admin: draw result checker matches users
- [ ] Admin: add a charity
- [ ] Admin: mark winner as paid
- [ ] Mobile responsive — test at 375px width
- [ ] Error handling — disconnect internet, try to save score

---

## PART 6 — PRD MODULES CHECKLIST

| PRD Section | Feature | Status |
|-------------|---------|--------|
| §04 | Subscription engine (Monthly/Yearly) | ✅ |
| §05 | 5-score rolling Stableford system | ✅ |
| §06 | Draw system — random + publish | ✅ |
| §07 | Prize pool logic (40/35/25%) | ✅ |
| §08 | Charity selection + % contribution | ✅ |
| §08 | Contribution calculator | ✅ |
| §09 | Winner verification + proof upload | ✅ |
| §10 | User dashboard — all modules | ✅ |
| §11 | Admin panel — users, draws, charities, winners | ✅ |
| §12 | Emotion-driven UI, dark premium theme | ✅ |
| §13 | Mobile-first responsive | ✅ |
| §13 | JWT auth (Supabase) | ✅ |
| §14 | Extensible architecture | ✅ |
| §15 | Vercel deployment ready | ✅ |

---

*GreenDraw — Built for Digital Heroes Trainee Selection Process 2026*
