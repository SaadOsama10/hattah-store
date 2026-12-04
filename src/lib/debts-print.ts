/** Real browser printing for the debts statement (Save as PDF): the statement is
 * cloned into an isolated light-theme document so print CSS (page breaks, repeated
 * table headers, A4 margins) is honoured instead of slicing a screenshot. */

const PRINT_CSS = `
@page { size: A4; margin: 15mm; }
html, body { background: #fff !important; margin: 0; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
#debts-statement {
  --t-bg-primary: #ffffff; --t-bg-secondary: #efe3cc;
  --t-text-primary: #1e1912; --t-text-secondary: #5b5244;
  --t-terracotta: #a3401b; --t-terracotta-deep: #bf2a3a;
  background: #fff; color: #1e1912; max-width: none; padding: 0;
}
#debts-statement tr { break-inside: avoid; page-break-inside: avoid; }
#debts-statement thead { display: table-header-group; }
#debts-statement tfoot { display: table-footer-group; }
#debts-statement h1, #debts-statement h2 { break-after: avoid; page-break-after: avoid; }
#debts-statement .print-card { break-inside: avoid; page-break-inside: avoid; }
#debts-statement .print-section { break-before: auto; }
#debts-statement .print-person { break-before: page; page-break-before: always; }
#debts-statement .print-person:first-child { break-before: auto; page-break-before: auto; }
`;

export function buildPrintHtml(root: HTMLElement): string {
  const head = [...document.querySelectorAll<HTMLElement>('link[rel="stylesheet"], style')]
    .map((n) => (n instanceof HTMLLinkElement ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML))
    .join("\n");
  const cls = document.documentElement.className;
  return `<!doctype html><html lang="ar" dir="rtl" class="${cls}"><head><meta charset="utf-8"><title>كشف حساب</title>${head}<style>${PRINT_CSS}</style></head><body class="${document.body.className}"><div id="debts-statement" dir="rtl">${root.innerHTML}</div></body></html>`;
}

export function printStatement(root: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    iframe.srcdoc = buildPrintHtml(root);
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
