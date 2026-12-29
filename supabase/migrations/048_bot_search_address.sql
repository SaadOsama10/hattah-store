-- What a product can be called besides its name: written by the bot itself from the name, description, category and
-- photos (src/lib/bot/terms.ts), again whenever one of those changes. Used only to find the product, never as facts.
create table if not exists bot_product_terms (
  product_id uuid primary key references products(id) on delete cascade,
  terms text not null default '',
  photo text not null default '', -- what the photos show
  source_hash text not null,
  updated_at timestamptz not null default now()
);
alter table bot_product_terms enable row level security;

-- How the customer spoke about themself ("أنا حابب" / "أنا حابة"): the bot keeps the same form of address.
-- null = never said, so the bot stays neutral. Goes away with the conversation (30 days).
alter table bot_conversations add column if not exists address text check (address in ('m', 'f'));

NOTIFY pgrst, 'reload schema';
