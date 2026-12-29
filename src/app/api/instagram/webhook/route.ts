import { after } from "next/server";
import { isValidSignature, safeEqual, verifyToken } from "@/lib/bot/meta";
import { handleEvent, type IgEvent } from "@/lib/bot/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // debounce + lock wait + model calls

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
  let events: IgEvent[] = [];
  try {
    const body = JSON.parse(raw);
    if (body.object === "instagram") events = (body.entry ?? []).flatMap((e: { messaging?: IgEvent[] }) => e.messaging ?? []);
  } catch {
    return new Response("bad request", { status: 400 });
  }
  // Answer Meta right away; the work happens after the response.
  after(async () => {
    await Promise.all(events.map(handleEvent));
  });
  return new Response("ok");
}
