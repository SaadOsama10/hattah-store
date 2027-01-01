-- What the owner says about a whole category ("هوديات الكبار 850…"), edited in /admin/bot («معلومات الأقسام»).
-- Each entry: { name, words, info }. words = what customers call it, comma separated. An entry wins over product prices.
alter table bot_settings add column if not exists section_info jsonb not null default '[]'::jsonb;

update bot_settings set section_info = jsonb_build_array(jsonb_build_object(
  'name', 'هوديات',
  'words', 'هودي، هوديات، سويت شيرت، hoodie، sweatshirt، kapüşonlu',
  'info', E'هوديات الكبار: 850 ليرة بجميع المقاسات وكل الطبعات، سواء طبعة من المتجر أو طبعة خاصة من الزبون.\nهوديات الأطفال: 600 ليرة.\nعرض حالي على هوديات الأطفال: الهودي الأبيض بأربع طبعات بـ500 ليرة.'
)) where id = 1 and section_info = '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
