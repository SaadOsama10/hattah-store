-- The reachability-test table (041) is replaced by bot_messages.mid (042).
drop table if exists bot_seen_messages;
NOTIFY pgrst, 'reload schema';
