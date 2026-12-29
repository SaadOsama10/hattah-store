-- Which products each published story, post, reel or ad shows. Filled by a trigger the moment a post gets its
-- Instagram id, whatever published it; from the picture for posts without a product or published by hand.
-- Ids only, never the picture.
create table if not exists bot_media (
  media_key text primary key, -- Instagram media id, or "ad:<ad id>"
  product_ids uuid[] not null default '{}', -- empty = looked at, not recognised
  note text,
  source text not null check (source in ('publish', 'manual', 'vision')),
  created_at timestamptz not null default now()
);
alter table bot_media enable row level security;

-- media_key is set when the customer's message points at a story/post/ad/message; product_ids empty = unknown product.
alter table bot_messages add column if not exists media_key text;
alter table bot_messages add column if not exists product_ids uuid[];

-- The year-end reel and the two stories it was split into (scene list of the video).
insert into bot_media (media_key, product_ids, note, source)
select s.ig_media_id,
  array(select p.id from products p join unnest(v.short) with ordinality u(x, o) on p.id::text like u.x || '%' order by u.o),
  v.note, 'manual'
from (values
  ('037f9ca0-a3c6-4da6-b1bd-bd996a1c2084'::uuid, array['495de6f1','31db6155','4d33bbab','2663a285','fc052f64','d8e0cc2d','a1d1cd50','403b2abe','76979922','c7bcf2be','ae5fd675','437d8759'], 'عرض الأطفال الظاهر فيه 4 طبعات بيضاء، ومنها طبعة «فلسطينية» للأطفال'),
  ('e1c662e9-ac05-45e6-8e55-d46efa976a04'::uuid, array['495de6f1','31db6155','4d33bbab','2663a285','fc052f64'], 'عرض الأطفال الظاهر فيها 4 طبعات بيضاء، ومنها طبعة «فلسطينية» للأطفال'),
  ('58aecc26-696e-4a25-aeba-f2b711f3594c'::uuid, array['d8e0cc2d','a1d1cd50','403b2abe','76979922','c7bcf2be','ae5fd675','437d8759'], null)
) as v(post, short, note)
join social_posts s on s.id = v.post and s.ig_media_id is not null
on conflict (media_key) do nothing;

-- Every publishing path writes ig_media_id on social_posts, so the link is made here and not in each script.
-- A post with several products lists them in manual_params.product_ids.
create or replace function bot_link_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare ids uuid[];
begin
  if new.ig_media_id is null then return new; end if;
  if jsonb_typeof(new.manual_params -> 'product_ids') = 'array' then
    ids := array(select jsonb_array_elements_text(new.manual_params -> 'product_ids')::uuid);
  elsif new.product_id is not null then
    ids := array[new.product_id];
  end if;
  if cardinality(ids) > 0 then
    insert into bot_media (media_key, product_ids, source) values (new.ig_media_id, ids, 'publish')
    on conflict (media_key) do update set product_ids = excluded.product_ids, source = 'publish' where bot_media.source <> 'manual';
  end if;
  return new;
exception when others then
  raise warning 'bot_link_post: %', sqlerrm; -- never block publishing
  return new;
end $$;
revoke execute on function bot_link_post() from public, anon, authenticated;
drop trigger if exists bot_link_post on social_posts;
create trigger bot_link_post after insert or update of ig_media_id, product_id, manual_params on social_posts
  for each row execute function bot_link_post();

-- Everything already published.
insert into bot_media (media_key, product_ids, source)
select distinct on (ig_media_id) ig_media_id, array[product_id], 'publish' from social_posts
where ig_media_id is not null and product_id is not null order by ig_media_id, published_at desc
on conflict (media_key) do nothing;
NOTIFY pgrst, 'reload schema';
