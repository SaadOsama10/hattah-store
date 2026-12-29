// Runs in GitHub Actions (the OpenAI key only exists as a repository secret).
// jobs.json: { probe?: true, model, quality, size, jobs: [{ id, prompt, size?, quality? }] }
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const cfg = JSON.parse(readFileSync("catalog/backgrounds/jobs.json", "utf8"));
const H = { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" };
const api = (p, body) => fetch(`https://api.openai.com/v1/${p}`, { method: body ? "POST" : "GET", headers: H, body: body && JSON.stringify(body) });
const out = "catalog/backgrounds/out";
mkdirSync(out, { recursive: true });

if (cfg.probe) {
  const r = await api("models");
  const j = await r.json();
  console.log("models", r.status, (j.data ?? []).map((m) => m.id).filter((m) => /image/.test(m)).join(", ") || JSON.stringify(j).slice(0, 300));
}
const usage = [];
// USD from the real token usage of every request (text in $5, image out $30 per 1M). Stops before the budget can be crossed.
const usd = (u) => ((u?.input_tokens ?? 0) * 5 + (u?.output_tokens ?? 0) * 30) / 1e6;
let spent = cfg.spent_usd ?? 0; const cap = cfg.budget_usd ?? 0, reserve = 0.07; let inflight = 0;
async function one(job) {
  if (spent + (inflight + 1) * reserve > cap) { console.log(job.id, "skipped: budget", spent.toFixed(4)); return false; }
  inflight++;
  try { return await request(job); } finally { inflight--; }
}
async function request(job) {
  const size = job.size ?? cfg.size, quality = job.quality ?? cfg.quality;
  for (let a = 1; a <= 2; a++) {
    let r = await api("images/generations", { model: cfg.model, prompt: job.prompt, size, quality, n: 1, output_format: "png" });
    let j = await r.json().catch(() => ({}));
    let b64 = j.data?.[0]?.b64_json, u = j.usage;
    if (!b64 && [401, 403].includes(r.status)) {
      console.log(job.id, "images endpoint:", r.status, j.error?.message?.slice(0, 200));
      r = await api("responses", { model: cfg.text_model, input: job.prompt, store: false, tools: [{ type: "image_generation", model: cfg.model, size, quality, output_format: "png" }], tool_choice: { type: "image_generation" } });
      j = await r.json().catch(() => ({}));
      b64 = j.output?.find((o) => o.type === "image_generation_call")?.result; u = { ...j.usage, tool: j.tool_usage };
    }
    if (b64) { writeFileSync(`${out}/${job.id}.png`, Buffer.from(b64, "base64")); const cost = usd(u); spent += cost; usage.push({ id: job.id, size, quality, usd: cost, usage: u }); console.log(job.id, "ok", JSON.stringify(u)); return true; }
    console.log(job.id, "try", a, r.status, j.error?.message?.slice(0, 300));
    if (r.status < 500 && r.status !== 429) return false;
    await new Promise((s) => setTimeout(s, 15000 * a));
  }
  return false;
}
const q = [...cfg.jobs]; let bad = 0;
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = q.shift()); ) if (!(await one(j))) bad++; }));
console.log("total usd", spent.toFixed(4));
writeFileSync(`${out}/usage.json`, JSON.stringify(usage, null, 1));
if (bad) { console.log(`${bad} failed`); process.exitCode = 1; }
