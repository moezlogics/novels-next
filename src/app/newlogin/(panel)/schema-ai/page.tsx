import { requireAdmin } from "@/lib/admin";
import FactsTool from "@/components/admin/FactsTool";

export const metadata = { title: "Schema data (AI)" };

export default async function SchemaAiPage() {
  await requireAdmin(true);
  return <FactsTool />;
}
