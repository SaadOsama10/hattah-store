"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Download, Plus, Wallet, X } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { createDebt, createPayment } from "@/actions/debts";
import type { DebtRow } from "@/lib/supabase/types";

const DEFAULT_PERSON = "أم عبود";
const num = (n: number) => n.toLocaleString("en-US");
const inputCls =
  "w-full rounded-lg border border-cream/15 bg-bg-primary px-3 py-2 font-inter text-sm text-cream outline-none focus:border-terracotta";

/** Latin symbols inside Arabic text keep their own direction so "(+)" never flips. */
const Ltr = ({ children }: { children: React.ReactNode }) => <bdi dir="ltr">{children}</bdi>;

type Mode = "debt" | "payment";
interface FormState {
  mode: Mode;
  name: string;
  amount: string;
  debt_date: string;
  notes: string;
}
const emptyForm = (mode: Mode): FormState => ({
  mode,
  name: DEFAULT_PERSON,
  amount: "",
  debt_date: new Date().toISOString().slice(0, 10),
  notes: "",
});

interface Statement {
  name: string;
  increases: DebtRow[];
  payments: DebtRow[];
  totalInc: number;
  totalPay: number;
  balance: number;
  ledger: { row: DebtRow; balance: number }[];
}

/** Ledger: balance = Σ increases − Σ payments; entries are independent. Legacy rows are not counted. */
function buildStatements(debts: DebtRow[]): Statement[] {
  const byName = new Map<string, DebtRow[]>();
  for (const d of debts) {
    if (d.kind === "legacy") continue;
    byName.set(d.name, [...(byName.get(d.name) ?? []), d]);
  }
  const list = [...byName].map(([name, rows]) => {
    const increases = rows.filter((r) => r.kind === "increase");
    const payments = rows.filter((r) => r.kind === "payment");
    const totalInc = increases.reduce((s, r) => s + Number(r.amount), 0);
    const totalPay = payments.reduce((s, r) => s + Number(r.amount), 0);
    let running = 0;
    const ledger = rows.map((row) => {
      running += (row.kind === "payment" ? -1 : 1) * Number(row.amount);
      return { row, balance: running };
    });
    return { name, increases, payments, totalInc, totalPay, balance: totalInc - totalPay, ledger };
  });
  return list.sort((a, b) => (a.name === DEFAULT_PERSON ? -1 : b.name === DEFAULT_PERSON ? 1 : 0));
}

function EntryTable({
  title,
  sign,
  rows,
  total,
}: {
  title: string;
  sign: "+" | "−";
  rows: DebtRow[];
  total: number;
}) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 font-playfair text-lg text-cream">
        {title} <Ltr>({sign})</Ltr>
      </h2>
      <div className="overflow-hidden rounded-xl border border-cream/10">
        <table className="w-full font-inter text-sm">
          <thead className="bg-bg-secondary/60 text-cream-secondary">
            <tr>
              <th className="px-4 py-2 text-right font-medium">التاريخ</th>
              <th className="px-4 py-2 text-right font-medium">المبلغ</th>
              <th className="px-4 py-2 text-right font-medium">ملاحظة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream/10">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2 text-cream"><Ltr>{r.debt_date}</Ltr></td>
                <td className="px-4 py-2 text-cream"><Ltr>{sign} {num(Number(r.amount))}</Ltr></td>
                <td className="px-4 py-2 text-cream-secondary">{r.notes}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-bg-secondary/60">
            <tr>
              <td className="px-4 py-2 text-cream">المجموع</td>
              <td className="px-4 py-2 font-semibold text-cream"><Ltr>{sign} {num(total)}</Ltr></td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

export function DebtsManager({ debts }: { debts: DebtRow[] }) {
  const router = useRouter();
  const printRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const statements = useMemo(() => buildStatements(debts), [debts]);

  function openForm(mode: Mode) {
    setError(null);
    setForm(emptyForm(mode));
  }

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

  async function downloadPdf() {
    const el = printRef.current;
    if (!el) return;
    setExporting(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
      const canvas = await html2canvas(el, {
        scale: 2,
        backgroundColor: "#ffffff",
        onclone: (doc) => {
          // Always export in the light palette, whatever theme the admin is using.
          const root = doc.getElementById("debts-statement");
          if (!root) return;
          const vars: Record<string, string> = {
            "--t-bg-primary": "#ffffff",
            "--t-bg-secondary": "#efe3cc",
            "--t-text-primary": "#1e1912",
            "--t-text-secondary": "#5b5244",
            "--t-terracotta": "#a3401b",
            "--t-terracotta-deep": "#bf2a3a",
          };
          for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
          root.style.background = "#ffffff";
        },
      });
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const imgW = pageW - margin * 2;
      const pxPerMm = canvas.width / imgW;
      const sliceH = Math.floor((pageH - margin * 2) * pxPerMm);
      for (let y = 0, page = 0; y < canvas.height; y += sliceH, page++) {
        const part = document.createElement("canvas");
        part.width = canvas.width;
        part.height = Math.min(sliceH, canvas.height - y);
        part.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, part.height, 0, 0, canvas.width, part.height);
        if (page > 0) pdf.addPage();
        pdf.addImage(part.toDataURL("image/jpeg", 0.95), "JPEG", margin, margin, imgW, part.height / pxPerMm);
      }
      pdf.save(`كشف-حساب-${statements[0]?.name ?? "الديون"}.pdf`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-playfair text-2xl text-cream">كشف الحساب</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => openForm("debt")}>
            <Plus size={16} /> دين جديد
          </Button>
          <Button variant="ghost" onClick={() => openForm("payment")}>
            <Wallet size={15} /> تسجيل دفعة
          </Button>
          <Button variant="ghost" onClick={downloadPdf} disabled={exporting || statements.length === 0}>
            <Download size={15} /> {exporting ? "..." : "تحميل PDF"}
          </Button>
        </div>
      </div>

      <div id="debts-statement" ref={printRef} className="bg-bg-primary pb-2">
        {statements.length === 0 && (
          <p className="py-12 text-center font-inter text-cream-secondary">ما في ديون مسجّلة.</p>
        )}

        {statements.map((s) => (
          <div key={s.name} className="mb-10">
            <h2 className="font-playfair text-xl text-cream">{s.name}</h2>
            <p className="mt-1 font-inter text-xs text-cream-secondary">
              لا تدخل في المبيعات ولا الأرباح ولا المشتريات
            </p>

            <div className="mt-4 rounded-xl bg-terracotta px-6 py-5 text-white">
              <p className="font-inter text-sm opacity-90">الرصيد الحالي المستحق</p>
              <p className="mt-1 font-inter text-4xl font-bold"><Ltr>₺ {num(s.balance)}</Ltr></p>
            </div>

            <EntryTable title="الزيادات" sign="+" rows={s.increases} total={s.totalInc} />
            <EntryTable title="التسديدات" sign="−" rows={s.payments} total={s.totalPay} />

            <section className="mt-6">
              <h2 className="mb-2 font-playfair text-lg text-cream">سجل الحركات</h2>
              <div className="overflow-hidden rounded-xl border border-cream/10">
                <table className="w-full font-inter text-sm">
                  <thead className="bg-bg-secondary/60 text-cream-secondary">
                    <tr>
                      <th className="px-4 py-2 text-right font-medium">التاريخ</th>
                      <th className="px-4 py-2 text-right font-medium">البيان</th>
                      <th className="px-4 py-2 text-right font-medium">زيادة <Ltr>(+)</Ltr></th>
                      <th className="px-4 py-2 text-right font-medium">تسديد <Ltr>(−)</Ltr></th>
                      <th className="px-4 py-2 text-right font-medium">الرصيد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream/10">
                    {s.ledger.map(({ row, balance }) => {
                      const pay = row.kind === "payment";
                      return (
                        <tr key={row.id}>
                          <td className="px-4 py-2 text-cream"><Ltr>{row.debt_date}</Ltr></td>
                          <td className="px-4 py-2 text-cream">{pay ? "دفعة تسديد" : "زيادة دين"}</td>
                          <td className="px-4 py-2 text-terracotta">{pay ? "" : <Ltr>+{num(Number(row.amount))}</Ltr>}</td>
                          <td className="px-4 py-2 text-green-600">{pay ? <Ltr>−{num(Number(row.amount))}</Ltr> : ""}</td>
                          <td className="px-4 py-2 font-semibold text-cream"><Ltr>{num(balance)}</Ltr></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ))}
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-cream/15 bg-bg-primary p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-playfair text-lg text-cream">{form.mode === "payment" ? "تسجيل دفعة" : "دين جديد"}</h2>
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
