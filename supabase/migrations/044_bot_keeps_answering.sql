-- The bot keeps answering after it gives the WhatsApp number; a complaint raises an alert in /admin/bot instead.
-- Only the owner's manual reply (24 h) or the stop button silences a conversation.
alter table bot_conversations add column if not exists complaint_at timestamptz;
alter table bot_conversations add column if not exists complaint_reason text;
update bot_conversations set status = 'active', unknown_streak = 0 where status = 'handoff';
alter table bot_conversations drop constraint if exists bot_conversations_status_check;
alter table bot_conversations add constraint bot_conversations_status_check check (status in ('active', 'stopped'));
NOTIFY pgrst, 'reload schema';
