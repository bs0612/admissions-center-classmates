import { getChatGPTUser } from "../../../chatgpt-auth";
import { finishAuthorization, oauthCookie, outlookConfig } from "../../../outlook-cloud-auth";
import { saveConnection } from "../../../outlook-cloud-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return new Response("请先重新登录，再连接 Outlook。", { status: 401 });
  const config = outlookConfig();
  if (!config) return new Response("站点还没有开通微软授权。", { status: 503 });
  const query = new URL(request.url).searchParams;
  const cookie = (request.headers.get("cookie") ?? "").split(";").map((value) => value.trim())
    .find((value) => value.startsWith(oauthCookie + "="))?.slice(oauthCookie.length + 1);
  let result = "failed";
  if (cookie && query.has("code") && query.has("state")) {
    try {
      const refresh = await finishAuthorization(config, user.userId, cookie, query.get("state")!, query.get("code")!);
      await saveConnection(config, user.userId, refresh);
      result = "connected";
    } catch { /* Authorization details and tokens stay out of browser output. */ }
  } else if (query.has("error")) {
    result = "consent";
  }
  return new Response(null, {
    status: 303, headers: {
      Location: config.origin + "/?outlook=" + result, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
      "Set-Cookie": oauthCookie + "=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
    },
  });
}
