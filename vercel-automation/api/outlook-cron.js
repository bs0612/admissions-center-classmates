import { timingSafeEqual } from "node:crypto";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") return response.status(405).end();
  const secret = process.env.CRON_SECRET;
  const supplied = request.headers.authorization;
  const expected = "Bearer " + secret;
  if (!secret || secret.length < 32 || typeof supplied !== "string") return response.status(401).end();
  const seen = Buffer.from(supplied);
  const required = Buffer.from(expected);
  if (seen.length !== required.length || !timingSafeEqual(seen, required)) return response.status(401).end();

  const site = process.env.ADMISSIONS_SITE_ORIGIN;
  const siteAccess = process.env.SITES_SERVICE_TOKEN;
  const syncToken = process.env.OUTLOOK_SYNC_SECRET;
  if (!site || !siteAccess || !syncToken || syncToken.length < 32) return response.status(503).end();
  try {
    const origin = new URL(site);
    if (origin.protocol !== "https:" || origin.origin !== site || !origin.hostname.endsWith(".chatgpt.site") ||
        origin.username || origin.password) return response.status(503).end();
    const result = await fetch(origin.origin + "/api/outlook-cloud/schedule", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45_000),
      headers: {
        "OAI-Sites-Authorization": "Bearer " + siteAccess,
        "X-Outlook-Sync-Token": syncToken,
      },
    });
    if (!result.ok) return response.status(502).end();
    const report = await result.json();
    if (!Number.isInteger(report.checked) || !Number.isInteger(report.retry)) return response.status(502).end();
    return response.status(200).json({ checked: report.checked, retry: report.retry });
  } catch {
    return response.status(502).end();
  }
}
