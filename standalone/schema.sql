-- Optional: Postgres tables for when one in-memory process is not enough
-- (several instances, or codes must survive a restart).
-- server.js keeps the same data in two Maps: `codes` and `sends`.

create table if not exists otp_codes (
  phone       text primary key,            -- 201001234567
  code_hash   bytea not null,              -- HMAC-SHA256(phone:code), never the code
  expires_at  timestamptz not null,
  attempts    int not null default 0,
  sent_at     timestamptz not null default now()
);

create table if not exists otp_sends (
  id       bigint generated always as identity primary key,
  phone    text not null,
  ip       inet,
  sent_at  timestamptz not null default now()
);

create index if not exists otp_sends_phone_time on otp_sends (phone, sent_at);
create index if not exists otp_sends_ip_time    on otp_sends (ip, sent_at);

-- Rate checks:
--   select count(*) from otp_sends where phone = $1 and sent_at > now() - interval '1 day';
--   select count(*) from otp_sends where ip = $1    and sent_at > now() - interval '1 hour';
-- Cleanup (cron):
--   delete from otp_codes where expires_at < now();
--   delete from otp_sends where sent_at < now() - interval '2 days';
