"use server";

import { assertAdminSession } from "@/lib/admin-auth";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import type { DebtRow } from "@/lib/supabase/types";

/** Amounts we owe. Kept in their own table so they never feed the sales,
 * purchases, profit or stock totals. Admin-session gated, service role only. */
export async function listDebts(): Promise<DebtRow[]> {
  await assertAdminSession();
  const { data, error } = await getServiceSupabaseClient()
    .from("debts")
    .select("*")
    .order("status", { ascending: false })
    .order("debt_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as DebtRow[];
}

export interface DebtInput {
  name: string;
  amount: number;
  debt_date: string;
  notes: string;
}

export async function createDebt(input: DebtInput): Promise<void> {
  await assertAdminSession();
  const name = input.name.trim();
  if (!name) throw new Error("الاسم مطلوب");
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("مبلغ غير صالح");
  if (!input.debt_date) throw new Error("التاريخ مطلوب");
  const { error } = await getServiceSupabaseClient().from("debts").insert({
    name,
    amount: input.amount,
    debt_date: input.debt_date,
    notes: input.notes.trim() || null,
  });
  if (error) throw new Error(error.message);
}

/** "تسديد": the row stays as history, marked paid, and stops counting as owed. */
export async function settleDebt(id: string): Promise<void> {
  await assertAdminSession();
  const { error } = await getServiceSupabaseClient()
    .from("debts")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "open");
  if (error) throw new Error(error.message);
}
