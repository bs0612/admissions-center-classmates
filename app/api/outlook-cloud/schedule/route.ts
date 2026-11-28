import { checkCronAuth, outlookConfig } from "../../../outlook-cloud-auth";
import { syncDueOutlook } from "../../../outlook-cloud-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!await checkCronAuth(request)) return new Response(null, { status: 401 });
  const config = outlookConfig();
  if (!config) return new Response(null, { status: 503 });
  return Response.json(await syncDueOutlook(config), { headers: { "Cache-Control": "no-store" } });
}
