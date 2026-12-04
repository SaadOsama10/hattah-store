-- Official domain: hattahstore.com (was hattah-store.vercel.app).
-- Address printed on post images / captions comes from social_settings.store_url.
alter table social_settings alter column store_url set default 'hattahstore.com';
update social_settings set store_url = 'hattahstore.com' where store_url = 'hattah-store.vercel.app';

-- pg_cron tick → the new domain (keeps the stored Authorization header / CRON_SECRET as is).
select cron.alter_job(jobid, command := replace(command, 'https://hattah-store.vercel.app/', 'https://hattahstore.com/'))
from cron.job where jobname = 'hattah-social-tick';

notify pgrst, 'reload schema';
