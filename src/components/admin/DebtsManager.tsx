"use client";

import { useMemo, useState, useTransition } from "react";
import { CheckCircle2, Plus, X } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { createDebt, settleDebt } from "@/actions/debts";
import type { DebtRow } from "@/lib/supabase/types";

const money = (n: number) => `₺ ${n.toLocaleString()}`;
const inputCls =
  "w-full rounded-lg border border-cream/15 bg-bg-primary px-3 py-2 font-inter text-sm text-cream outline-none focus:border-terracotta";

interface FormState {
  name: string;
  amount: string;
  debt_date: string;
  notes: string;
}
const emptyForm = (): FormState => ({
  name: "",
  amount: "",
  debt_date: new Date().toISOString().slice(0, 10),
  notes: "",
});

export function DebtsManager({ debts }: { debts: DebtRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const open = useMemo(() => debts.filter((d) => d.status === "open"), [debts]);
  const paid = useMemo(() => debts.filter((d) => d.status === "paid"), [debts]);
  const totalOwed = open.reduce((sum, d) => sum + Number(d.amount), 0);

  function save() {
    if (!form) return;
    startTransition(async () => {
      try {
        await createDebt({
          name: form.name,
          amount: Number(form.amount),
          debt_date: form.debt_date,
          notes: form.notes,
        });
        setForm(null);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذّر الحفظ");
      }
    });
  }

  function settle(d: DebtRow) {
    if (!window.confirm(`تسديد دين «${d.name}» (${money(Number(d.amount))})؟`)) return;
    startTransition(async () => {
      await settleDebt(d.id);
      router.refresh();
    });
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
        <Button onClick={() => { setError(null); setForm(emptyForm()); }}>
          <Plus size={16} /> دين جديد
        </Button>
      </div>

      {open.length === 0 && (
        <p className="py-12 text-center font-inter text-cream-secondary">ما في ديون مستحقة علينا.</p>
      )}

      {open.length > 0 && (
        <section className="rounded-xl border border-cream/10 bg-bg-secondary/40">
          <ul className="divide-y divide-cream/10">
            {open.map((d) => (
              <li key={d.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-inter text-sm text-cream">{d.name}</p>
                  <p className="mt-0.5 font-inter text-xs text-cream-secondary/70" dir="ltr">{d.debt_date}</p>
                  {d.notes && <p className="mt-1 font-inter text-xs text-cream-secondary/70">{d.notes}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-inter text-sm text-terracotta">{money(Number(d.amount))}</span>
                  <Button variant="ghost" onClick={() => settle(d)} disabled={isPending}>
                    <CheckCircle2 size={15} /> تسديد
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {paid.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-inter text-xs uppercase tracking-widest text-cream-secondary/60">ديون مُسدَّدة</h2>
          <ul className="divide-y divide-cream/10 rounded-xl border border-cream/10 opacity-70">
            {paid.map((d) => (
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
        </section>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-cream/15 bg-bg-primary p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-playfair text-lg text-cream">دين جديد</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="إغلاق"><X size={18} className="text-cream-secondary" /></button>
            </div>
            <div className="space-y-3">
              <label className="block font-inter text-xs text-cream-secondary">الاسم
                <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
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
