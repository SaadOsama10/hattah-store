-- Debts we owe (e.g. to a person): standalone, never part of sales, purchases, profit or stock value.
create table if not exists debts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  amount numeric(12,2) not null check (amount > 0),
  debt_date date not null default current_date,
  notes text,
  status text not null default 'open' check (status in ('open', 'paid')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
alter table debts enable row level security; -- no policy: service role only
NOTIFY pgrst, 'reload schema';
