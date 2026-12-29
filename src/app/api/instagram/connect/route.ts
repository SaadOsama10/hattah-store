import { isAdminAuthenticated } from "@/lib/admin-auth";
import { connectionStatus, connectWebhook } from "@/lib/bot/meta";
import { pollProbe } from "@/lib/bot/probe";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Admin only. GET: token scopes + subscription state (never a token value).
// POST ?action=webhook: connect the webhook. POST ?action=poll: test the Conversations API instead.
async function run(work: () => Promise<unknown>) {
  if (!(await isAdminAuthenticated())) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json({ ok: true, result: await work() });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }
}

export const GET = () => run(connectionStatus);

export function POST(request: Request) {
  const action = new URL(request.url).searchParams.get("action");
  if (action === "poll") return run(pollProbe);
  if (action === "webhook") {
    return run(async () => {
      const via = await connectWebhook(`${SITE_URL}/api/instagram/webhook`);
      return { via, ...(await connectionStatus()) };
    });
  }
  return Response.json({ error: "unknown action" }, { status: 400 });
}
