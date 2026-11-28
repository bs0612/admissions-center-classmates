import { z } from "zod/v4";

export const statuses = ["待核实", "准备中", "待成绩", "已提交", "待校方确认", "选拔中", "有条件录取", "录取", "已接受", "未录取", "已撤回"] as const;
export const regions = ["荷兰", "法国", "中国香港", "英国", "比利时", "日本", "中国内地", "中国澳门", "新加坡", "韩国", "德国", "瑞士", "意大利", "美国", "加拿大", "澳大利亚", "新西兰", "其他", "待补充"] as const;
export const directions = ["航空航天", "AI / 数据科学", "电子 / 电气工程", "创新设计与技术", "机械 / 自动化", "通用工程", "工程技术", "计算机科学", "数学 / 自然科学", "商业 / 经济", "人文 / 社会科学", "艺术 / 设计", "生命科学 / 医学", "其他", "待补充"] as const;
export const evidence = ["官方网页", "官方邮件 / 系统", "个人记录", "待核实"] as const;
export const dateKinds = ["申请截止", "考试", "结果", "选拔", "条件 / 回复", "待办"] as const;
export const outlookNoticeTypes = ["收件确认", "补件", "面试", "选拔", "有条件录取", "录取", "未录取", "回复期限", "结果", "其他"] as const;
export const materialStates = ["待准备", "已备齐", "已提交", "待核实"] as const;
const body = z.string().max(4000);
const title = z.string().trim().min(1).max(220);
const date = z.union([z.iso.date(), z.literal("")]);
const followUp = z.enum(["active", "waiting"]).optional();
const url = z.string().max(2048).refine((input) => {
  if (!input) return true;
  try {
    const parsed = new URL(input);
    return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}, "请输入有效的官方网页链接。");

export const applicationSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,80}$/),
  school: title,
  short: title.max(35),
  program: title,
  code: z.string().max(60),
  officialUrl: url.default(""),
  emailDomain: z.string().trim().toLowerCase().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$|^$/, "请输入招生办公室的发件域名，例如 university.edu。").default(""),
  region: z.enum(regions),
  direction: z.enum(directions),
  status: z.enum(statuses),
  progress: body,
  progressSource: z.enum(evidence),
  language: body,
  exams: body,
  writing: body,
  scores: body,
  notes: body,
  materials: z.array(z.object({ title, state: z.enum(materialStates) })).max(50),
  dates: z.array(z.object({ title, date, kind: z.enum(dateKinds), evidence: z.enum(evidence), note: body, url })).max(40),
  facts: z.array(z.object({
    title, evidence: z.enum(evidence), note: body, url, date, followUp,
    mailKey: z.string().max(1000).optional(),
    mailReceivedAt: z.iso.datetime({ offset: true }).optional(),
    mailSender: z.email().max(254).optional(),
  })).max(180),
  tasks: z.array(z.object({ title, done: z.boolean(), date, completedOn: date.optional(), sourceMailKey: z.string().max(1000).optional(), followUp })).max(60),
  questions: z.array(z.object({ title, done: z.boolean(), note: body, followUp })).max(60),
});
export type Application = z.infer<typeof applicationSchema>;
export type SavedApplication = Application & { revision: number };

export function todayInChina() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
}

const forwardStages = ["准备中", "待成绩", "已提交", "待校方确认", "选拔中", "有条件录取", "录取", "已接受"];
export function advancesStage(from: SavedApplication["status"], to: SavedApplication["status"]) {
  const current = forwardStages.indexOf(from);
  return current >= 0 && forwardStages.indexOf(to) > current;
}

export const updateSchema = z.object({
  record: applicationSchema,
  revision: z.number().int().min(0).max(1_000_000),
});

export const emptyApplication: Omit<Application, "id"> = {
  school: "", short: "", program: "", code: "", region: "待补充", direction: "待补充", officialUrl: "", emailDomain: "",
  status: "准备中", progress: "", progressSource: "个人记录", language: "",
  exams: "", writing: "", scores: "", notes: "", materials: [], dates: [], facts: [], tasks: [], questions: [],
};
