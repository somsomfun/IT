CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS chat_v2_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(40) NOT NULL,
  password_hash TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 60),
  expires_at TIMESTAMPTZ NOT NULL,
  closed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_v2_rooms_active
  ON chat_v2_rooms (expires_at, created_at)
  WHERE closed_at IS NULL;

CREATE TABLE IF NOT EXISTS chat_v2_seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES chat_v2_rooms(id) ON DELETE CASCADE,
  session_token_hash CHAR(64) NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_v2_seats_room_active
  ON chat_v2_seats (room_id, joined_at)
  WHERE left_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_chat_v2_seats_token_active
  ON chat_v2_seats (room_id, session_token_hash)
  WHERE left_at IS NULL;

CREATE TABLE IF NOT EXISTS chat_v2_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES chat_v2_rooms(id) ON DELETE CASCADE,
  seat_id UUID NULL REFERENCES chat_v2_seats(id) ON DELETE SET NULL,
  sender_name VARCHAR(24) NOT NULL,
  body VARCHAR(500) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_v2_messages_room_created
  ON chat_v2_messages (room_id, created_at DESC);