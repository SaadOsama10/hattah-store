-- Questions the bot could not answer, for /admin/bot. The owner's answer stays on the row and becomes something the
-- bot knows: about the product, or about the whole store. The question is a general wording written by the model,
-- not the customer's message; the link to the conversation goes away with the conversation (30 days).
create table if not exists bot_questions (
  id bigint generated always as identity primary key,
  product_id uuid references products(id) on delete cascade, -- null = about the store
  question text not null,
  times int not null default 1,
  igsid text references bot_conversations(igsid) on delete set null, -- the last conversation that asked
  answer text,
  for_store boolean not null default false, -- the answer holds for every product
  status text not null default 'open' check (status in ('open', 'done')),
  first_asked_at timestamptz not null default now(),
  last_asked_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists bot_questions_status_idx on bot_questions (status, last_asked_at desc);
create index if not exists bot_questions_product_idx on bot_questions (product_id);
alter table bot_questions enable row level security;

-- Counts a repeat on the open question it repeats, or adds a new one.
create or replace function bot_log_question(p_question text, p_product text, p_same bigint, p_igsid text)
returns void language plpgsql set search_path = public as $$
declare pid uuid;
begin
  if p_product ~ '^[0-9a-f]{8}$' then
    select id into pid from products where id::text like p_product || '%' limit 1;
  end if;
  update bot_questions set times = times + 1, last_asked_at = now(), igsid = p_igsid
  where id = (
    select id from bot_questions
    where status = 'open' and product_id is not distinct from pid and (id = p_same or question = p_question)
    order by id limit 1
  );
  if not found then
    insert into bot_questions (product_id, question, igsid) values (pid, p_question, p_igsid);
  end if;
end $$;
revoke execute on function bot_log_question(text, text, bigint, text) from public, anon, authenticated;
grant execute on function bot_log_question(text, text, bigint, text) to service_role;

-- Same daily cleanup as before, plus questions closed without an answer.
select cron.unschedule(jobid) from cron.job where jobname = 'hattah-bot-cleanup';
select cron.schedule('hattah-bot-cleanup', '20 3 * * *', $$
  delete from public.bot_messages where sent_at < now() - interval '30 days';
  delete from public.bot_conversations where coalesce(last_inbound_at, updated_at) < now() - interval '30 days';
  delete from public.bot_questions where status = 'done' and answer is null and closed_at < now() - interval '30 days';
$$);

NOTIFY pgrst, 'reload schema';
