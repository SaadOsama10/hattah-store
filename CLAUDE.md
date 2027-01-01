# HATTAH (حَطّة) — دليل المشروع

متجر للمنتجات الفلسطينية. Next.js 15 + TypeScript + Tailwind v4 + Supabase + next-intl (عربي RTL / إنجليزي / تركي). النشر على Vercel تلقائيًا مع كل `git push` على `main`. الدومين الرسمي **https://hattahstore.com** (`NEXT_PUBLIC_SITE_URL` في Vercel، المصدر الوحيد `src/lib/site.ts`)؛ `hattah-store.vercel.app` يحوَّل 308 من `middleware.ts` ما عدا `/api` و`/admin`. عنوان المتجر على صور/كابشنات السوشيال من `social_settings.store_url` (migration 038)، وpg_cron `hattah-social-tick` يستدعي `https://hattahstore.com/api/social/cron`.

## البنية
- `src/app/[locale]/(site)/` — واجهة المتجر العامة. `src/app/[locale]/admin/` — لوحة الأدمن (محمية بجلسة، `login` + `(protected)`).
- `src/actions/` — Server Actions (auth, categories, products, inventory). كلها تبدأ بـ `assertAdminSession()`.
- `src/lib/supabase/` — `public.ts` (anon)، `service.ts` (service role، سيرفر فقط)، `types.ts`.
- `src/lib/inventory-period.ts` — حساب فلتر الفترة الزمنية (بالسنتات كأعداد صحيحة).
- `messages/{ar,en,tr}.json` — الترجمات. واجهة الأدمن عربية فقط (نصوص مباشرة).
- `supabase/migrations/NNN_*.sql` — الـ migrations مرقّمة (آخر واحد 049). `supabase/schema.sql` المخطط الكامل.
- الأسرار في `.env.local` (لا تُطبع ولا تُرفع): `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`.

## منتج بدون سعر (migration 035)
- `products.price_on_request` (boolean، افتراضي false). عند التفعيل: `price` = 0 و`sale_price` = null و`product_quantities.price` اختياري (0). الموقع يعرض شارة «السعر عند الطلب» ولا سلة (`addItem` يرفض)، والطلب واتساب برسالة فيها الاسم والرابط والخيارات، وJSON-LD بدون `offers`.
- السوشيال: `effectivePrice` يرجع `current: 0` ⇒ القوالب/الريل/تفاصيل الكاروسيل تعرض «للطلب تواصل واتساب +رقم» بدل السعر؛ البرومت لا يستلم أي سعر وتُمنع زاوية offer؛ `porViolation` في `validate` يرفض أي سعر/عملة/رخيص/عرض/خصم فيُعاد التوليد؛ الخاتمة `POR_CTA_INDEX`.

## خيارات بأسعار (migration 036)
- الـ«كميات» (`product_quantities`) هي خيارات بسعر لكل خيار؛ الأعمدة `products.option_label_{ar,en,tr}` (اختيارية) تغيّر اسم المجموعة (مثلاً «المقاس») بدل «الكمية». عند تعبئتها: الخيار الأول مختار افتراضيًا، ورسالة واتساب فيها الاسم والخيار والسعر والرابط، والسلة تستخدم الاسم نفسه. سعر المنتج الأساسي يُحفظ = أقل سعر خيار. الكرت يعرض «ابتداءً من/From/Başlangıç».
- السوشيال: `effectivePrice` يرجع `from: true` لمنتج بخيارات أسعارها مختلفة ⇒ القوالب/الكاروسيل/الريل تعرض «ابتداءً من X TL»، والبرومت يتلقى `price_is_starting_from`.

## الديون (دفتر حساب جاري، migration 037/039)
- جدول `debts`: كل صف قيد مستقل، العمود `kind` ∈ `increase` (+) | `payment` (−) | `legacy` (أرشيف قديم لا يُحسب). **الرصيد لكل شخص = Σ الزيادات − Σ الدفعات**؛ لا ربط بين دفعة وزيادة ولا «إغلاق» قيد. `/admin/debts`: سجل حركات بالرصيد المتراكم، «دين جديد» و«تسجيل دفعة» (`createDebt`/`createPayment` في `src/actions/debts.ts`). خارج المبيعات والأرباح والمشتريات والمخزون. **لا تكتب أرقام الديون أو أسماءها في الريبو (عام)**؛ النسخ الاحتياطية خارجه.

## دفتر البضاعة (`/admin/inventory`)
جداول مفعّل عليها RLS بدون أي policy (service role فقط).
- `inventory_batches`: `id, title, batch_date, amount_paid, notes, created_at`. الدين = تكلفة الدفعة − `amount_paid` (يُحسب ولا يُخزَّن).
- `inventory_log`: `id, batch_id, entry_date, item_description, quantity, unit_cost, original_currency, original_unit_cost, status, quantity_sold, unit_sale_price, last_sale_date, notes, created_at`.
- `status` ∈ `in_stock` | `partially_sold` | `sold_out`.
- التكلفة = `quantity × unit_cost`، الإيراد = `quantity_sold × unit_sale_price`، الربح القديم = الإيراد − `quantity_sold × unit_cost`.
- فلتر الفترة (`?from=YYYY-MM-DD&to=YYYY-MM-DD`) يفلتر الدفعات حسب `batch_date`؛ بدون بارامترات الصفحة كما كانت.

## المبيعات (مصدر واحد: جدولا `sales` و`sale_items`، migration 029/030)
- `sales`: `id, sale_date, total_try, notes, created_at` (المجموع على مستوى الطلب). `sale_items`: `sale_id, item_name, product_id?, quantity, unit_price?` — `unit_price` اختياري؛ NULL = البيعة بمجموع واحد فقط ولا يُخترع سعر لكل صنف. RLS بلا policy (service role فقط).
- صفحة `/admin/sales` (إضافة/تعديل/حذف، مجمّعة حسب اليوم). `/admin/inventory` (فلتر الفترة، `view=sales`، الملخصات) تقرأ المبيعات من `sales` فقط؛ **الصافي = المبيعات − المشتريات**، والمشتريات من دفعات الدفتر. `inventory_log.quantity_sold/unit_sale_price` لم تعد تدخل أي مجموع.
- دفعات "الإيرادات التوثيقية" القديمة نُقلت إلى `sales` (28/10 → حُذفت من الدفتر). لا تُنشئ دفعات إيرادات جديدة: سجّل البيع من `/admin/sales`. دفعات المشتريات: `status = 'in_stock'`، `amount_paid` = المدفوع فعليًا.

## بوت رسائل إنستغرام (`/admin/bot`، migration 041–049)
- `src/lib/bot/`: `meta.ts` (Graph API)، `engine.ts` (المنطق)، `brain.ts` (OpenAI Responses، الموديل `BOT_OPENAI_MODEL` افتراضي `gpt-6-luna`، `store:false`)، `catalog.ts` (أداة `search_products` من الداتابيس لحظة السؤال)، `guard.ts` (يرفض أي سعر/رابط/نسبة ليست من نتائج الأدوات). Webhook: `/api/instagram/webhook` (توقيع `META_APP_SECRET`، verify token مشتق منه). إعادة الربط: `POST /api/instagram/connect?action=webhook` بجلسة أدمن.
- **إنستغرام فقط**: اشتراك التطبيق `object=instagram`؛ لا تضف `object=page` (ماسنجر). توكن الرسائل `IG_BOT_TOKEN` منفصل عن توكن النشر `META_ACCESS_TOKEN`؛ لا تعمل Revoke من `hattah-bot` لأنه يلغي الاثنين. يعمل بـ Standard Access (جُرّب 29/12/2026 من حساب غير مضاف) بشرط أن يبقى تطبيق Meta «منشور».
- جداول `bot_settings` (صف واحد)، `bot_conversations`، `bot_messages` (`mid` فريد)، `bot_usage`: RLS بلا policy. pg_cron `hattah-bot-cleanup` يحذف ما عمره 30 يومًا. **لا ترفع محادثة أو اسم زبون للريبو (عام).**
- **معرفة المنتج من الستوري/البوست/الريل/الإعلان/الرسالة المقتبسة** (`media.ts`): جدول `bot_media` (رقم الوسيط ← منتجات). trigger `bot_link_post` على `social_posts` يربط أي منشور لحظة حفظ `ig_media_id`، من أي مسار نشر. منشور فيه أكثر من منتج: ضع `manual_params.product_ids` (uuid[]) في الصف قبل النشر. منشور بلا منتج: `/api/social/cron` يتعرّف عليه من الغلاف (`linkNewPosts`)؛ ستوري منشورة يدويًا: من صورتها عند أول رد. غير متأكد ⇒ يسأل. الصور لا تُحفظ. فحص: `GET /api/instagram/connect?check=stories` بجلسة أدمن.
- **صور وصوت الزبون** (`customer-media.ts`): الصورة تُحلَّل بخطوتين (نوعها وأقرب الأسماء ← مقارنة بصور المنتجات) و`media_key` يحمل النتيجة (`photo:same|unsure|none|other|private|failed`)؛ الصوت عبر `gpt-transcribe` (`voice|voice:failed`). `product_ids` = null يعني التحليل لم ينتهِ (الرد ينتظره). إيصال/بيانات شخصية ⇒ رد ثابت وتحويل للواتساب. لا يُحفظ أي ملف. أرقام الهاتف في الردود تمرّ بـ `ltrPhones`.
- **معلومة ناقصة** (047): ممنوع «ما بعرف/مش موجود/مش مكتوب بالموقع» بأي لغة (`dontKnow` في `guard.ts`: إعادة توليد مرة، ثم رد واتساب جاهز `ASK_WHATSAPP`). الموديل يكتب التفصيل بخانة `missing` ← `bot_log_question` ← جدول `bot_questions` (التكرار يُجمع عبر `same_as`) ← قسم «أسئلة بدها جواب» في `/admin/bot`. جواب المالك يبقى في الصف نفسه: للمنتج يصل عبر `confirmed_by_owner` في `catalog.ts`، وللمتجر (`for_store` أو بلا منتج) عبر `knowledge()` في `brain.ts`. لا توجد طريقة إشعار (إيميل) في المشروع.
- **المخاطبة** (`address.ts`، 048): صيغة محايدة إلا إذا الزبون حكى عن حاله (`addressOf` ← `bot_conversations.address` m/f)؛ لا تُستنتج من اسم أو صورة أو منتج. `wrongAddress` يعيد التوليد. أي نص جاهز جديد لازم يكون محايدًا.
- **البحث** (`catalog.ts`): `rank` (أخطاء إملائية، جمع/مفرد، وزن حسب ندرة الكلمة) على الاسم + `bot_product_terms` (كلمات بديلة ووصف الصور، يولّدها `terms.ts` من `/api/social/cron` لكل منتج جديد أو معدّل، 20 كل مرة وبحد نصف ميزانية اليوم) + الفئة + الوصف. `misplacedPrice` يرفض سعرًا مع اسم/رابط منتج آخر أو بلا اسم.
- **سؤال عن قسم أو نوع** (049): الجواب أول، بدون سؤال توضيحي. أداة `list_section` ترجع رقم قائمة والكود (`sections.ts`) هو اللي بيكتب الأسماء والأسعار من `products` ويقسمها على 1–3 رسائل بين الأسطر (`BotReply.parts`؛ التكملة بـ `context='تكملة'` وما بتنحسب رد). «معلومات الأقسام» بـ `/admin/bot` = `bot_settings.section_info` (`[{name, words, info}]`) بينبعت كامل للسؤال العام (حرفيًا بالعربي، ومترجم سطر بسطر للتركي/الإنجليزي عبر `ownerText` مع مطابقة الأسعار؛ للأطفال أو الكبار بس، الموديل بيختصره)، وبتغلب سعر المنتج وعرض الإعدادات إذا اختلفوا. `asksFirst`/`namesSomething` بـ `brain.ts` يرفضوا الرد اللي بيبدأ بسؤال والزبون ذكر نوع. لا يوجد عمود إخفاء للمنتجات: كل صف بـ `products` منشور.
- **تحويل الواتساب**: الزبون هو اللي بيبعت وفريقنا بيجاوبه هناك. البوت لا يوعد بشيء بعد الرد («بتأكدلك»، «برجعلك»، «استنى») ولا يذكر الموقع كمصدر (`emptyPromise` في `guard.ts`). لا تكتب هذه الصيغ كأمثلة في التعليمات لأن الموديل يقلّدها.
- الـ echo: منّا (نفس mid/النص) ← يُتجاهل؛ خلال 7 ثوانٍ من رسالة الزبون أو ضمن `auto_reply_texts` ← رد تلقائي من Meta؛ غير ذلك ← رد يدوي يُسكت البوت `manual_pause_hours` (إعداد في `/admin/bot`، افتراضي ساعتان) من آخر رد يدوي، ثم يرجع وحده ويرد على الرسائل الجديدة فقط؛ زر الإيقاف لا ينتهي وحده. لا يُسكت المحادثة إلا الرد اليدوي أو زر الإيقاف: بعد إعطاء رقم الواتساب يستمر البوت بالرد (الرقم يُضاف بالكود أول مرة وعند الطلب/الشكوى فقط). الشكوى (`action=complaint`) تضبط `complaint_at` فيظهر تنبيه في `/admin/bot`، و`guard.ts` يرفض أي وعد باسترجاع/تبديل/تعويض. سلوك البوت مذكور في صفحة الخصوصية (`legal.privacySections`)؛ حدّثها إن تغيّر.

## قواعد العمل
- **نفّذ كل شيء بنفسك**: الـ migrations (Supabase SQL Editor عبر Chrome المسجّل دخوله، الصق SQL بـ `monaco.editor.getEditors()[0].setValue(...)` ثم cmd+Enter)، النشر، التوليد (`gh workflow run social-generate.yml -f mode=today -f extra_args="--date=… --only=story@HH:MM --jitter=0"`)، وأي خطوة إعداد. لا تطلب من المستخدم نسخًا/لصقًا/نقرًا إلا إذا احتاجت الخطوة كلمة مرور أو رمز تحقق.
- شغّل الـ migration على Supabase (SQL Editor) **قبل** أي `git push` يعتمد عليه. بعد أي migration بجداول/أعمدة جديدة أضف في آخره `NOTIFY pgrst, 'reload schema';`. لا تفترض أنه اتطبق.
- تعديلات **البيانات** (إدخال دفعات/صفوف) لا تحتاج `git push`. تعديلات **الكود** تحتاج commit + push، ثم التأكد من Vercel (Deployments → Ready).
- لا تعدّل ولا تحذف بيانات موجودة بدون طلب صريح. قبل أي إدخال: افحص عدم وجود تكرار، وطابق المجاميع قبل/بعد.
- قبل الـ push: `npm run build` بدون أخطاء TypeScript.

## أتمتة السوشيال ميديا (`/automation`)
سكربتات Node/TS (Playwright + OpenAI + Meta Graph API) تعمل عبر GitHub Actions (`social-generate.yml` يوميًا 03:00 إسطنبول، `social-publish.yml` كل ساعة عند :35). جداول `social_posts` و`social_settings` (migration 013، الجدول الزمني في 032 (من 13/11): 3 منشورات (10:00، 15:00، 20:00) + 1 كاروسيل (12:30) + 1 ريل (21:30) + 6 ستوريات (09:30، 12:00، 15:30، 18:00، 20:30، 22:30) يوميًا؛ قبله 6+2+3+5) وbucket عام `social-posts`. واجهة الأدمن: `/admin/social` (+`/settings`). الأعمال الثقيلة (توليد/إعادة توليد/نشر الآن) تُطلق من الواجهة عبر `workflow_dispatch` (`GH_DISPATCH_TOKEN`). `DRY_RUN=true` يمنع أي استدعاء لـ Meta. الإعداد: `automation/SETUP_AR.md`.

### التركيز على منتجات (من 14/11، migration 033)
- عمود `social_product_settings.social_weight` (0 استبعاد، 0.5 قليل، 1 عادي، 2 عالي، 4 عالي جدًا؛ غياب الصف = 1؛ العمود numeric(3,1) منذ migration 034). تبويب `/admin/social?tab=focus` («التركيز على منتجات»، `SocialFocus.tsx`): بحث + فلتر فئة، أزرار وزن لكل منتج تُحفظ فورًا، تحديد جماعي وتطبيق وزن، «إعادة الكل لعادي»، ملخص (عدد كل مستوى + نسبة ظهور تقديرية على 5 خانات يوميًا)، وزر «إعادة توليد منشورات الغد بالأوزان الجديدة» (بتأكيد: يلغي approved/draft غير اليدوية لغد ثم `mode=tomorrow`). واجهة الأدمن عربية فقط (قاعدة المشروع).
- `pickProducts` (pipeline.ts) صار اختيارًا عشوائيًا موزونًا: الوزن × عامل تقادم (لم يُنشر ×3، ثم 1→3 على 30 يومًا)؛ وزن 0 لا يُختار أبدًا؛ فترة الهدوء للفيد = القاعدة (auto) × 1.5 / 1 / 0.6 / 0.4 للأوزان 0.5/1/2/4 (تقريب لأعلى لأيام كاملة، حد أدنى يومان)؛ القواعد القديمة باقية (لا تكرار في اليوم عبر `excludeIds`، تفضيل عائلة فئة مختلفة، الستوريز تعيد منتجات البوستات). لا يوجد عمود إخفاء/توفر للمنتجات في المخطط، فالاستبعاد عبر الوزن 0 أو `excluded_product_ids`. تغيير الأوزان لا يمس المنشورات المولّدة.

### نظام التصميم «الغرزة» (من 1/1/2027، الوحيد المستخدم)
- كل الأنواع تُرسم من `automation/src/render/design.ts` + `automation/design/` (`stage.html|css|js`: `build(spec)` ثم `seek(t)`). البوست: star/word/panel/patch/sewn؛ الستوري: rise/spine/hem/curtain/sewn؛ الريل: needle/walk؛ الكاروسيل: بانوراما 5 شرائح. الاختيار تلقائي (`chooseLeastUsed`: لا يتكرر التكوين مع الجار قبله أو بعده) ويُحفظ في `social_posts.design.comp/theme`.
- `design/library.json`: لكل منتج الكلمة المطرّزة والصور المعزولة والمشاهد والصور المستبعدة. الصور المعزولة (محليًا، رُوجعت بالعين) في bucket `social-posts/cutouts/v2/`: لا تحذفها. منتج جديد غير موجود في المكتبة ⇒ عزل تلقائي، وإن فشل ⇒ الصورة الأصلية مخيّطة على القماش. **بكسلات المنتج لا تتغير أبدًا.**
- القوالب القديمة مؤرشفة في `src/render/archive/` (`SOCIAL_DESIGN=classic` يرجعها). أوصاف القوالب القديمة أدناه (reel.ts/story.ts/carousel.ts) تخص الأرشيف.
- النصوص (تلغي قاعدة اللهجة القديمة): فصحى بسيطة، عنوان ≤ 6 كلمات، لا سعر بالعنوان أو أول سطر، «تطريز»، «فلسطين» بدل «غزة»، «التوصيل متوفر» بلا سعر/مجاني/مدة.
- معاينة محلية بلا كتابة: `tsx --env-file=… src/design-preview.ts jobs.json outDir`.

### الريلز (من 26/10)
- `post_type = 'reel'`، العمود `video_url` (يُحذف من التخزين فور النشر). المُصيِّر: `automation/src/render/reel.ts` (Playwright يلتقط إطارات `seek(t)` + ffmpeg، 1080×1920، 30fps، 13.5–16ث: قطعات كل 2–4 نبضات على إيقاع الموسيقى، كل صور المنتج، انتقالات slide/zoom/iris/up/wipe، ميل ثلاثي الأبعاد وparallax، كتابة حركية كلمة بكلمة). كابشن الريل وهوكه من نفس نداء OpenAI. منتج الريل لا يتكرر مع منشورات نفس اليوم.
- الموسيقى (7/11، اختيار المالك): 4 مقاطع من Pixabay (رخصة تجارية بلا إسناد) في bucket **خاص** `social-music` (لا تُرفع للريبو العام): Ancient Egyptian Celebration، Arabic Music Desert، Middle East (Ethnic Arabic Music)، Nopți Arabe. كل ملف مقتطف 45ث من أقوى جزء (بلا مقدمة هادئة، يبدأ على ضربة bar، ويُكرَّر على حدود bars متطابقة العبارة إن قصر) عبر `music/prepare_tracks.py`؛ `tracks.json` فيه bpm مُدقَّق وoffset. التراخيص في `LICENSES.md`. المعالجة وقت الرسم: EQ (treble -2dB@6k) ← loudnorm (ريل -18، ستوري -20 LUFS؛ الهدف مضبوط أقل 1 LU لأن القياس يخرج أعلى) ← limiter ناعم؛ fade-in 0.2ث؛ fade-out 1.8ث للريل (ينتهي على ضربة: مدة الريل = عدد صحيح من النبضات بعد آخر قطعة) و1.5ث للستوري. **لا تُعد `-shortest` إلى ffmpeg في reel.ts/story.ts**: كان يقصّ الصوت إلى ~6ث لأن الإطارات تصل أبطأ من الزمن الحقيقي. `chooseTrack`: قاعدة ±3 أيام لا تتسع لـ4 مقاطع، فيُمنع تكرار المقطع في الفيديو السابق/اللاحق مباشرة ثم الأقل استخدامًا. إعادة رسم ريل/ستوري بمقطع جديد مع إبقاء النص والكابشن: `-f mode=regenerate -f post_id=… -f what=music`. عيّنات: `SAMPLE_TRACKS=a.mp3,… MUSIC_DIR=<dir> SAMPLE_OUT=<dir> tsx src/reel-sample.ts 4`.
- النشر: `meta.ts` (`media_type=REELS`, `share_to_feed=true`, polling حتى 10 دقائق). التحقق دون نشر: `gh workflow run social-publish.yml -f check_reel=<post_id>`. تحويل منشور إلى ريل بنفس الكابشن: `social-generate.yml -f mode=regenerate -f post_id=… -f what=to-reel`. توليد خانات محددة: `-f mode=today -f extra_args="--date=… --only=reel@13:00 --jitter=0"`.
- التنظيف (`automation/src/cleanup.ts`، يعمل بعد التوليد اليومي): صور المنشورات/الستوريات بعد 14 يومًا من موعدها، ومجلدات الأيام اليتيمة بعد 16 يومًا. ffmpeg غير مثبّت على runner → خطوة تثبيته في `social-generate.yml`.
- الريبو **عام** ⇒ دقائق GitHub Actions مجانية وغير محدودة؛ لو صار خاصًا راجع استهلاك `social-publish.yml` (كل 15 دقيقة) وانقل النشر بالكامل إلى مسار Vercel الذي يستدعيه pg_cron.

### تكلفة OpenAI (من 25/10)
- التعليمات الثابتة (`FIXED_INSTRUCTIONS` في `captions.ts`) أولًا وبيانات المنتج آخرًا ⇒ prompt caching (~2000 توكن مخبّأ). الستوريات بوضع `design` (عنوان + سطر فرعي فقط). لا قائمة 30 يومًا في الـ prompt: التكرار يُفحص بالكود، وتُرسل آخر 10 عناوين فقط. إصلاح التقليم/الأرقام/عدد الكلمات بالكود؛ الإعادة للفشل الحقيقي فقط. `reasoning.effort=low`.
- التوليد اليومي 03:00 عبر OpenAI Batch API (`generate.ts --batch` ⇒ جدول `social_batches` ⇒ `collect.ts` عبر `social-collect.yml` يُطلقه مسار Vercel)، ومسار احتياطي بالاستدعاءات العادية عند 07:00 إسطنبول أو فشل الإرسال. أزرار الأدمن (إعادة/تبديل/«توليد الغد») فورية وعادية.
- المفتاح `hattah-social-v2` (Restricted: Responses/Files/Batch Write + Models Read) في سر `OPENAI_API_KEY`؛ القديم `hattah-social` مُلغى.
- القياس: `gh workflow run social-openai-bench.yml -f variant=baseline|new|batch` (لا يكتب في قاعدة البيانات). النتائج ليوم كامل: قبل 0.214$، بعد (عادي) 0.083$، Batch 0.036$.

### المنشور اليدوي (`/admin/social/new`، migration 031)
- معالج: منتج (كل المنتجات) ← نوع/زاوية ← صور بالترتيب ← موعد (أو «انشر الآن»، بلا jitter) ← نص (AI بنداء عادي، أو يدوي) ← موسيقى اختيارية ← معاينة ← اعتماد. الصف `is_manual=true`، `status='composing'` أثناء الإعداد (لا يُنشر ولا يدخل التدوير)، `manual_params` (الصور/الموسيقى/وضع النص)، `render_state` (queued/running/ready/failed).
- البناء: `social-generate.yml mode=manual post_id=…` ← `automation/src/manual.ts` (نفس دوال `pipeline.ts`). الاعتماد يحوّله إلى `approved` فيمرّ بنفس مسار النشر؛ «انشر الآن» يطلق `social-publish.yml`. تحذيرات (لا تمنع): ±20 دقيقة، نفس المنتج ±3 أيام، تكرار موسيقى ريل، النظام مطفأ.
- المسودات `composing` الأقدم من 3 أيام يحذفها `cleanup.ts`. محليًا: `MANUAL_BUILD_LOCAL=1` يشغّل `manual.ts` مباشرة بدل GitHub.

### تعديلات الأدمن اليدوية
- **المالك يعدّل المنشورات من لوحة `/admin/social` بنفسه** (تبديل المنتج، إعادة التصميم/الكابشن، اعتماد/إلغاء اعتماد، «انشر الآن»). هذا طبيعي: لا تعتبر أي تغيّر في المنتج أو الحالة (مثل `draft` بعد «تبديل المنتج») أو تشغيلة `workflow_dispatch` غير مفسّرة، ولا تُبلّغ عنه كمشكلة. مع ذلك تأكد قبل الموعد أن ما سيُنشر `approved` ووسائطه تعمل، واعتمد ما بقي `draft` إن كان المطلوب نشره.

### ستوريات فيديو (من 26/10)
- كل ستوري فيديو 7 ثوانٍ (1080×1920، 30fps) من نفس قالب الستوري الثابت: `render/story.ts` يحرّك الـ DOM نفسه (تكبير/parallax للصورة، ظهور اللوغو، كلمات نصّية متتابعة RTL، السعر بـpop، CTA). الموسيقى من `social-music` بـ ≈ -20 LUFS مع fade. الغلاف (`image_url`) لقطة من الفيديو. `STORY_VIDEO=false` يرجّع الصور الثابتة.
- النشر `media_type=STORIES` + `video_url` (polling حتى 10 دقائق)، ويُحذف الفيديو من التخزين فور النشر. التحقق دون نشر: `social-publish.yml -f check_reel=<post_id>`. إعادة رسم ستوريات موجودة كفيديو بنفس المنتج والنص: `social-generate.yml -f mode=regenerate -f post_id=id1,id2,… -f what=image`.
- الموسيقى: `chooseTrack(kind)`؛ الريلز قاعدة صارمة (لا تكرار بين ريلز خلال ±3 أيام). 11 فيديو يوميًا مقابل 10 مقاطع تجعل «لا تكرار» للستوريات مستحيلًا حسابيًا، فالستوريات تتفادى مقاطع ريلز اليوم ثم الأقل تكرارًا ثم الأقدم استخدامًا.

### كاروسيل، تركي، هاشتاغات، موقع (من 25/10)
- **الكاروسيل** (`post_type='carousel'`، العمود `slides` jsonb، `image_url` = الشريحة الأولى): 3–5 شرائح 1080×1350: شريحة تصميم (قالب المنشور) + حتى 3 صور للمنتج (`render/carousel.ts`) + شريحة تفاصيل (الأسطر التي كتبها الموديل + المقاسات/الألوان + السعر + الرابط والواتساب). منتجات بـ3+ صور ليست في منشورات/ريلز نفس اليوم؛ بدونها يتحول الموعد إلى منشور عادي. النشر: حاويات الأبناء ثم حاوية الكاروسيل ثم النشر (`meta.ts`). التحقق دون نشر: `gh workflow run social-publish.yml -f check_reel=<post_id>` (يدعم الكاروسيل). مواعيده 10:45 و21:00 (ستوري 21:15 صار 21:30).
- **فقرة تركية** (2–3 أسطر) بين العربي والإنجليزي في كل كابشن (`caption_languages` فيه `tr`؛ طول 600–1000 يُقاس بدونها). لإضافتها لكابشنات موجودة دون إعادة كتابتها: `social-generate.yml -f mode=fixup -f extra_args="--date=YYYY-MM-DD"` (`caption-fixup.ts`، يعيد توليد الهاشتاغات أيضًا).
- **هاشتاغات** (`hashtags.ts`): 3 كبيرة + 4 متوسطة + 3 متخصصة/محلية بالعربي والتركي والإنجليزي، تدوير حسب الأقل استخدامًا، ولا تتكرر مجموعة مرتين في اليوم. تصنيف الأحجام تقديري (ليس أرقامًا مقاسة).
- **موقع إسطنبول**: `social_settings.location_id = 106012156106461` (Facebook Places ID لإسطنبول من Wikidata P1997؛ جُرّب بـ Graph API). يُرسل مع المنشورات والكاروسيل والريلز؛ إن رفضه إنستغرام يُنشر العنصر بدونه. ID الاستكشاف 212903416 مرفوض.
- ستوريات 25/10 من 19:00 وستوريات 26/10 كلها فيديو.
- **الكاروسيل: تلميح السحب**: الشريحة الأولى فقط فيها «اسحب للمزيد» + سهم رفيع أسفل اليمين داخل المنطقة الآمنة، وقوس رفيع يخرج من حافتها اليمنى ويكمل في الشريحة الثانية (`FLOW_PATH` في `templates.ts` و`flowIn` في `carousel.ts`). افتراض الاتجاه: التالية على اليمين كما في إنستغرام الافتراضي؛ إن ظهر أن واجهتهم العربية تعكسه فاعكس المسار. إعادة رسم تصميم كاروسيل دون المساس بالكابشن والنصوص: `social-generate.yml -f mode=regenerate -f post_id=… -f what=image`.
- **أيام الاختبار**: لا تُترك أبدًا `approved`. استخدم `generate.ts --test` (تنتهي العناصر `skipped` بخطأ `TEST`)، واحذف صفوفها وملفاتها فورًا بعد الفحص، وتأكد من خلو `social_posts` و`social_batches` و`Storage` منها.

### لهجة النصوص ومنشور محذوف يدويًا
- `FIXED_INSTRUCTIONS` فيها قاعدة الفصحى البسيطة مع أمثلة جيدة وسيئة. عنوان غير طبيعي ⇒ يُستبدل بتحديث `design.headline` ثم `regenerate -f what=image` (بلا OpenAI).
- منشور يحذفه المالك من إنستغرام يدويًا: يُعلَّم `status='skipped'` و`error='DELETED_ON_INSTAGRAM…'` (لا يُحسب في السجل/التدوير)، وإعادة النشر = صف جديد بنفس المنتج. شرط «approved قبل الموعد بـ10 دقائق على الأقل» يُحتسب من وقت الاعتماد الفعلي؛ إن تعذّر يُؤخَّر الموعد ويُذكر ذلك.
