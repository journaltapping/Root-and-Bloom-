-- ════════════════════════════════════════════════════════════════════
-- ROOT & BLOOM: database tables
-- Run once in Supabase → SQL Editor → New query → paste all → Run.
--
-- Every table starts with rb_ so Root & Bloom never touches the
-- Child Anxiety Relief / Journal Tapping Method tables (members,
-- journal_entries, peace_list, …). Running this changes nothing else.
--
-- Row Level Security is ON with no public policies: nobody can read
-- these tables directly from a browser. Only the website's Netlify
-- functions can, using the SUPABASE_SERVICE_KEY environment variable.
-- ════════════════════════════════════════════════════════════════════

-- ── Members (created automatically by Stripe after payment) ─────────
CREATE TABLE IF NOT EXISTS rb_members (
  id                   UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email                TEXT UNIQUE NOT NULL,
  name                 TEXT,
  password_hash        TEXT NOT NULL,
  subscription_status  TEXT DEFAULT 'pending',   -- active | cancelled | pending
  stripe_customer_id   TEXT,
  access_override      BOOLEAN DEFAULT FALSE,     -- free access you grant by hand
  created_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at           TIMESTAMPTZ DEFAULT NOW()
);

-- ── Journal ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rb_journal_entries (
  id           UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_email   TEXT NOT NULL,
  profile      TEXT DEFAULT 'adult',             -- adult = parent, child = young person
  title        TEXT DEFAULT 'Journal entry',
  entry_text   TEXT NOT NULL,
  mood         TEXT,
  suds_before  INTEGER,
  status       TEXT DEFAULT 'saved',
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rb_journal_user ON rb_journal_entries(user_email, profile);

-- ── Personal Peace Procedure ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rb_peace_list (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_email      TEXT NOT NULL,
  profile         TEXT DEFAULT 'adult',
  title           TEXT NOT NULL,
  description     TEXT,
  age_at_event    TEXT,
  initial_suds    INTEGER,
  current_suds    INTEGER,
  sessions_count  INTEGER DEFAULT 0,
  status          TEXT DEFAULT 'untapped',       -- untapped | in_progress | complete
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rb_peace_user ON rb_peace_list(user_email, profile);

-- ── Parent / Young person PINs ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS rb_user_profile_settings (
  user_email            TEXT PRIMARY KEY,
  adult_pin             TEXT,
  child_pin             TEXT,
  adult_pin_updated_at  TIMESTAMPTZ,
  child_pin_updated_at  TIMESTAMPTZ,
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- ── Community: members who accepted the community promise ───────────
CREATE TABLE IF NOT EXISTS rb_community_members (
  email           TEXT PRIMARY KEY,
  display_name    TEXT NOT NULL,
  status          TEXT DEFAULT 'active',         -- active | removed
  removed_reason  TEXT,
  agreed_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ── Community: posts ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rb_community_posts (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_email     TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  category       TEXT DEFAULT 'general',         -- general | wins | hard_days | questions | parents
  body           TEXT NOT NULL,
  is_pinned      BOOLEAN DEFAULT FALSE,
  is_michelle    BOOLEAN DEFAULT FALSE,
  status         TEXT DEFAULT 'live',            -- live | held | removed
  flag_reason    TEXT,                           -- why it was held: numbers | pro_ed | unkind | crisis | link | reported
  heart_count    INTEGER DEFAULT 0,
  comment_count  INTEGER DEFAULT 0,
  report_count   INTEGER DEFAULT 0,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rb_posts_feed ON rb_community_posts(status, is_pinned, created_at DESC);
CREATE INDEX IF NOT EXISTS rb_posts_user ON rb_community_posts(user_email);

-- ── Community: comments ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rb_community_comments (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  post_id       UUID REFERENCES rb_community_posts(id) ON DELETE CASCADE,
  user_email    TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  body          TEXT NOT NULL,
  is_michelle   BOOLEAN DEFAULT FALSE,
  status        TEXT DEFAULT 'live',
  flag_reason   TEXT,
  report_count  INTEGER DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rb_comments_post ON rb_community_comments(post_id, status);
CREATE INDEX IF NOT EXISTS rb_comments_user ON rb_community_comments(user_email);

-- ── Community: hearts ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rb_community_hearts (
  post_id     UUID REFERENCES rb_community_posts(id) ON DELETE CASCADE,
  user_email  TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (post_id, user_email)
);

-- ── Community: reports (posts, comments and people) ─────────────────
CREATE TABLE IF NOT EXISTS rb_community_reports (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  about           TEXT DEFAULT 'post',           -- post | comment | member
  post_id         UUID,
  comment_id      UUID,
  reported_email  TEXT,
  reported_name   TEXT,
  reporter_email  TEXT NOT NULL,
  reason          TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
-- One report per person per thing
CREATE UNIQUE INDEX IF NOT EXISTS rb_reports_once
  ON rb_community_reports(about, reporter_email, COALESCE(post_id::text, ''), COALESCE(comment_id::text, ''));

-- ── Community: blocks ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rb_community_blocks (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  blocker_email  TEXT NOT NULL,
  blocked_email  TEXT NOT NULL,
  blocked_name   TEXT,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (blocker_email, blocked_email)
);
CREATE INDEX IF NOT EXISTS rb_blocks_blocked ON rb_community_blocks(blocked_email);

-- ── Lock everything down ────────────────────────────────────────────
ALTER TABLE rb_members                ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_journal_entries        ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_peace_list             ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_user_profile_settings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_community_members      ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_community_posts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_community_comments     ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_community_hearts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_community_reports      ENABLE ROW LEVEL SECURITY;
ALTER TABLE rb_community_blocks       ENABLE ROW LEVEL SECURITY;
