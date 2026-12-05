-- Signup rate limit (release gate agreed with Veni on 15 Nov 2026).
-- One counter row per bucket, hashed client IP (same hash as the login audit) and
-- 15-minute window. The limiter writes it with one atomic
-- INSERT ... ON CONFLICT DO UPDATE ... RETURNING statement; the raw IP is never stored.
CREATE TABLE rate_limit_counters (
  bucket        varchar(32) NOT NULL,
  key_hash      char(16)    NOT NULL,
  window_start  timestamptz NOT NULL,
  hit_count     integer     NOT NULL DEFAULT 1,
  CONSTRAINT rate_limit_counters_pkey PRIMARY KEY (bucket, key_hash, window_start),
  CONSTRAINT rate_limit_counters_hit_count_positive CHECK (hit_count > 0)
);

-- Range scan used by sp_cleanup_expired_records().
CREATE INDEX rate_limit_counters_window_idx ON rate_limit_counters (window_start);

-- Every public table has RLS on (no policies: only the server role reads it).
ALTER TABLE rate_limit_counters ENABLE ROW LEVEL SECURITY;

-- Same signature as before (so it stays one procedure); now also removes rate limit
-- counters older than 1 day. PROPOSED retention: the System document states none.
CREATE OR REPLACE PROCEDURE sp_cleanup_expired_records(
  p_otp_days integer DEFAULT 1,
  p_notification_days integer DEFAULT 90
)
LANGUAGE plpgsql AS $$
DECLARE
  v_otp           integer;
  v_notifications integer;
  v_rate_limits   integer;
BEGIN
  DELETE FROM one_time_codes
  WHERE expires_at  < now() - make_interval(days => p_otp_days)
     OR consumed_at < now() - make_interval(days => p_otp_days);
  GET DIAGNOSTICS v_otp = ROW_COUNT;

  DELETE FROM notifications
  WHERE read_at IS NOT NULL AND read_at < now() - make_interval(days => p_notification_days);
  GET DIAGNOSTICS v_notifications = ROW_COUNT;

  DELETE FROM rate_limit_counters
  WHERE window_start < now() - interval '1 day';
  GET DIAGNOSTICS v_rate_limits = ROW_COUNT;

  RAISE NOTICE 'sp_cleanup_expired_records: % code(s), % notification(s), % rate limit counter(s) removed',
    v_otp, v_notifications, v_rate_limits;
END;
$$;
