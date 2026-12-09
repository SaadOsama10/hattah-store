-- Heartbeat of the publish trigger (/api/social/cron, called by pg_cron): when it last ran and what it did.
alter table social_settings add column if not exists last_tick_at timestamptz;
alter table social_settings add column if not exists last_tick_note text;
alter table social_settings add column if not exists last_dispatch_at timestamptz;

NOTIFY pgrst, 'reload schema';
