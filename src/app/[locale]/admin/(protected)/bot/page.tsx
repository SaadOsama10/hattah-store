import { BotManager } from "@/components/admin/BotManager";
import { getBotDashboard } from "@/actions/bot";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // the "try a message" box waits for the model

export default async function AdminBotPage() {
  return <BotManager data={await getBotDashboard()} />;
}
