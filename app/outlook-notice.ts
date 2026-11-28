import { z } from "zod/v4";
import { readSaved, writeSaved } from "./application-store";
import { applicationSchema, dateKinds, outlookNoticeTypes, type Application } from "./model";

export const noticeArgs = z.object({
  projectIds: z.array(z.string()).min(1).max(12),
  mailKey: z.string().trim().min(1).max(1000),
  receivedAt: z.iso.datetime({ offset: true }),
  sender: z.email().max(254),
  outlookUrl: z.union([z.literal(""), z.url({ hostname: /^outlook\.(?:live\.com|office\.com|office365\.com|cloud\.microsoft)$/, protocol: /^https$/ })]).default(""),
  type: z.enum(outlookNoticeTypes),
  title: z.string().trim().min(1).max(180),
  summary: z.string().trim().min(1).max(650),
  deadline: z.object({
    date: z.iso.date(),
    title: z.string().trim().min(1).max(180),
    kind: z.enum(dateKinds),
    timezoneNote: z.string().max(300),
  }).optional(),
  task: z.string().trim().max(200).optional(),
  preview: z.boolean().default(false),
});

const sources: Record<string, string[]> = {
  "TU Delft": ["tudelft.nl", "studielink.nl"], PSL: ["psl.eu", "campusfrance.org", "diplomatie.gouv.fr", "institutfrancais.com", "ambafrance-cn.org"],
  "KU Leuven": ["kuleuven.be", "omptest.org"], UTokyo: ["u-tokyo.ac.jp"],
  HKU: ["hku.hk"], HKUST: ["ust.hk"], CUHK: ["cuhk.edu.hk"], PolyU: ["polyu.edu.hk"], CityUHK: ["cityu.edu.hk"],
  Manchester: ["manchester.ac.uk"], Bristol: ["bristol.ac.uk"], Sheffield: ["sheffield.ac.uk"],
  Imperial: ["imperial.ac.uk", "esat-tmua.ac.uk", "pearson.com", "pearsonvue.com"],
};

export function trustedSender(record: Application, sender: string) {
  const domain = sender.toLowerCase().split("@").at(-1) ?? "";
  const allowed = [record.emailDomain, ...(Object.hasOwn(sources, record.short) ? sources[record.short] : []), ...(record.region === "英国" ? ["ucas.com"] : [])];
  return allowed.filter(Boolean).some((root) => domain === root || domain.endsWith("." + root));
}

function proposeStatus(status: Application["status"], type: z.infer<typeof noticeArgs>["type"]): Application["status"] {
  if (["已接受", "已撤回", "未录取", "录取"].includes(status)) return status;
  if (type === "录取") return "录取";
  if (type === "有条件录取") return "有条件录取";
  if (status === "有条件录取") return status;
  if (type === "未录取") return "未录取";
  if (type === "选拔" || type === "面试") return "选拔中";
  if (type === "收件确认" && ["待核实", "待校方确认", "准备中"].includes(status)) return "已提交";
  return status;
}

export async function recordNotice(owner: string, input: z.infer<typeof noticeArgs>) {
  const ids = [...new Set(input.projectIds)];
  const records = await Promise.all(ids.map((id) => readSaved(owner, id)));
  if (records.some((record) => !record || !trustedSender(record, input.sender))) {
    throw new Error("申请项目或发件方待核实。请核对原邮件及项目详情里的校方发件域名。");
  }
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date(input.receivedAt));
  return Promise.all(ids.map(async (id) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await readSaved(owner, id);
      if (!existing || !trustedSender(existing, input.sender)) throw new Error("申请项目或发件方待核实。请核对原邮件及校方域名。");
      const { revision, ...record } = structuredClone(existing);
      if (record.facts.some((fact) => fact.mailKey === input.mailKey || (fact.mailKey &&
        fact.mailSender?.toLowerCase() === input.sender.toLowerCase() &&
        Math.floor(Date.parse(fact.mailReceivedAt ?? "") / 60_000) === Math.floor(Date.parse(input.receivedAt) / 60_000) &&
        fact.title.trim().normalize("NFKC").toLowerCase() === input.title.trim().normalize("NFKC").toLowerCase()))) {
        return { id, result: "已记录", status: record.status };
      }
      const isLatest = record.facts.every((fact) => !fact.mailReceivedAt || Date.parse(fact.mailReceivedAt) <= Date.parse(input.receivedAt));
      const newerPersonalUpdate = record.facts.some((fact) => fact.evidence === "个人记录" && fact.date > date);
      if (isLatest && !newerPersonalUpdate && input.type !== "其他") {
        record.status = proposeStatus(record.status, input.type);
        record.progress = input.summary;
        record.progressSource = "官方邮件 / 系统";
      }
      record.facts.push({
        title: input.title, note: input.summary, evidence: "官方邮件 / 系统",
        url: input.outlookUrl, date, mailKey: input.mailKey, mailReceivedAt: input.receivedAt, mailSender: input.sender,
      });
      const deadline = input.deadline;
      if (deadline && !record.dates.some((item) => item.date === deadline.date && item.title === deadline.title)) {
        record.dates.push({ date: deadline.date, title: deadline.title, kind: deadline.kind,
          note: deadline.timezoneNote, evidence: "官方邮件 / 系统", url: input.outlookUrl });
      }
      if (input.task && !record.tasks.some((item) => item.title === input.task)) {
        record.tasks.push({ title: input.task, done: false, date: deadline?.date ?? "", sourceMailKey: input.mailKey });
      }
      const safe = applicationSchema.parse(record);
      if (input.preview) return { id, result: "预览", status: safe.status, source: "官方邮件 / 系统" };
      const saved = await writeSaved(owner, safe, revision);
      if (saved) return { id, result: "已保存", status: saved.status, revision: saved.revision };
    }
    return { id, result: "同时修改，稍后重试" };
  }));
}

