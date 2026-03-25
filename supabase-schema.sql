-- ============================================================
-- GREENDRAW — SUPABASE SQL SCHEMA  v2 (Fixed)
-- FIX: Removed recursive RLS policies on profiles table
--      that caused "infinite recursion detection" error.
-- Run each block in Supabase SQL Editor → New Query
-- ============================================================

-- ============================================================
-- STEP 1: DROP old tables if re-running (safe reset)
-- ============================================================
DROP TABLE IF EXISTS public.winners   CASCADE;
DROP TABLE IF EXISTS public.draws     CASCADE;
DROP TABLE IF EXISTS public.scores    CASCADE;
DROP TABLE IF EXISTS public.charities CASCADE;
DROP TABLE IF EXISTS public.profiles  CASCADE;

DROP FUNCTION IF EXISTS public.handle_new_user()  CASCADE;
DROP FUNCTION IF EXISTS public.enforce_score_limit() CASCADE;
DROP FUNCTION IF EXISTS public.is_admin()           CASCADE;

-- ============================================================
-- STEP 2: Helper function — avoids RLS self-reference loop
-- SECURITY DEFINER means it runs as the table owner, bypassing RLS
-- This is the KEY fix for the infinite recursion error
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- ============================================================
-- STEP 3: PROFILES TABLE
-- ============================================================
CREATE TABLE public.profiles (
  id                  UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name          TEXT DEFAULT '',
  last_name           TEXT DEFAULT '',
  full_name           TEXT DEFAULT '',
  email               TEXT DEFAULT '',
  plan                TEXT DEFAULT 'monthly'
                      CHECK (plan IN ('monthly', 'yearly')),
  subscription_status TEXT DEFAULT 'active'
                      CHECK (subscription_status IN ('active','inactive','cancelled','lapsed')),
  subscription_start  TIMESTAMPTZ DEFAULT NOW(),
  charity_id          TEXT DEFAULT '',
  charity_percentage  INT DEFAULT 10
                      CHECK (charity_percentage >= 10 AND charity_percentage <= 100),
  role                TEXT DEFAULT 'user'
                      CHECK (role IN ('user', 'admin')),
  total_draws_entered INT DEFAULT 0,
  total_won           NUMERIC(10,2) DEFAULT 0,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Users can always read/write their OWN row (no subquery, no recursion)
CREATE POLICY "Own profile select" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Own profile insert" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "Own profile update" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- Admins use the helper function (SECURITY DEFINER, no recursion)
CREATE POLICY "Admin select all profiles" ON public.profiles
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Admin update all profiles" ON public.profiles
  FOR UPDATE USING (public.is_admin());

-- ============================================================
-- STEP 4: Auto-create profile on new user signup
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id, email, full_name, first_name, last_name,
    plan, subscription_status, role
  ) VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'first_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'last_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'plan', 'monthly'),
    'active',
    'user'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- STEP 5: CHARITIES TABLE
-- ============================================================
CREATE TABLE public.charities (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  description TEXT DEFAULT '',
  category    TEXT DEFAULT 'General',
  image_url   TEXT DEFAULT '',
  website     TEXT DEFAULT '',
  active      BOOLEAN DEFAULT TRUE,
  featured    BOOLEAN DEFAULT FALSE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.charities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read active charities" ON public.charities
  FOR SELECT USING (active = TRUE);

CREATE POLICY "Admin manage charities" ON public.charities
  FOR ALL USING (public.is_admin());

-- Seed data
INSERT INTO public.charities (name, description, category, image_url, featured) VALUES
  ('Golf Foundation',
   'Empowering young people through golf — building confidence, resilience, and life skills across the UK.',
   'Youth & Sports',
   'https://images.unsplash.com/photo-1535131749006-b7f58c99034b?w=600&q=80',
   TRUE),
  ('Cancer Research UK',
   'World-leading cancer research to help defeat cancer and save more lives across all communities.',
   'Health & Research',
   'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=600&q=80',
   FALSE),
  ('Macmillan Cancer Support',
   'Supporting people living with cancer from diagnosis through treatment and beyond.',
   'Support Services',
   'https://images.unsplash.com/photo-1559028012-481c04fa702d?w=600&q=80',
   FALSE),
  ('Mind Mental Health',
   'Providing advice and support to empower anyone experiencing a mental health problem.',
   'Mental Health',
   'https://images.unsplash.com/photo-1493612276216-ee3925520721?w=600&q=80',
   FALSE);

-- ============================================================
-- STEP 6: SCORES TABLE
-- The 5-score rolling limit is handled in JavaScript (app layer)
-- NOT via a DB trigger — trigger caused RLS conflicts
-- ============================================================
CREATE TABLE public.scores (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  score       INT NOT NULL CHECK (score >= 1 AND score <= 45),
  played_date DATE NOT NULL,
  notes       TEXT DEFAULT '',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.scores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own scores select" ON public.scores
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Own scores insert" ON public.scores
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Own scores update" ON public.scores
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Own scores delete" ON public.scores
  FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Admin all scores" ON public.scores
  FOR ALL USING (public.is_admin());

-- Index for fast per-user queries
CREATE INDEX scores_user_date_idx ON public.scores (user_id, played_date DESC);

-- ============================================================
-- STEP 7: DRAWS TABLE
-- ============================================================
CREATE TABLE public.draws (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  draw_date        DATE NOT NULL,
  draw_numbers     INT[] NOT NULL,
  prize_pool       NUMERIC(10,2) DEFAULT 0,
  jackpot_pool     NUMERIC(10,2) DEFAULT 0,
  jackpot_rollover BOOLEAN DEFAULT FALSE,
  status           TEXT DEFAULT 'pending'
                   CHECK (status IN ('pending','simulated','published')),
  draw_mode        TEXT DEFAULT 'random'
                   CHECK (draw_mode IN ('random','weighted')),
  active_subs      INT DEFAULT 0,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.draws ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read published draws" ON public.draws
  FOR SELECT USING (status = 'published');

CREATE POLICY "Admin all draws" ON public.draws
  FOR ALL USING (public.is_admin());

-- ============================================================
-- STEP 8: WINNERS TABLE
-- ============================================================
CREATE TABLE public.winners (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  draw_id         UUID NOT NULL REFERENCES public.draws(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_count     INT NOT NULL CHECK (match_count IN (3,4,5)),
  matched_numbers INT[] DEFAULT '{}',
  prize_amount    NUMERIC(10,2) DEFAULT 0,
  payment_status  TEXT DEFAULT 'pending'
                  CHECK (payment_status IN ('pending','verified','paid','rejected')),
  proof_url       TEXT DEFAULT '',
  admin_notes     TEXT DEFAULT '',
  paid_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(draw_id, user_id)
);

ALTER TABLE public.winners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own winnings select" ON public.winners
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Own winnings insert proof" ON public.winners
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Admin all winners" ON public.winners
  FOR ALL USING (public.is_admin());

-- ============================================================
-- STEP 9: NOTIFICATIONS TABLE (for email alert tracking)
-- ============================================================
CREATE TABLE public.notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  message    TEXT DEFAULT '',
  read       BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own notifications" ON public.notifications
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Admin all notifications" ON public.notifications
  FOR ALL USING (public.is_admin());

-- ============================================================
-- STEP 10: MAKE YOURSELF ADMIN
-- After signing up, run this with YOUR email:
-- ============================================================
-- UPDATE public.profiles SET role = 'admin' WHERE email = 'your@email.com';

-- ============================================================
-- VERIFICATION QUERIES (run to confirm setup)
-- ============================================================
-- SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';
-- SELECT * FROM public.charities;
-- SELECT * FROM public.profiles LIMIT 5;
