-- Phase 2.2 — chat_feedback table
-- Stores user thumbs up/down ratings tied to a /api/chat request via request_id.
-- Run this once in the Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS chat_feedback (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id        TEXT NOT NULL,
  rating            TEXT NOT NULL CHECK (rating IN ('thumbs_up', 'thumbs_down')),
  query             TEXT NOT NULL,
  response_preview  TEXT,
  comment           TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_feedback_rating     ON chat_feedback (rating);
CREATE INDEX IF NOT EXISTS idx_chat_feedback_created_at ON chat_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_feedback_request_id ON chat_feedback (request_id);

-- We write only via the service role key from the server (api/feedback).
-- RLS keeps the table closed to anon clients.
ALTER TABLE chat_feedback ENABLE ROW LEVEL SECURITY;
