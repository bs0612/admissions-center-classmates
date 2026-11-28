import { getChatGPTUser } from "../../../chatgpt-auth";
import { beginAuthorization, oauthCookie, outlookConfig } from "../../../outlook-cloud-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return new Response("需要先登录 ChatGPT。", { status: 401 });
  const config = outlookConfig();
  if (!config) return new Response("站点还没有开通微软授权。", { status: 503 });
  if (request.headers.get("origin") !== config.origin) return new Response("请求来源无效。", { status: 403 });
  const { url, cookie } = await beginAuthorization(config, user.userId);
  return new Response(null, {
    status: 303, headers: {
      Location: url, "Cache-Control": "no-store",
      "Set-Cookie": oauthCookie + "=" + cookie + "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600",
    },
  });
}
