import { after } from "next/server";
import { isValidSignature, safeEqual, verifyToken } from "@/lib/bot/meta";
import { answerProbe } from "@/lib/bot/probe";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Messaging = {
  sender?: { id?: string };
  message?: { mid?: string; text?: string; is_echo?: boolean };
};

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (process.env.META_APP_SECRET && q.get("hub.mode") === "subscribe" && safeEqual(q.get("hub.verify_token") ?? "", verifyToken())) {
    return new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
  }
  return new Response("forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!process.env.META_APP_SECRET || !isValidSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("invalid signature", { status: 401 });
  }
  let events: Messaging[] = [];
  try {
    const body = JSON.parse(raw);
    if (body.object === "instagram") events = (body.entry ?? []).flatMap((e: { messaging?: Messaging[] }) => e.messaging ?? []);
  } catch {
    return new Response("bad request", { status: 400 });
  }
  // Answer Meta right away; the work happens after the response.
  after(async () => {
    for (const e of events) await handle(e).catch((err) => console.error("[ig-webhook]", (err as Error).message));
  });
  return new Response("ok");
}

async function handle(e: Messaging) {
  const m = e.message;
  // No text, name or sender id in the logs.
  console.log("[ig-webhook] event", { echo: m?.is_echo === true, hasText: !!m?.text });
  if (!m?.mid || m.is_echo || !e.sender?.id) return;
  if (await answerProbe(m.mid, e.sender.id, m.text)) console.log("[ig-webhook] probe answered");
}
