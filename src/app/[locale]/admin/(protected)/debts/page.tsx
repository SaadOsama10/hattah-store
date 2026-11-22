import { DebtsManager } from "@/components/admin/DebtsManager";
import { listDebts } from "@/actions/debts";

export const dynamic = "force-dynamic";

export default async function AdminDebtsPage() {
  return <DebtsManager debts={await listDebts()} />;
}
