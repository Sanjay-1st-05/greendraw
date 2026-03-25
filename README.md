# ⛳ GreenDraw — Golf Charity Subscription Platform

> Built for Digital Heroes Full-Stack Development Trainee Selection Process

---

## 🗂 Project Structure

```
golf-charity-platform/
│
├── index.html              ← Landing / Home page
│
├── pages/
│   ├── login.html          ← User login
│   ├── signup.html         ← User registration
│   └── dashboard.html      ← User dashboard (scores, draws, charity)
│
├── admin/
│   └── index.html          ← Admin panel
│
├── css/
│   ├── global.css          ← Design system, shared styles
│   ├── home.css            ← Landing page styles
│   ├── auth.css            ← Login/signup styles
│   ├── dashboard.css       ← Dashboard styles
│   └── admin.css           ← Admin panel styles
│
├── js/
│   ├── supabase.js         ← Supabase client + shared helpers
│   ├── home.js             ← Landing page logic
│   ├── dashboard.js        ← Dashboard logic (scores, draws, charity)
│   └── admin.js            ← Admin panel logic
│
├── supabase-schema.sql     ← Full database schema (run once in Supabase)
└── README.md               ← This file
```

---

## ⚙️ Setup Instructions

### Step 1 — Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and create a **new project**
2. Note your **Project URL** and **anon public key** (from Project Settings → API)

### Step 2 — Run the Database Schema

1. In your Supabase dashboard, go to **SQL Editor**
2. Paste the entire contents of `supabase-schema.sql`
3. Click **Run**

This creates all 5 tables: `profiles`, `charities`, `scores`, `draws`, `winners`

### Step 3 — Configure Supabase Keys

Open `js/supabase.js` and replace:

```js
const SUPABASE_URL = 'https://YOUR_PROJECT_REF.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY_HERE';
```

With your actual values from Supabase.

### Step 4 — Make yourself an Admin

1. Sign up via the platform (`/pages/signup.html`)
2. Go to Supabase → SQL Editor and run:

```sql
UPDATE public.profiles SET role = 'admin' WHERE email = 'your@email.com';
```

3. Access the admin panel at `/admin/index.html`

### Step 5 — Deploy to Vercel

1. Go to [vercel.com](https://vercel.com) and create a **new Vercel account**
2. Click **Add New Project** → import from GitHub (or drag & drop folder)
3. No build step needed — this is a static site
4. Deploy!

---

## 🎯 Feature Summary

| Feature | Status |
|---------|--------|
| User Signup / Login | ✅ Supabase Auth |
| Monthly & Yearly Plans | ✅ Stored in profiles |
| 5-Score Rolling System | ✅ Auto-removes oldest |
| Stableford Format (1–45) | ✅ Validated |
| Charity Selection | ✅ DB-driven listing |
| Contribution % Slider | ✅ 10–50% |
| Monthly Draw Engine | ✅ Random + publishable |
| Draw Number Matching | ✅ Visual ball UI |
| Jackpot Rollover Logic | ✅ Configurable |
| Prize Pool (40/35/25%) | ✅ Documented in schema |
| Admin Dashboard | ✅ Full CRUD |
| Admin Draw Management | ✅ Simulate + Publish |
| Winner Tracking | ✅ Pending → Paid |
| Dark Premium UI | ✅ Emotion-driven design |
| Mobile-First Responsive | ✅ All breakpoints |
| Score Display (newest first) | ✅ Reverse chronological |

---

## 🎨 Design System

- **Colors**: Dark charcoal `#0B0D0C`, Gold `#C9A84C`, Green `#1A6B3A`
- **Typography**: Cormorant Garamond (display) + DM Sans (body)
- **Theme**: Premium dark, emotion-driven, non-traditional golf aesthetic
- **Animations**: Scroll-reveal, micro-interactions, smooth transitions

---

## 🔐 Test Credentials

After setup, create accounts via the signup page.

**Admin**: Sign up then run the SQL to grant admin role.

**Test User**:
- Email: `test@greendraw.co`
- Password: `testuser123`
*(Create this via signup)*

---

## 📦 Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Auth | Supabase Auth (JWT) |
| Database | Supabase (PostgreSQL) |
| Hosting | Vercel (static deployment) |
| Payments | Stripe (integration point — not wired) |

---

*Built by [Sanjay S] · Digital Heroes Trainee Selection 2026*
