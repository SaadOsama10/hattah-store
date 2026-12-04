"use client";

import { useMemo, useState, useTransition } from "react";
import { FileText, Plus, Wallet, X } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { createDebt, createPayment } from "@/actions/debts";
import type { DebtRow } from "@/lib/supabase/types";

const money = (n: number) => `₺ ${n.toLocaleString()}`;
const inputCls =
  "w-full rounded-lg border border-cream/15 bg-bg-primary px-3 py-2 font-inter text-sm text-cream outline-none focus:border-terracotta";

type Mode = "debt" | "payment";
interface FormState {
  mode: Mode;
  name: string;
  amount: string;
  debt_date: string;
  notes: string;
}
const emptyForm = (mode: Mode, name = ""): FormState => ({
  mode,
  name,
  amount: "",
  debt_date: new Date().toISOString().slice(0, 10),
  notes: "",
});

interface Person {
  name: string;
  /** Ledger entries newest first, each with the balance right after it. */
  entries: { row: DebtRow; balance: number }[];
  balance: number;
}

/** Ledger: balance = Σ increases − Σ payments; entries are independent. Legacy rows are history only. */
function buildPeople(debts: DebtRow[]): Person[] {
  const byName = new Map<string, DebtRow[]>();
  for (const d of debts) {
    if (d.kind === "legacy") continue;
    byName.set(d.name, [...(byName.get(d.name) ?? []), d]);
  }
  return [...byName].map(([name, rows]) => {
    let balance = 0;
    const entries = rows.map((row) => {
      balance += (row.kind === "payment" ? -1 : 1) * Number(row.amount);
      return { row, balance };
    });
    return { name, entries: entries.reverse(), balance };
  });
}

export function DebtsManager({ debts }: { debts: DebtRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const people = useMemo(() => buildPeople(debts), [debts]);
  const legacy = useMemo(() => debts.filter((d) => d.kind === "legacy"), [debts]);
  const totalOwed = people.reduce((sum, p) => sum + p.balance, 0);

  function save() {
    if (!form) return;
    startTransition(async () => {
      try {
        const input = {
          name: form.name,
          amount: Number(form.amount),
          debt_date: form.debt_date,
          notes: form.notes,
        };
        if (form.mode === "payment") await createPayment(input);
        else await createDebt(input);
        setForm(null);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذّر الحفظ");
      }
    });
  }

  function openForm(mode: Mode, name = "") {
    setError(null);
    setForm(emptyForm(mode, name));
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-playfair text-2xl text-cream">الديون</h1>
          <p className="mt-1 font-inter text-sm text-cream-secondary">
            المستحق علينا <b className="text-terracotta">{money(totalOwed)}</b> · لا تدخل في المبيعات ولا الأرباح ولا المشتريات
          </p>
        </div>
        <Button onClick={() => openForm("debt")}>
          <Plus size={16} /> دين جديد
        </Button>
      </div>

      {people.length === 0 && (
        <p className="py-12 text-center font-inter text-cream-secondary">ما في ديون مسجّلة.</p>
      )}

      {people.map((p) => (
        <section key={p.name} className="mb-6 rounded-xl border border-cream/10 bg-bg-secondary/40">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream/10 px-4 py-3">
            <div>
              <p className="font-inter text-sm text-cream">{p.name}</p>
              <p className="font-inter text-xs text-cream-secondary">
                الرصيد المستحق <b className={p.balance > 0 ? "text-terracotta" : "text-cream"}>{money(p.balance)}</b>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={{ pathname: "/admin/debts/statement", query: { name: p.name } }}
                className="inline-flex items-center gap-1 rounded-lg px-3 py-2 font-inter text-sm text-cream-secondary hover:text-cream"
              >
                <FileText size={15} /> كشف الحساب
              </Link>
              <Button variant="ghost" onClick={() => openForm("payment", p.name)} disabled={isPending}>
                <Wallet size={15} /> تسجيل دفعة
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-cream/10">
            {p.entries.map(({ row, balance }) => {
              const pay = row.kind === "payment";
              return (
                <li key={row.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-inter text-xs text-cream-secondary/70" dir="ltr">{row.debt_date}</p>
                    <p className="mt-0.5 font-inter text-sm text-cream">{pay ? "دفعة" : "زيادة"}</p>
                    {row.notes && <p className="mt-1 font-inter text-xs text-cream-secondary/70">{row.notes}</p>}
                  </div>
                  <div className="shrink-0 text-left">
                    <p className={`font-inter text-sm ${pay ? "text-green-500" : "text-terracotta"}`} dir="ltr">
                      {pay ? "−" : "+"}{money(Number(row.amount))}
                    </p>
                    <p className="mt-0.5 font-inter text-xs text-cream-secondary/70">الرصيد {money(balance)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {legacy.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer font-inter text-xs uppercase tracking-widest text-cream-secondary/60">
            أرشيف قديم (مسدَّد قبل الدفتر، لا يدخل بالحساب)
          </summary>
          <ul className="mt-2 divide-y divide-cream/10 rounded-xl border border-cream/10 opacity-70">
            {legacy.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-inter text-sm text-cream">{d.name}</p>
                  <p className="font-inter text-xs text-cream-secondary/70" dir="ltr">
                    {d.debt_date}{d.paid_at ? ` → ${d.paid_at.slice(0, 10)}` : ""}
                  </p>
                </div>
                <span className="font-inter text-sm text-cream line-through">{money(Number(d.amount))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-cream/15 bg-bg-primary p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-playfair text-lg text-cream">{form.mode === "payment" ? "تسجيل دفعة" : "دين جديد"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="إغلاق"><X size={18} className="text-cream-secondary" /></button>
            </div>
            <div className="space-y-3">
              <label className="block font-inter text-xs text-cream-secondary">الاسم
                <input
                  className={inputCls}
                  value={form.name}
                  readOnly={form.mode === "payment"}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="font-inter text-xs text-cream-secondary">المبلغ (₺)
                  <input type="number" min="0" step="0.01" className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                </label>
                <label className="font-inter text-xs text-cream-secondary">التاريخ
                  <input type="date" className={inputCls} value={form.debt_date} onChange={(e) => setForm({ ...form, debt_date: e.target.value })} />
                </label>
              </div>
              <label className="block font-inter text-xs text-cream-secondary">ملاحظة
                <textarea rows={2} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
              {error && <p className="font-inter text-sm text-terracotta-deep">{error}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => setForm(null)}>إلغاء</Button>
                <Button onClick={save} disabled={isPending}>{isPending ? "..." : "حفظ"}</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
