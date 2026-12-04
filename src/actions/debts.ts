"use server";

import { assertAdminSession } from "@/lib/admin-auth";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import type { DebtRow } from "@/lib/supabase/types";

/** Running ledger of amounts we owe: each row is an independent entry
 * (increase = +, payment = −, legacy = old closed history, not counted).
 * Balance per person = Σ increases − Σ payments. Kept in their own table so
 * they never feed the sales, purchases, profit or stock totals. */
export async function listDebts(): Promise<DebtRow[]> {
  await assertAdminSession();
  const { data, error } = await getServiceSupabaseClient()
    .from("debts")
    .select("*")
    .order("debt_date", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as DebtRow[];
}

export interface DebtInput {
  name: string;
  amount: number;
  debt_date: string;
  notes: string;
}

function validate(input: DebtInput) {
  const name = input.name.trim();
  if (!name) throw new Error("الاسم مطلوب");
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("مبلغ غير صالح");
  if (!input.debt_date) throw new Error("التاريخ مطلوب");
  return { name, amount: input.amount, debt_date: input.debt_date, notes: input.notes.trim() || null };
}

export async function createDebt(input: DebtInput): Promise<void> {
  await assertAdminSession();
  const { error } = await getServiceSupabaseClient()
    .from("debts")
    .insert({ ...validate(input), kind: "increase" });
  if (error) throw new Error(error.message);
}

/** A payment is its own entry, never tied to or closing a particular increase. */
export async function createPayment(input: DebtInput): Promise<void> {
  await assertAdminSession();
  const row = validate(input);
  const supabase = getServiceSupabaseClient();
  const { data, error: readError } = await supabase.from("debts").select("amount, kind").eq("name", row.name);
  if (readError) throw new Error(readError.message);
  const balance = (data ?? []).reduce(
    (sum, d) => sum + (d.kind === "increase" ? Number(d.amount) : d.kind === "payment" ? -Number(d.amount) : 0),
    0
  );
  if (row.amount > balance) throw new Error("الدفعة أكبر من الرصيد المستحق");
  const { error } = await supabase
    .from("debts")
    .insert({ ...row, kind: "payment", status: "paid", paid_at: `${row.debt_date}T12:00:00+00:00` });
  if (error) throw new Error(error.message);
}
