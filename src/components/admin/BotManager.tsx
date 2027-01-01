"use client";

import { useEffect, useState, useTransition } from "react";
import { AlertTriangle, Pause, Play, Power, Send } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import {
  answerBotQuestion, clearBotError, clearComplaint, closeBotQuestion, getBotMessages, saveBotSettings, saveSectionInfo, setBotEnabled, setConversationStatus, setOfferEnabled, suggestAutoReplies, tryBotFile, tryBotReply,
  type BotDashboard, type BotQuestionRow, type BotSettingsInput,
} from "@/actions/bot";
import type { BotConversation, BotMessage, BotSettings, BotTurn } from "@/lib/bot/types";

const field = "w-full rounded-lg border border-cream/20 bg-bg-primary px-3 py-2 font-inter text-sm text-cream focus:border-terracotta focus:outline-none";
const card = "space-y-4 rounded-2xl border border-cream/15 bg-bg-secondary p-5";
const heading = "font-inter text-base font-semibold text-cream";
const hint = "font-inter text-xs text-cream-secondary/70";
const label = "flex flex-col gap-1 font-inter text-sm text-cream";

const usd = (n: number) => `$${Number(n).toFixed(3)}`;
const when = (s: string | null) =>
  s ? new Date(s).toLocaleString("ar-EG", { timeZone: "Europe/Istanbul", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const SOURCE: Record<BotMessage["source"], string> = { customer: "الزبون", bot: "البوت", auto: "رد إنستغرام التلقائي", manual: "ردك اليدوي" };

function stateOf(c: BotConversation): { text: string; tone: string; silent: boolean } {
  if (c.status === "stopped") return { text: "البوت متوقف هنا", tone: "text-terracotta-deep", silent: true };
  if (c.paused_until && new Date(c.paused_until) > new Date()) return { text: `رديت بإيدك، ساكت لحد ${when(c.paused_until)}`, tone: "text-amber-600", silent: true };
  return { text: `البوت بيرد${c.handoff_at ? ` · أخذ رقم الواتساب${c.handoff_reason ? ` (${c.handoff_reason})` : ""}` : ""}`, tone: "text-forest", silent: false };
}

const nameOf = (c: BotConversation) => (c.username ? `@${c.username}` : `…${c.igsid.slice(-6)}`);

export function BotManager({ data }: { data: BotDashboard }) {
  const { settings: s, today } = data;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<void>, done?: string) =>
    start(async () => {
      setMsg(null);
      try {
        await fn();
        if (done) setMsg({ ok: true, text: done });
        router.refresh();
      } catch (e) {
        setMsg({ ok: false, text: (e as Error).message });
      }
    });

  const [wanted, setWanted] = useState<{ igsid: string; at: number } | null>(null); // conversation opened from a question
  const openConversation = (igsid: string) => setWanted({ igsid, at: Date.now() });

  const spent = Number(data.usage.find((u) => u.day === today)?.cost_usd ?? 0);
  const complaints = data.conversations.filter((c) => c.complaint_at);
  const offerEntry = s.section_info.find((e) => new RegExp(`(?<!\\d)${Number(s.offer_price)}(?!\\d)`).test(e.info));
  const overBudget = spent >= Number(s.daily_budget_usd);

  function toggleBot() {
    const question = s.enabled
      ? "إيقاف البوت عن كل المحادثات؟"
      : s.test_mode
        ? "تشغيل البوت بوضع التجربة؟ رح يرد بس على الحسابات اللي حددتها."
        : "تشغيل البوت لكل الزباين؟ وضع التجربة مطفي.";
    if (confirm(question)) run(() => setBotEnabled(!s.enabled));
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-6">
      <h1 className="font-playfair text-3xl text-cream">بوت رسائل إنستغرام</h1>

      {complaints.length > 0 && (
        <Alert title={complaints.length === 1 ? "شكوى بدها متابعتك" : `${complaints.length} شكاوى بدها متابعتك`}>
          {complaints.map((c) => `${nameOf(c)} (${when(c.complaint_at)})`).join("، ")}. بتلاقيها أول قائمة المحادثات تحت.
        </Alert>
      )}
      {overBudget && (
        <Alert title="البوت واقف: وصل الحد اليومي لمصروف OpenAI">
          صرف اليوم {usd(spent)} من {usd(s.daily_budget_usd)}. بيرجع لحاله بكرا، أو ارفع الحد من الإعدادات تحت.
        </Alert>
      )}
      {s.last_error && (
        <Alert title={`آخر خطأ (${when(s.last_error_at)})`} action={<button type="button" className="underline" onClick={() => run(clearBotError)}>تم، اخفيه</button>}>
          <span className="break-words">{s.last_error}</span>
        </Alert>
      )}

      <button
        type="button"
        onClick={toggleBot}
        disabled={pending}
        aria-pressed={s.enabled}
        className={cn(
          "flex w-full items-center justify-between gap-4 rounded-2xl border-2 px-6 py-5 text-start transition-colors disabled:opacity-60",
          s.enabled ? "border-forest bg-forest/10" : "border-terracotta-deep bg-terracotta-deep/10"
        )}
      >
        <span className="flex items-center gap-4">
          <Power size={32} className={s.enabled ? "text-forest" : "text-terracotta-deep"} />
          <span>
            <span className="block font-inter text-xl font-bold text-cream">{s.enabled ? "البوت شغّال" : "البوت متوقف"}</span>
            <span className="block font-inter text-sm text-cream-secondary/80">
              {s.enabled
                ? s.test_mode
                  ? `وضع التجربة: بيرد بس على ${s.test_usernames.length} حساب`
                  : "بيرد على كل الزباين"
                : "ما بيرد على حدا ولا بيخزّن إشي. اضغط للتشغيل"}
            </span>
          </span>
        </span>
        <span className={cn("relative h-9 w-16 shrink-0 rounded-full", s.enabled ? "bg-forest" : "bg-cream/20")}>
          <span className={cn("absolute top-1 h-7 w-7 rounded-full bg-bg-primary shadow transition-all", s.enabled ? "start-8" : "start-1")} />
        </span>
      </button>

      <Toggle
        checked={s.offer_enabled}
        onChange={(v) => run(() => setOfferEnabled(v))}
        label={`${s.offer_name}: ${Number(s.offer_price)} ليرة`}
        description={s.offer_enabled ? offerEntry ? `العرض شغّال والبوت بيذكره. لما يخلص اطفيه، واحذفه كمان من معلومات قسم «${offerEntry.name}» تحت.` : "العرض شغّال والبوت بيذكره. اطفيه لما يخلص." : offerEntry ? `العرض متوقف، بس مكتوب كمان بمعلومات قسم «${offerEntry.name}» والبوت بيذكره من هناك: احذفه منها كمان.` : "العرض متوقف والبوت ما بيذكره."}
      />

      {msg && <p role="status" className={cn("font-inter text-sm", msg.ok ? "text-forest" : "text-terracotta-deep")}>{msg.text}</p>}

      <Questions rows={data.questions} conversations={data.conversations} onOpen={openConversation} run={run} pending={pending} />
      <Conversations key={wanted?.at} wanted={wanted?.igsid ?? null} rows={data.conversations} run={run} pending={pending} />
      <SectionInfos entries={s.section_info} run={run} pending={pending} />
      <TryBox posts={data.posts} />
      <Usage usage={data.usage} today={today} limit={Number(s.daily_budget_usd)} />
      <SettingsForm data={data} run={run} pending={pending} />
    </div>
  );
}

type Run = (fn: () => Promise<void>, done?: string) => void;

function Alert({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border-2 border-terracotta-deep bg-terracotta-deep/10 p-4 font-inter text-sm text-cream">
      <AlertTriangle className="mt-0.5 shrink-0 text-terracotta-deep" size={22} />
      <div className="min-w-0 space-y-1">
        <p className="font-bold text-terracotta-deep">{title}</p>
        <p className="text-cream-secondary">{children}</p>
        {action}
      </div>
    </div>
  );
}

function Questions({ rows, conversations, onOpen, run, pending }: { rows: BotQuestionRow[]; conversations: BotConversation[]; onOpen: (igsid: string) => void; run: Run; pending: boolean }) {
  const open = rows.filter((q) => q.status === "open");
  const answered = rows.filter((q) => q.answer);
  return (
    <section className={card}>
      <h2 className={heading}>أسئلة بدها جواب ({open.length})</h2>
      <p className={hint}>أسئلة البوت حوّلها عالواتساب لأن جوابها مش عنده. اكتب الجواب مرة وحدة، والبوت بيستعمله من الرسالة الجاية.</p>
      {open.length === 0 && <p className="font-inter text-sm text-cream-secondary/70">ما في أسئلة معلّقة.</p>}
      <ul className="divide-y divide-cream/10">
        {open.map((q) => <Question key={q.id} q={q} conversation={conversations.find((c) => c.igsid === q.igsid)} onOpen={onOpen} run={run} pending={pending} />)}
      </ul>
      {answered.length > 0 && (
        <details>
          <summary className="cursor-pointer font-inter text-sm text-terracotta">الأجوبة المحفوظة ({answered.length})</summary>
          <ul className="divide-y divide-cream/10">
            {answered.map((q) => <Question key={q.id} q={q} onOpen={onOpen} run={run} pending={pending} />)}
          </ul>
        </details>
      )}
    </section>
  );
}

function Question({ q, conversation, onOpen, run, pending }: { q: BotQuestionRow; conversation?: BotConversation; onOpen: (igsid: string) => void; run: Run; pending: boolean }) {
  const [answer, setAnswer] = useState(q.answer ?? "");
  const [forStore, setForStore] = useState(q.for_store || !q.product_id);
  const saved = !!q.answer;
  return (
    <li className="space-y-2 py-3 font-inter text-sm">
      <p className="font-semibold text-cream">{q.question}</p>
      <p className={cn(hint, "flex flex-wrap gap-x-3 gap-y-1")}>
        <span>{q.product ?? "عن المتجر"}</span>
        <span>{q.times === 1 ? "انسأل مرة" : `انسأل ${q.times} مرات`}</span>
        <span>آخر مرة {when(q.last_asked_at)}</span>
        {conversation && <button type="button" onClick={() => onOpen(conversation.igsid)} className="text-terracotta underline">افتح المحادثة <span dir="ltr">{nameOf(conversation)}</span></button>}
      </p>
      <textarea rows={2} maxLength={600} value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label={`جواب: ${q.question}`} placeholder="اكتب الجواب هون…" className={field} />
      <div className="flex flex-wrap items-center gap-3">
        {q.product_id && (
          <select value={forStore ? "store" : "product"} onChange={(e) => setForStore(e.target.value === "store")} aria-label="الجواب بينطبق على" className={cn(field, "w-auto")}>
            <option value="product">لهالمنتج بس</option>
            <option value="store">لكل المتجر</option>
          </select>
        )}
        <Button type="button" disabled={pending || !answer.trim()} onClick={() => run(() => answerBotQuestion(q.id, answer, forStore), "انحفظ الجواب، والبوت بيستعمله من هلأ")}>احفظ الجواب</Button>
        <button
          type="button"
          disabled={pending}
          onClick={() => { if (!saved || confirm("البوت رح ينسى هالجواب. متأكد؟")) run(() => closeBotQuestion(q.id)); }}
          className="rounded-lg border border-cream/20 px-3 py-1.5 text-xs text-cream hover:border-terracotta disabled:opacity-50"
        >
          {saved ? "احذف الجواب" : "تم"}
        </button>
      </div>
    </li>
  );
}

function Conversations({ rows, wanted, run, pending }: { rows: BotConversation[]; wanted: string | null; run: Run; pending: boolean }) {
  const [onlyHandoff, setOnlyHandoff] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<BotMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handoffs = rows.filter((r) => r.handoff_at).length;
  const shown = onlyHandoff ? rows.filter((r) => r.handoff_at) : rows;

  useEffect(() => {
    if (!wanted) return;
    void show(wanted);
    document.getElementById(`conversation-${wanted}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remounted (key) for every click on a question's link
  }, []);

  async function show(igsid: string) {
    if (open === igsid) return setOpen(null);
    setOpen(igsid);
    setMessages(null);
    setError(null);
    try {
      setMessages(await getBotMessages(igsid));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={heading}>المحادثات ({rows.length})</h2>
        <button type="button" onClick={() => setOnlyHandoff((v) => !v)} aria-pressed={onlyHandoff} className={cn("rounded-full border px-3 py-1 font-inter text-xs", onlyHandoff ? "border-terracotta bg-terracotta/10 text-terracotta" : "border-cream/20 text-cream-secondary")}>
          تحوّلوا عالواتساب ({handoffs})
        </button>
      </div>
      <p className={hint}>المحادثات بتنحذف لحالها بعد 30 يوم. رسائل المحادثة الساكتة ما بتتخزّن.</p>
      {shown.length === 0 && <p className="font-inter text-sm text-cream-secondary/70">ما في محادثات لسا.</p>}
      <ul className="divide-y divide-cream/10">
        {shown.map((c) => {
          const state = stateOf(c);
          return (
            <li key={c.igsid} id={`conversation-${c.igsid}`} className={cn("py-3", c.complaint_at && "my-2 rounded-xl border-2 border-terracotta-deep bg-terracotta-deep/10 px-3")}>
              {c.complaint_at && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-inter text-sm font-bold text-terracotta-deep">
                  <span className="flex items-center gap-2"><AlertTriangle size={16} /> شكوى{c.complaint_reason ? `: ${c.complaint_reason}` : ""} · {when(c.complaint_at)}</span>
                  <button type="button" disabled={pending} onClick={() => run(() => clearComplaint(c.igsid))} className="text-xs underline disabled:opacity-50">تم، تابعتها</button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => show(c.igsid)} aria-expanded={open === c.igsid} className="min-w-0 flex-1 text-start">
                  <span dir="ltr" className="block truncate text-right font-inter text-sm font-semibold text-cream">{nameOf(c)}</span>
                  <span className={cn("block font-inter text-xs", state.tone)}>{state.text}</span>
                </button>
                <span className={hint}>{when(c.last_inbound_at)}</span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => setConversationStatus(c.igsid, state.silent ? "active" : "stopped"))}
                  className="flex items-center gap-1 rounded-lg border border-cream/20 px-3 py-1.5 font-inter text-xs text-cream hover:border-terracotta disabled:opacity-50"
                >
                  {state.silent ? <><Play size={13} /> رجّع البوت</> : <><Pause size={13} /> وقّف البوت</>}
                </button>
              </div>
              {open === c.igsid && (
                <div className="mt-3 space-y-2 rounded-xl bg-bg-primary p-3 font-inter text-sm">
                  {error && <p className="text-terracotta-deep">{error}</p>}
                  {!messages && !error && <p className={hint}>جاري التحميل…</p>}
                  {messages?.length === 0 && <p className={hint}>ما في رسائل مخزّنة.</p>}
                  {messages?.map((m) => <Bubble key={m.id} source={m.source} text={m.text ?? "[صورة أو ملف]"} note={when(m.sent_at)} />)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Bubble({ source, text, note }: { source: BotMessage["source"]; text: string; note?: string }) {
  return (
    <div className={cn("max-w-[85%] rounded-xl px-3 py-2", source === "customer" ? "me-auto bg-cream/10" : "ms-auto bg-terracotta/10")}>
      <p className={hint}>{SOURCE[source]}{note ? ` · ${note}` : ""}</p>
      <p dir="auto" className="whitespace-pre-line break-words text-cream">{text}</p>
    </div>
  );
}

function SectionInfos({ entries, run, pending }: { entries: BotSettings["section_info"]; run: Run; pending: boolean }) {
  const [rows, setRows] = useState(entries);
  const set = (i: number, patch: Partial<BotSettings["section_info"][number]>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <section className={card}>
      <h2 className={heading}>معلومات الأقسام</h2>
      <p className={hint}>اللي بيحكيه البوت لما حدا يسأل عن القسم كله، متل «ممكن سعر الهودي». المكتوب هون أقوى من أسعار المنتجات. باقي الأقسام بيقرأ البوت أسماءها وأسعارها من المنتجات لحاله.</p>
      {rows.map((e, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-cream/15 p-4">
          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <label className={label}>القسم<input value={e.name} maxLength={60} onChange={(x) => set(i, { name: x.target.value })} className={field} /></label>
            <label className={label}>كلمات تانية إله (بينهم فاصلة)<input value={e.words} maxLength={300} onChange={(x) => set(i, { words: x.target.value })} className={field} /></label>
          </div>
          <label className={label}>المعلومات والأسعار (كل معلومة بسطر، واكتب «ليرة» بعد السعر)
            <textarea rows={4} maxLength={800} value={e.info} onChange={(x) => set(i, { info: x.target.value })} className={field} />
          </label>
          <button type="button" className="font-inter text-xs text-terracotta-deep underline" onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>احذف القسم</button>
        </div>
      ))}
      <div className="flex items-center gap-4">
        <Button type="button" disabled={pending} onClick={() => run(() => saveSectionInfo(rows), "انحفظت معلومات الأقسام، والبوت بيستعملها من هلأ")}>احفظ معلومات الأقسام</Button>
        <button type="button" className="font-inter text-xs text-terracotta underline" onClick={() => setRows((r) => [...r, { name: "", words: "", info: "" }])}>أضف قسم</button>
      </div>
    </section>
  );
}

function TryBox({ posts }: { posts: BotDashboard["posts"] }) {
  const [post, setPost] = useState("");
  const [turns, setTurns] = useState<(BotTurn & { note?: string })[]>([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function ask() {
    const q = text.trim();
    if ((!q && !file) || pending) return;
    if (file) {
      const form = new FormData();
      form.set("file", file);
      form.set("text", q);
      setError(null);
      start(async () => {
        const r = await tryBotFile(form);
        if (!r.ok) return setError(r.error);
        setFile(null);
        setText("");
        await reply([...turns, { ...r.turn, note: r.turn.context ?? undefined }]);
      });
      return;
    }
    const next: (BotTurn & { note?: string })[] = [...turns, { source: "customer", kind: "text", text: q, context: null, media_key: post || null, note: post ? `رد على ${posts.find((p) => p.id === post)?.label}` : undefined }];
    setPost("");
    setText("");
    setError(null);
    start(() => reply(next));
  }

  async function reply(next: (BotTurn & { note?: string })[]) {
      setTurns(next);
      const r = await tryBotReply(next.map(({ source, kind, text: t, context, media_key, product_ids }) => ({ source, kind, text: t, context, media_key, product_ids })));
      if (!r.ok) return setError(r.error);
      const label = { reply: "رد", handoff: "توجيه عالواتساب", complaint: "شكوى، بيطلعلك تنبيه", skip: "ما بيرد" }[r.reply.action];
      const parts = r.reply.parts.length ? r.reply.parts : ["—"];
      setTurns([...next, ...parts.map((t, i) => ({ source: "bot" as const, kind: "text" as const, text: t, context: null, note: i ? "تكملة بنفس الرد" : `${label} · ${r.reply.reason}${r.reply.missing.length ? ` · بدها جواب منك: ${r.reply.missing.map((m) => `${m.question} (${m.product ? "للمنتج" : "للمتجر"})`).join(" + ")}` : ""} · $${r.reply.costUsd.toFixed(5)}` }))]);
  }

  return (
    <section className={card}>
      <div className="flex items-center justify-between">
        <h2 className={heading}>جرّب البوت هون</h2>
        {turns.length > 0 && <button type="button" onClick={() => { setTurns([]); setError(null); }} className="font-inter text-xs text-terracotta underline">محادثة جديدة</button>}
      </div>
      <p className={hint}>رد حقيقي من البوت، بس ما بينبعت لإنستغرام ولا بيتخزّن. بيشتغل حتى لو البوت متوقف.</p>
      <div className="space-y-2" aria-live="polite">
        {turns.map((t, i) => <Bubble key={i} source={t.source} text={t.text ?? "[صورة أو صوت]"} note={t.note} />)}
        {pending && <p className={hint}>عم بيكتب…</p>}
        {error && <p className="font-inter text-sm text-terracotta-deep">{error}</p>}
      </div>
      <select value={post} onChange={(e) => setPost(e.target.value)} aria-label="كأنه رد على" className={field}>
        <option value="">رسالة عادية (مش رد على ستوري أو منشور)</option>
        {posts.map((p) => <option key={p.id} value={p.id}>كأنه رد على {p.label}</option>)}
      </select>
      <label className={label}>صورة أو رسالة صوتية (اختياري)
        <input key={file ? "chosen" : "empty"} type="file" accept="image/jpeg,image/png,image/webp,audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={field} />
      </label>
      {file && <p className={hint}>{file.name}</p>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="رسالة تجربة" placeholder="بكم هودي الأطفال؟" className={field} />
        <Button type="submit" disabled={pending || (!text.trim() && !file)} aria-label="جرّب"><Send size={16} /></Button>
      </form>
    </section>
  );
}

function Usage({ usage, today, limit }: { usage: BotDashboard["usage"]; today: string; limit: number }) {
  const t = usage.find((u) => u.day === today);
  return (
    <section className={card}>
      <h2 className={heading}>مصروف OpenAI</h2>
      <p className="font-inter text-sm text-cream">اليوم: <b>{usd(t?.cost_usd ?? 0)}</b> من {usd(limit)} · {t?.replies ?? 0} رد</p>
      {usage.length > 0 && (
        <table className="w-full font-inter text-sm text-cream-secondary">
          <thead><tr className="text-start text-xs"><th className="py-1 text-start font-normal">اليوم</th><th className="text-start font-normal">الردود</th><th className="text-start font-normal">المصروف</th></tr></thead>
          <tbody>{usage.map((u) => <tr key={u.day} className="border-t border-cream/10"><td className="py-1.5">{u.day}</td><td>{u.replies}</td><td>{usd(u.cost_usd)}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

function SettingsForm({ data, run, pending }: { data: BotDashboard; run: Run; pending: boolean }) {
  const s = data.settings;
  const [f, setF] = useState<BotSettingsInput>({
    test_mode: s.test_mode, test_usernames: s.test_usernames, delivery_info: s.delivery_info, payment_info: s.payment_info, extra_info: s.extra_info,
    whatsapp: s.whatsapp, offer_name: s.offer_name, offer_price: Number(s.offer_price), offer_details: s.offer_details, offer_product_ids: s.offer_product_ids,
    auto_reply_texts: s.auto_reply_texts, daily_reply_limit: s.daily_reply_limit, manual_pause_hours: Number(s.manual_pause_hours), daily_budget_usd: Number(s.daily_budget_usd),
  });
  const [names, setNames] = useState(s.test_usernames.join("، "));
  const [filter, setFilter] = useState("");
  const [found, setFound] = useState<{ text: string; count: number }[] | null>(null);
  const [findError, setFindError] = useState<string | null>(null);
  const [finding, startFinding] = useTransition();
  const set = (patch: Partial<BotSettingsInput>) => setF((p) => ({ ...p, ...patch }));
  const products = data.products.filter((p) => (filter ? p.name_ar.includes(filter) : f.offer_product_ids.includes(p.id)));

  function save() {
    const input = { ...f, test_usernames: names.split(/[\s,،]+/).filter(Boolean) };
    if (s.enabled && s.test_mode && !f.test_mode && !confirm("البوت شغّال، وإطفاء وضع التجربة يعني بيصير يرد على كل الزباين. متأكد؟")) return;
    run(() => saveBotSettings(input), "انحفظت الإعدادات");
  }

  return (
    <section className={card}>
      <h2 className={heading}>الإعدادات</h2>
      <Toggle checked={f.test_mode} onChange={(v) => set({ test_mode: v })} label="وضع التجربة" description="البوت بيرد بس على الحسابات المكتوبة تحت." />
      <label className={label}>حسابات التجربة (اسم المستخدم، بينهم فاصلة)
        <input dir="ltr" value={names} onChange={(e) => setNames(e.target.value)} className={field} />
      </label>

      <label className={label}>التوصيل<textarea rows={2} value={f.delivery_info} onChange={(e) => set({ delivery_info: e.target.value })} className={field} /></label>
      <label className={label}>الدفع<input value={f.payment_info} onChange={(e) => set({ payment_info: e.target.value })} className={field} /></label>
      <label className={label}>معلومات إضافية (اختياري)<textarea rows={2} value={f.extra_info} onChange={(e) => set({ extra_info: e.target.value })} className={field} /></label>
      <label className={label}>واتساب<input dir="ltr" value={f.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} className={field} /></label>

      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <label className={label}>اسم العرض<input value={f.offer_name} onChange={(e) => set({ offer_name: e.target.value })} className={field} /></label>
        <label className={label}>سعره (ليرة)<input type="number" min={1} value={f.offer_price} onChange={(e) => set({ offer_price: Number(e.target.value) })} className={field} /></label>
      </div>
      <label className={label}>على شو بينطبق<textarea rows={2} value={f.offer_details} onChange={(e) => set({ offer_details: e.target.value })} className={field} /></label>
      <fieldset className="space-y-2">
        <legend className="font-inter text-sm text-cream">منتجات العرض ({f.offer_product_ids.length})</legend>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="بحث عن منتج" placeholder="ابحث لتضيف منتج…" className={field} />
        <div className="max-h-48 space-y-1 overflow-y-auto">
          {products.map((p) => (
            <label key={p.id} className="flex items-center gap-2 font-inter text-sm text-cream-secondary">
              <input type="checkbox" checked={f.offer_product_ids.includes(p.id)} onChange={(e) => set({ offer_product_ids: e.target.checked ? [...f.offer_product_ids, p.id] : f.offer_product_ids.filter((x) => x !== p.id) })} />
              {p.name_ar}
            </label>
          ))}
        </div>
      </fieldset>

      <label className={label}>مدة سكوت البوت بعد ردك اليدوي (ساعات)<input type="number" min={0.5} max={168} step={0.5} value={f.manual_pause_hours} onChange={(e) => set({ manual_pause_hours: Number(e.target.value) })} className={field} /></label>
      <p className={hint}>بتنحسب من آخر رد يدوي منك، وكل رد جديد بيبدأ العد من أول. بعدها البوت بيرجع لحاله ويرد على الرسايل الجديدة بس. تغيير المدة بينطبق على ردودك الجاية. زر «وقّف البوت» ما إله مدة: بيضل ساكت لحد ما ترجّعه.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>أقصى عدد ردود باليوم لكل زبون<input type="number" min={1} max={100} value={f.daily_reply_limit} onChange={(e) => set({ daily_reply_limit: Number(e.target.value) })} className={field} /></label>
        <label className={label}>الحد اليومي لمصروف OpenAI ($)<input type="number" min={0} step={0.1} value={f.daily_budget_usd} onChange={(e) => set({ daily_budget_usd: Number(e.target.value) })} className={field} /></label>
      </div>

      <fieldset className="space-y-2">
        <legend className="font-inter text-sm text-cream">نصوص الرد التلقائي من إنستغرام</legend>
        <p className={hint}>هاي النصوص ما بتنحسب ردك اليدوي، فالبوت ما بيسكت بسببها. أي رد بيوصل خلال 7 ثواني من رسالة الزبون بينحسب تلقائي كمان.</p>
        {f.auto_reply_texts.map((t, i) => (
          <div key={i} className="flex items-start gap-2">
            <textarea rows={2} value={t} onChange={(e) => set({ auto_reply_texts: f.auto_reply_texts.map((x, j) => (j === i ? e.target.value : x)) })} className={field} aria-label={`نص تلقائي ${i + 1}`} />
            <button type="button" className="font-inter text-xs text-terracotta-deep underline" onClick={() => set({ auto_reply_texts: f.auto_reply_texts.filter((_, j) => j !== i) })}>احذف</button>
          </div>
        ))}
        <div className="flex gap-4 font-inter text-xs text-terracotta">
          <button type="button" className="underline" onClick={() => set({ auto_reply_texts: [...f.auto_reply_texts, ""] })}>أضف نص</button>
          <button type="button" className="underline" disabled={finding} onClick={() => startFinding(async () => {
            const r = await suggestAutoReplies();
            setFindError(r.ok ? null : r.error);
            setFound(r.ok ? r.texts : null);
          })}>{finding ? "عم بدوّر…" : "دوّر عليها بالمحادثات"}</button>
        </div>
        {findError && <p className="font-inter text-xs text-terracotta-deep">{findError}</p>}
        {found && found.filter((x) => !f.auto_reply_texts.includes(x.text)).map((x) => (
          <button key={x.text} type="button" onClick={() => set({ auto_reply_texts: [...f.auto_reply_texts, x.text] })} className="block w-full whitespace-pre-line rounded-lg border border-dashed border-cream/25 p-2 text-start font-inter text-xs text-cream-secondary hover:border-terracotta">
            + {x.text} <span className="text-cream-secondary/60">(تكرر بـ {x.count} محادثات)</span>
          </button>
        ))}
        {found?.length === 0 && <p className={hint}>ما لقيت نص متكرر.</p>}
      </fieldset>

      <Button type="button" onClick={save} disabled={pending}>احفظ الإعدادات</Button>
    </section>
  );
}
