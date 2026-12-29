/** Real browser printing for the debts statement (Save as PDF): a compact one-table document built from the data,
 * printed from an isolated iframe. @page margin is 0 so the browser adds no URL/date header or footer; the page
 * padding comes from the content (spacer rows in thead/tfoot repeat it on every page). */

export interface PrintStatement {
  name: string;
  totalInc: number;
  totalPay: number;
  balance: number;
  ledger: { row: { debt_date: string; kind: string; amount: number | string; notes?: string | null }; balance: number }[];
}

/** What an entry was for: the note minus the automatic "زيادة دين +N" / "دفعة تسديد" wording ("" when nothing is left). */
export function entryDetail(notes: string | null | undefined): string {
  const note = (notes ?? "").trim();
  const inc = note.match(/^زيادة دين\s*\+?[\d.,]+\s*(?:\((.*)\))?$/);
  if (inc) return inc[1]?.trim() ?? "";
  const pay = note.match(/^دفعة تسديد[^(]*(?:\((.*)\))?$/);
  if (pay) return /الرصيد|←/.test(pay[1] ?? "") ? "" : (pay[1]?.trim() ?? "");
  return note;
}

const num = (n: number) => n.toLocaleString("en-US");
const ltr = (s: string) => `<bdi dir="ltr">${s}</bdi>`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const PRINT_CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #fff !important; color: #1e1912 !important; }
.person { padding: 12mm 14mm 0; break-before: page; }
.person:first-child { break-before: auto; }
header { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #d9cdb8; padding-bottom: 3mm; }
header h1 { margin: 0; font-size: 18px; line-height: 1.3; }
header p { margin: 0; font-size: 10px; color: #6b6152; }
header img { width: 13mm; height: 13mm; border-radius: 50%; }
.summary { display: flex; margin-top: 3mm; border: 1px solid #d9cdb8; border-radius: 8px; break-inside: avoid; }
.summary div { flex: 1; padding: 1.5mm 3mm; text-align: center; border-inline-start: 1px solid #d9cdb8; font-size: 10px; color: #6b6152; }
.summary div:first-child { border-inline-start: 0; }
.summary b { display: block; font-size: 15px; color: #1e1912; }
.inc, .summary .inc { color: #a3401b; }
.dec, .summary .dec { color: #1f7a45; }
table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: -8mm; }
thead { display: table-header-group; }
tfoot { display: table-footer-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
.space td { height: 12mm; border: 0; padding: 0; }
th { text-align: right; padding: 1.2mm 2mm; font-weight: 700; border-bottom: 1.5px solid #1e1912; }
td { text-align: right; padding: 0.9mm 2mm; line-height: 1.35; border-bottom: 1px solid #ece4d4; }
.bal { font-weight: 700; }
`;

function section(s: PrintStatement, issued: string, logo: string): string {
  const rows = s.ledger
    .map(({ row, balance }) => {
      const pay = row.kind === "payment";
      const amount = num(Number(row.amount));
      const detail = entryDetail(row.notes);
      const label = (pay ? "دفعة تسديد" : "زيادة دين") + (detail ? ` — ${esc(detail)}` : "");
      return `<tr><td>${ltr(row.debt_date)}</td><td>${label}</td><td class="inc">${pay ? "" : ltr(`+${amount}`)}</td><td class="dec">${pay ? ltr(`−${amount}`) : ""}</td><td class="bal">${ltr(num(balance))}</td></tr>`;
    })
    .join("");
  return `<section class="person">
<header><div><h1>كشف حساب — ${esc(s.name)}</h1><p>تاريخ الإصدار: ${ltr(issued)}</p></div><img src="${logo}" alt="حَطّة"></header>
<div class="summary">
<div>إجمالي الزيادات<b class="inc">${ltr(num(s.totalInc))}</b></div>
<div>إجمالي التسديدات<b class="dec">${ltr(num(s.totalPay))}</b></div>
<div>الرصيد المستحق<b>${ltr(`₺ ${num(s.balance)}`)}</b></div>
</div>
<table><thead><tr class="space"><td colspan="5"></td></tr><tr><th>التاريخ</th><th>البيان</th><th>زيادة ${ltr("(+)")}</th><th>تسديد ${ltr("(−)")}</th><th>الرصيد</th></tr></thead>
<tbody>${rows}</tbody><tfoot><tr class="space"><td colspan="5"></td></tr></tfoot></table>
</section>`;
}

/** `head` carries the page's stylesheets (for the Arabic font), `font` the font stack the screen uses. */
export function buildPrintHtml(statements: PrintStatement[], opts: { head: string; font: string; logo: string; issued: string; rootClass: string }): string {
  return `<!doctype html><html lang="ar" dir="rtl" class="${opts.rootClass}"><head><meta charset="utf-8"><title>كشف حساب</title>${opts.head}<style>${PRINT_CSS}body{font-family:${opts.font}}</style></head><body>${statements.map((s) => section(s, opts.issued, opts.logo)).join("")}</body></html>`;
}

export function printOptions() {
  const head = [...document.querySelectorAll<HTMLElement>('link[rel="stylesheet"], style')]
    .map((n) => (n instanceof HTMLLinkElement ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML))
    .join("\n");
  return {
    head,
    font: getComputedStyle(document.querySelector(".font-inter") ?? document.body).fontFamily,
    logo: `${window.location.origin}/images/hattah-logo-sm.webp`,
    issued: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date()),
    rootClass: document.documentElement.className,
  };
}

export function printStatement(statements: PrintStatement[]): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    iframe.srcdoc = buildPrintHtml(statements, printOptions());
    iframe.onload = async () => {
      const win = iframe.contentWindow;
      if (!win) return resolve();
      try {
        await win.document.fonts.ready;
      } catch {
        /* fonts API unavailable: print anyway */
      }
      const done = () => {
        iframe.remove();
        resolve();
      };
      win.addEventListener("afterprint", done);
      win.focus();
      win.print();
      setTimeout(done, 120000);
    };
    document.body.appendChild(iframe);
  });
}
