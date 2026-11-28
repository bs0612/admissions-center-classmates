import { getChatGPTUser } from "../../chatgpt-auth";
import { outlookConfig } from "../../outlook-cloud-auth";
import { disconnectOutlook, dismissCandidate, outlookStatus, syncMailbox } from "../../outlook-cloud-store";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const sameSite = (request: Request) => request.headers.get("sec-fetch-site") !== "cross-site";

export async function GET() {
  const user = await getChatGPTUser();
  return user ? reply(await outlookStatus(user.userId)) : reply({ message: "请先登录。" }, 401);
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return reply({ message: "请先登录。" }, 401);
  if (!sameSite(request)) return reply({ message: "请求来源无效。" }, 403);
  const config = outlookConfig();
  if (!config) return reply({ message: "此站尚未开通微软只读授权。" }, 503);
  const state = await syncMailbox(config, user.userId);
  return state === "busy" ? reply({ message: "正在检查邮箱，稍后再试。" }, 409) : reply(await outlookStatus(user.userId));
}

export async function DELETE(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return reply({ message: "请先登录。" }, 401);
  if (!sameSite(request)) return reply({ message: "请求来源无效。" }, 403);
  await disconnectOutlook(user.userId);
  return reply(await outlookStatus(user.userId));
}

export async function PATCH(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return reply({ message: "请先登录。" }, 401);
  if (!sameSite(request)) return reply({ message: "请求来源无效。" }, 403);
  const body = await request.text();
  if (body.length > 120) return reply({ message: "候选来信编号无效。" }, 400);
  try {
    const { id } = JSON.parse(body);
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(id)) return reply({ message: "候选来信编号无效。" }, 400);
    await dismissCandidate(user.userId, id);
    return reply(await outlookStatus(user.userId));
  } catch {
    return reply({ message: "暂时无法更新此来信。" }, 400);
  }
}
