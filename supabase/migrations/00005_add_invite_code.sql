-- Add invite_code column for invite link games
ALTER TABLE games ADD COLUMN invite_code TEXT UNIQUE;

-- Partial index for fast lookup by invite code
CREATE INDEX idx_games_invite_code ON games(invite_code)
  WHERE invite_code IS NOT NULL;

-- Cleanup stale invite games (waiting > 30 min with no opponent)
CREATE OR REPLACE FUNCTION cleanup_stale_invites()
RETURNS integer AS $$
DECLARE
  cleaned integer;
BEGIN
  UPDATE games
  SET status = 'abandoned'
  WHERE status = 'waiting'
    AND invite_code IS NOT NULL
    AND player_b IS NULL
    AND created_at < now() - interval '30 minutes';

  GET DIAGNOSTICS cleaned = ROW_COUNT;
  RETURN cleaned;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Schedule: select cron.schedule('cleanup-stale-invites', '*/5 * * * *', 'select cleanup_stale_invites()');
