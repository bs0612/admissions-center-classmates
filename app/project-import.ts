import { applicationSchema, directions, emptyApplication, regions, statuses, type Application } from "./model";

export const importLimit = 24;
export const importTextLimit = 30_000;
export const onboardingPrompt = [
  "请把我提供的 2027 本科申请整理成可直接粘贴到申请中心的纯文本。每所学校的每个申请专业单独一段，用空行分开，并以「学校：」开头。",
  "按以下字段逐行写，省略未提供的字段：学校、专业、简称、地区、方向、代码、状态、已完成、截止日期、下一步、待核实、官方链接、校方发件域名、语言要求、考试要求、材料、文书、送分、备注。",
  "状态仅选实际发生的阶段：准备中、待成绩、已提交、待校方确认、选拔中、有条件录取、录取、已接受、未录取、已撤回。缺失则留空。已完成和下一步可以各写多行，每行一件事，日期用 YYYY-MM-DD，确知时区请保留。不要推断截止日期或状态，不要编造官网和邮箱。省略申请编号、证件信息、密码和验证码。只输出正文。",
  "我的申请信息：",
].join("\n");

const keys: Record<string, string> = {
  学校: "school", 院校: "school", 大学: "school", 专业: "program", 专业全名: "program", 项目: "program", 申请项目: "program",
  简称: "short", 学校简称: "short", 地区: "region", 国家: "region", 方向: "direction", 专业方向: "direction",
  代码: "code", 项目代码: "code", 状态: "status", 申请状态: "status", 当前状态: "status",
  已完成: "done", 已完成事项: "done", "已完成事项及日期": "done", 截止日期: "deadline", 申请截止: "deadline",
  下一步: "task", 待办: "task", "下一步及截止日期": "task",
  待核实: "question", 问题: "question", 待核实的问题: "question",
  官方链接: "url", 官方来源链接: "url", 官网: "url", 校方发件域名: "emailDomain",
  语言要求: "language", 考试要求: "exams", 材料: "materials", 材料清单: "materials", 文书: "writing",
  送分: "scores", 成绩发送方式: "scores", 备注: "notes", 进度: "progress",
};

export function projectIdentity(record: Pick<Application, "school" | "program" | "code">) {
  return [record.school, record.program, record.code].map((part) =>
    part.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()).join("\n");
}

export async function projectId(record: Parameters<typeof projectIdentity>[0]) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(projectIdentity(record)));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function parseImport(input: string) {
  const blocks: Record<string, string[]>[] = [];
  let current: Record<string, string[]> | undefined;
  let last = "";
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:#{1,6}\s+|[-•]\s+|\d+[.)、]\s*)/, "").replace(/\*\*/g, "");
    const field = /^([^：:]{1,24})[：:]\s*(.*)$/.exec(line);
    const key = field ? keys[field[1].trim()] : undefined;
    if (key === "school") {
      current = {};
      blocks.push(current);
    }
    if (!current || !line || line === "---" || line.startsWith(String.fromCharCode(96).repeat(3))) continue;
    if (key && field) {
      last = key;
      (current[key] ??= []).push(field[2].trim());
    } else if (last === "done" || last === "task" || last === "question" || last === "materials") {
      current[last].push(line);
    } else {
      (current.notes ??= []).push(line);
    }
  }

  const records: Application[] = [];
  const errors: string[] = [];
  if (blocks.length > importLimit) return { records, errors: ["每次最多导入 24 个项目，可以分批粘贴。"] };
  const unique = new Set<string>();

  for (const [index, block] of blocks.entries()) {
    const value = (key: string) => (block[key] ?? []).filter(Boolean).join("\n");
    const school = value("school");
    const program = value("program");
    if (!school || !program) {
      errors.push("第 " + (index + 1) + " 项需要学校和专业。");
      continue;
    }
    const status = statuses.find((item) => item === value("status"));
    const region = regions.find((item) => item === value("region")) ?? (value("region") === "香港" ? "中国香港" : "待补充");
    const direction = directions.find((item) => item === value("direction")) ?? "待补充";
    const notes = ([["地区", region, "region"], ["方向", direction, "direction"], ["状态", status, "status"]] as const)
      .flatMap(([label, saved, key]) => (!saved || saved === "待补充") && value(key) ? [label + "（原文）：" + value(key)] : []);
    const suppliedEmail = value("emailDomain").toLowerCase().replace(/^@/, "");
    const officialUrl = value("url").match(/https?:\/\/[^\s>)，。；、）]+/)?.[0] ?? "";
    if (value("url") && !officialUrl) notes.push("官方链接（待核实）：" + value("url"));

    const record: Application = {
      ...emptyApplication, id: "preview-" + (index + 1),
      school, program, short: value("short") || school.slice(0, 35), code: value("code"),
      region, direction, status: status ?? "待核实",
      progress: value("progress") || value("status"), progressSource: status ? "个人记录" : "待核实",
      officialUrl, emailDomain: suppliedEmail,
      language: value("language"), exams: value("exams"), writing: value("writing"), scores: value("scores"),
      notes: [...notes, value("notes")].filter(Boolean).join("\n"),
      materials: lines(block, "materials").map((title) => ({ title, state: "待核实" })),
      dates: [],
      tasks: [],
      questions: lines(block, "question").map((title) => ({ title, done: false, note: "" })),
    };

    for (const [key, done] of [["done", true], ["task", false]] as const) {
      for (const line of lines(block, key)) {
        const date = exactDate(line);
        const title = date ? line.replace(date, "").replace(/^[\s·，,；;：:—()-]+|[\s·，,；;：:—()-]+$/g, "") : line;
        if (!title) {
          record.questions.push({ title: "补充事项内容：" + line, done: false, note: "" });
          continue;
        }
        record.tasks.push({ title, done, date: done ? "" : date, ...(done ? { completedOn: date } : {}) });
      }
    }
    for (const line of lines(block, "deadline")) {
      const date = exactDate(line);
      if (date) record.dates.push({ title: "申请截止", date, kind: "申请截止", note: line, evidence: "待核实", url: officialUrl });
      else record.questions.push({ title: "核对申请截止日期", done: false, note: line });
    }
    if (value("status") && !status) record.questions.push({ title: "核对申请状态", done: false, note: value("status") });

    const parsed = applicationSchema.safeParse(record);
    if (!parsed.success) {
      errors.push(school + " · " + program + "：" + parsed.error.issues[0].message);
      continue;
    }
    const identity = projectIdentity(parsed.data);
    if (unique.has(identity)) {
      errors.push("重复项目：" + school + " · " + program + "。请合并，或填写不同项目代码。");
      continue;
    }
    unique.add(identity);
    records.push(parsed.data);
  }
  if (!blocks.length) errors.push("请用「学校：」和「专业：」分别开头，每个专业单独一段。");
  return { records, errors };
}

function lines(block: Record<string, string[]>, key: string) {
  return (block[key] ?? []).flatMap((value) => value.split(/[；;]/)).map((line) => line.trim()).filter(Boolean);
}

function exactDate(line: string) {
  const dates = [...new Set(line.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [])];
  if (dates.length !== 1) return "";
  const date = dates[0];
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date) ? date : "";
}
