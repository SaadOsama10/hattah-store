-- Instagram DM assistant. All tables: RLS on, no policy (service role only).
-- Conversations and their messages are deleted after 30 days by pg_cron (end of this file).

create table if not exists bot_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  test_mode boolean not null default true,
  test_usernames text[] not null default '{}',
  delivery_info text not null default 'التوصيل متوفر، وبيوصل خلال يوم ليومين. الكلفة بتتأكد عالواتساب حسب المنطقة.',
  payment_info text not null default 'كاش أو تحويل.',
  extra_info text not null default '',
  whatsapp text not null default '+90 552 998 71 12',
  offer_enabled boolean not null default true,
  offer_name text not null default 'عرض هودي الأطفال الأبيض',
  offer_price numeric(10,2) not null default 500 check (offer_price > 0),
  offer_details text not null default 'هودي الأطفال باللون الأبيض فقط، 4 طبعات: فلسطينية، فلسطين في القلب، فلسطين، FC Palestine. كل مقاسات الأطفال متوفرة.',
  offer_product_ids uuid[] not null default '{}',
  auto_reply_texts text[] not null default '{}',
  daily_reply_limit int not null default 15 check (daily_reply_limit between 1 and 100),
  daily_budget_usd numeric(8,2) not null default 0.50 check (daily_budget_usd >= 0),
  budget_hit_on date,
  last_error text,
  last_error_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into bot_settings (id, offer_product_ids)
select 1, coalesce(array_agg(id), '{}') from products where name_ar like '%هودي%للأطفال%'
on conflict (id) do nothing;

create table if not exists bot_conversations (
  igsid text primary key,
  username text,
  status text not null default 'active' check (status in ('active', 'handoff', 'stopped')),
  handoff_reason text,
  handoff_at timestamptz,
  paused_until timestamptz,
  greeted boolean not null default false,
  unknown_streak int not null default 0,
  failure_notified_at timestamptz,
  lock_until timestamptz,
  last_inbound_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bot_conversations_updated_idx on bot_conversations (updated_at desc);

create table if not exists bot_messages (
  id bigint generated always as identity primary key,
  igsid text not null references bot_conversations(igsid) on delete cascade,
  mid text unique,
  source text not null check (source in ('customer', 'bot', 'auto', 'manual')),
  kind text not null default 'text' check (kind in ('text', 'postback', 'attachment')),
  text text,
  context text,
  handled boolean not null default false,
  sent_at timestamptz not null default now()
);
create index if not exists bot_messages_conversation_idx on bot_messages (igsid, sent_at desc);

create table if not exists bot_usage (
  day date primary key,
  cost_usd numeric(12,6) not null default 0,
  calls int not null default 0,
  replies int not null default 0
);

alter table bot_settings enable row level security;
alter table bot_conversations enable row level security;
alter table bot_messages enable row level security;
alter table bot_usage enable row level security;

-- Atomic daily counter (parallel replies must not lose each other's cost).
create or replace function bot_add_usage(p_day date, p_cost numeric, p_calls int, p_replies int)
returns void language sql set search_path = public as $$
  insert into bot_usage (day, cost_usd, calls, replies) values (p_day, p_cost, p_calls, p_replies)
  on conflict (day) do update set cost_usd = bot_usage.cost_usd + excluded.cost_usd,
    calls = bot_usage.calls + excluded.calls, replies = bot_usage.replies + excluded.replies;
$$;
revoke execute on function bot_add_usage(date, numeric, int, int) from public, anon, authenticated;
grant execute on function bot_add_usage(date, numeric, int, int) to service_role;

-- 30-day retention, daily at 03:20 UTC.
select cron.unschedule(jobid) from cron.job where jobname = 'hattah-bot-cleanup';
select cron.schedule('hattah-bot-cleanup', '20 3 * * *', $$
  delete from public.bot_messages where sent_at < now() - interval '30 days';
  delete from public.bot_conversations where coalesce(last_inbound_at, updated_at) < now() - interval '30 days';
$$);

NOTIFY pgrst, 'reload schema';
