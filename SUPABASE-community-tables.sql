-- Run this in Supabase SQL Editor
-- Community tables for The Journal Tapping Method

-- ── KIDS WINS WALL ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wins (
  id                UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_email        TEXT NOT NULL,
  display_name      TEXT NOT NULL,
  age_group         TEXT DEFAULT 'child',  -- 'child' (9-12) or 'teen' (13-18)
  win_text          TEXT NOT NULL,
  suds_before       INTEGER,
  suds_after        INTEGER,
  status            TEXT DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
  star_count        INTEGER DEFAULT 0,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wins_status ON wins(status);
CREATE INDEX IF NOT EXISTS idx_wins_user ON wins(user_email);

-- Win stars (other members starring a win)
CREATE TABLE IF NOT EXISTS win_stars (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  win_id      UUID REFERENCES wins(id) ON DELETE CASCADE,
  user_email  TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(win_id, user_email)
);

-- ── PARENT COMMUNITY ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS community_posts (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_email      TEXT NOT NULL,
  display_name    TEXT NOT NULL,
  category        TEXT DEFAULT 'general',
  -- categories: 'general', 'school_anxiety', 'teens', 'young_children', 'wins', 'q_and_a'
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  is_pinned       BOOLEAN DEFAULT FALSE,
  is_michelle     BOOLEAN DEFAULT FALSE,
  status          TEXT DEFAULT 'approved', -- parents posts go live immediately, kids need approval
  like_count      INTEGER DEFAULT 0,
  reply_count     INTEGER DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_posts_category ON community_posts(category);
CREATE INDEX IF NOT EXISTS idx_posts_status ON community_posts(status);

-- Replies
CREATE TABLE IF NOT EXISTS community_replies (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  post_id       UUID REFERENCES community_posts(id) ON DELETE CASCADE,
  user_email    TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  body          TEXT NOT NULL,
  is_michelle   BOOLEAN DEFAULT FALSE,
  status        TEXT DEFAULT 'approved',
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_replies_post ON community_replies(post_id);

-- Likes
CREATE TABLE IF NOT EXISTS community_likes (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  post_id     UUID REFERENCES community_posts(id) ON DELETE CASCADE,
  user_email  TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(post_id, user_email)
);

