import { getChatGPTUser } from "../../chatgpt-auth";
import { noticeArgs, recordNotice } from "../../outlook-notice";

export const dynamic = "force-dynamic";

function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return reply({ message: "请登录后登记来信。" }, 401);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return reply({ message: "请求格式不受支持。" }, 415);
  }
  const input = await request.text();
  if (input.length > 16_000) return reply({ message: "请缩短来信摘要。" }, 413);
  try {
    const value = JSON.parse(input);
    const parsed = noticeArgs.omit({ mailKey: true }).safeParse(value);
    if (!parsed.success) return reply({ message: "请核对项目、发件邮箱、收到时间和 Outlook 链接。" }, 400);
    const data = parsed.data;
    const minute = Math.floor(Date.parse(data.receivedAt) / 60_000);
    const identity = `${data.sender.toLowerCase()}|${minute}|${data.title.normalize("NFKC").toLowerCase()}`;
    const saved = await recordNotice(user.userId, { ...data, mailKey: identity });
    if (saved.some((row) => row.result === "同时修改，稍后重试")) {
      return reply({ message: "记录有同时修改，可以用同一来信安全重试。" }, 409);
    }
    return reply(saved);
  } catch (failure) {
    return reply({ message: failure instanceof Error && failure.message.includes("发件方待核实")
      ? failure.message : "暂时无法登记。请核对内容或稍后重试。" }, 422);
  }
}
