-- Instagram DM webhook: one row per handled message id, so a retried delivery is never answered twice.
-- Holds no text and no names. RLS on, no policy: service role only.
create table if not exists bot_seen_messages (
  mid text primary key,
  created_at timestamptz not null default now()
);
alter table bot_seen_messages enable row level security;
NOTIFY pgrst, 'reload schema';
