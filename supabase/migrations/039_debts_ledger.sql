-- Debts become a running ledger: every row is an independent entry.
-- increase = +amount, payment = -amount, legacy = old closed history kept for reference (not counted).
-- Balance per person = sum(increase) - sum(payment).
alter table debts add column if not exists kind text not null default 'increase' check (kind in ('increase','payment','legacy'));

NOTIFY pgrst, 'reload schema';
