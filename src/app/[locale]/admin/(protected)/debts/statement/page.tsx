import { listDebts } from "@/actions/debts";
import { Link } from "@/i18n/navigation";
import type { DebtRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

const num = (n: number) => n.toLocaleString("en-US");

function Table({ title, rows, total, sign }: { title: string; rows: DebtRow[]; total: number; sign: "+" | "−" }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 font-playfair text-lg text-cream">{title}</h2>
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
                <td className="px-4 py-2 text-cream" dir="ltr">{r.debt_date}</td>
                <td className="px-4 py-2 text-cream" dir="ltr">{sign} {num(Number(r.amount))}</td>
                <td className="px-4 py-2 text-cream-secondary">{r.notes}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-bg-secondary/60">
            <tr>
              <td className="px-4 py-2 text-cream">المجموع</td>
              <td className="px-4 py-2 font-semibold text-cream" dir="ltr">{sign} {num(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

export default async function DebtStatementPage({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  const { name } = await searchParams;
  const all = (await listDebts()).filter((d) => d.kind !== "legacy");
  const person = name ?? all[0]?.name ?? "";
  const rows = all.filter((d) => d.name === person);
  const increases = rows.filter((d) => d.kind === "increase");
  const payments = rows.filter((d) => d.kind === "payment");
  const totalInc = increases.reduce((s, d) => s + Number(d.amount), 0);
  const totalPay = payments.reduce((s, d) => s + Number(d.amount), 0);
  const balance = totalInc - totalPay;

  let running = 0;
  const ledger = rows.map((d) => {
    running += (d.kind === "payment" ? -1 : 1) * Number(d.amount);
    return { d, balance: running };
  });

  return (
    <div dir="rtl" className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
      <Link href="/admin/debts" className="font-inter text-xs text-cream-secondary hover:text-cream">← الديون</Link>
      <h1 className="mt-2 font-playfair text-2xl text-cream">كشف حساب — {person}</h1>

      <div className="mt-5 rounded-xl bg-terracotta px-6 py-5 text-white">
        <p className="font-inter text-sm opacity-90">الرصيد الحالي المستحق</p>
        <p className="mt-1 font-inter text-4xl font-bold" dir="ltr">₺ {num(balance)}</p>
      </div>

      <Table title="الزيادات (+)" rows={increases} total={totalInc} sign="+" />
      <Table title="التسديدات (−)" rows={payments} total={totalPay} sign="−" />

      <section className="mt-6">
        <h2 className="mb-2 font-playfair text-lg text-cream">سجل الحركات</h2>
        <div className="overflow-hidden rounded-xl border border-cream/10">
          <table className="w-full font-inter text-sm">
            <thead className="bg-bg-secondary/60 text-cream-secondary">
              <tr>
                <th className="px-4 py-2 text-right font-medium">التاريخ</th>
                <th className="px-4 py-2 text-right font-medium">البيان</th>
                <th className="px-4 py-2 text-right font-medium">زيادة (+)</th>
                <th className="px-4 py-2 text-right font-medium">تسديد (−)</th>
                <th className="px-4 py-2 text-right font-medium">الرصيد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream/10">
              {ledger.map(({ d, balance: b }) => {
                const pay = d.kind === "payment";
                return (
                  <tr key={d.id}>
                    <td className="px-4 py-2 text-cream" dir="ltr">{d.debt_date}</td>
                    <td className="px-4 py-2 text-cream">{pay ? "دفعة تسديد" : "زيادة دين"}</td>
                    <td className="px-4 py-2 text-terracotta" dir="ltr">{pay ? "" : num(Number(d.amount))}</td>
                    <td className="px-4 py-2 text-green-500" dir="ltr">{pay ? num(Number(d.amount)) : ""}</td>
                    <td className="px-4 py-2 font-semibold text-cream" dir="ltr">{num(b)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
