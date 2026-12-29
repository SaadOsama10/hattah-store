import "server-only";
import { botPageToken, graph, sendInstagramText } from "@/lib/bot/meta";
import { getServiceSupabaseClient } from "@/lib/supabase/service";

// Reachability test only: answers this exact phrase once, so a real customer's message never gets a test reply.
const PROBE_TEXT = "تجربة حطة";
const PROBE_REPLY = "تجربة ناجحة";

/** Returns true when this call sent the reply (false: other text, or already answered). */
export async function answerProbe(mid: string, senderId: string, text: string | undefined): Promise<boolean> {
  if (text?.trim() !== PROBE_TEXT) return false;
  const { error } = await getServiceSupabaseClient().from("bot_seen_messages").insert({ mid });
  if (error) {
    if (error.code === "23505") return false;
    throw new Error(`dedupe: ${error.message}`);
  }
  await sendInstagramText(senderId, PROBE_REPLY);
  return true;
}

type Conversation = { messages?: { data?: { id: string; message?: string; created_time: string; from?: { id: string } }[] } };

/** Fallback path: the same test through the Conversations API. Returns counts only, no text or names. */
export async function pollProbe() {
  const r = await graph<{ data?: Conversation[] }>(
    "GET",
    `${process.env.META_PAGE_ID}/conversations`,
    { platform: "instagram", limit: "10", fields: "messages.limit(3){id,message,created_time,from}" },
    await botPageToken()
  );
  const messages = (r.data ?? []).flatMap((c) => c.messages?.data ?? []);
  let answered = 0;
  for (const m of messages) {
    const recent = Date.now() - new Date(m.created_time).getTime() < 3600e3;
    if (recent && m.from?.id && (await answerProbe(m.id, m.from.id, m.message))) answered++;
  }
  return { conversations: r.data?.length ?? 0, messages: messages.length, probeFound: messages.some((m) => m.message?.trim() === PROBE_TEXT), answered };
}
