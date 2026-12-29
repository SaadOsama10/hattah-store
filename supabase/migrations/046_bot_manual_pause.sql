-- How long the bot stays quiet after the owner's own reply, counted from the last one. Editable in /admin/bot.
alter table bot_settings add column if not exists manual_pause_hours numeric(5,2) not null default 2 check (manual_pause_hours between 0.5 and 168);

-- Conversations quiet now because of a manual reply (not the stop button) get the new length. Safe to run again.
update bot_conversations c
set paused_until = m.last_reply + (select manual_pause_hours from bot_settings where id = 1) * interval '1 hour'
from (select igsid, max(sent_at) as last_reply from bot_messages where source = 'manual' group by igsid) m
where m.igsid = c.igsid and c.paused_until > now();

NOTIFY pgrst, 'reload schema';
