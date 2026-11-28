import { z } from "zod/v4";
import { getChatGPTUser } from "../../chatgpt-auth";
import { applicationSchema, updateSchema } from "../../model";
import { importSaved, listSaved, writeSaved } from "../../application-store";
import { importLimit, projectId } from "../../project-import";

export const dynamic = "force-dynamic";
const importSchema = z.object({ records: z.array(applicationSchema).min(1).max(importLimit) });

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return json({ message: "请登录后查看和同步记录。" }, 401);
  return json(await listSaved(user.userId));
}

async function requestData(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return { error: json({ message: "保存请求格式不受支持。" }, 415) };
  }
  const body = await request.text();
  if (body.length > 170_000) return { error: json({ message: "记录过长，请缩短后再保存。" }, 413) };
  try {
    return { value: JSON.parse(body) as unknown };
  } catch {
    return { error: json({ message: "保存请求不是有效的 JSON。" }, 400) };
  }
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return json({ message: "请登录后导入。" }, 401);
  const data = await requestData(request);
  if (data.error) return data.error;
  const payload = importSchema.safeParse(data.value);
  if (!payload.success) return json({ message: "请检查要导入的项目、链接及日期。" }, 400);
  const records = await Promise.all(payload.data.records.map(async (record) => ({ ...record, id: await projectId(record) })));
  return json(await importSaved(user.userId, records), 201);
}

export async function PUT(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return json({ message: "请登录后保存。" }, 401);
  const data = await requestData(request);
  if (data.error) return data.error;
  const payload = updateSchema.safeParse(data.value);
  if (!payload.success) {
    const issue = payload.error.issues[0];
    return json({ message: "请检查字段 " + issue.path.slice(1).join(" / ") + "。 " + issue.message }, 400);
  }
  const { record, revision } = payload.data;
  const saved = await writeSaved(user.userId, record, revision);
  if (!saved) return json({ message: "记录已变更或不存在。请保留当前修改，然后刷新此项目。" }, 409);
  return json(saved);
}
