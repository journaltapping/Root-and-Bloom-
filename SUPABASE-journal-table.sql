-- Run this in your Supabase SQL Editor
-- https://supabase.com/dashboard → your project → SQL Editor

CREATE TABLE IF NOT EXISTS journal_entries (
  id                UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_email        TEXT NOT NULL,
  title             TEXT DEFAULT 'Journal entry',
  entry_text        TEXT NOT NULL,
  mood              TEXT,
  suds_before       INTEGER,
  status            TEXT DEFAULT 'saved',
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- Index so queries by email are fast
CREATE INDEX IF NOT EXISTS idx_journal_user_email ON journal_entries(user_email);

-- Row Level Security (optional but recommended)
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
