import { applicationSchema, type SavedApplication } from "./model";

type ProjectStatus = SavedApplication["status"];
type DateKind = SavedApplication["dates"][number]["kind"];
type IntakeEvidence = "个人记录" | "待核实";

export type IntakeDraft = {
  summary: string;
  evidence: IntakeEvidence;
  status: ProjectStatus | "";
  event: { title: string; date: string; kind: DateKind } | null;
  task: { title: string; date: string } | null;
  question: string;
};

const schoolAliases: Record<string, string[]> = {
  "TU Delft": ["Delft", "代尔夫特", "代尔夫特理工"],
  PSL: ["巴黎文理", "IBSAI"],
  "KU Leuven": ["鲁汶", "Group T"],
  UTokyo: ["东大", "U Tokyo", "University of Tokyo"],
  Bristol: ["布大", "布里斯托"],
  Sheffield: ["谢大", "谢菲尔德"],
  Manchester: ["曼大", "曼彻斯特", "UoM"],
  Imperial: ["IC", "帝国理工", "帝国理工大学"],
  HKU: ["港大"], HKUST: ["港科大"], CUHK: ["港中文"], PolyU: ["港理工"],
  CityUHK: ["CityU", "港城大", "港城市大学"],
};

const projectAliases: Record<string, string[]> = {
  "delft-ae": ["航空航天", "Aerospace Engineering"],
  "psl-ibsai": ["IBSAI"],
  "ku-engtech": ["工程技术", "Engineering Technology"],
  "tokyo-design": ["College of Design", "Route B"],
  "bristol-de": ["Design Engineering", "设计工程", "DE"],
  "imperial-de": ["Design Engineering", "设计工程", "DE"],
  "imperial-eee": ["EEE", "电气与电子工程", "电气电子工程"],
  "manchester-me": ["Mechanical Engineering", "机械工程", "机械"],
  "hku-delta": ["Delta+", "Computing and Data Science", "计算与数据科学"],
  "hku-design": ["Design+", "设计+"],
  "hku-eee": ["EEE", "电子工程", "电子电气工程"],
  "hkust-idt": ["创新设计与技术", "创新、设计与科技"],
  "hkust-ece": ["电子与计算机工程", "电子工程"],
  "cuhk-ee": ["电子工程"], "cuhk-me": ["机械与自动化", "机械工程"], "cuhk-ro": ["机器人"],
  "polyu-ee": ["电机工程", "电气工程"], "polyu-psm": ["产品创新", "智能制造"],
  "cityu-ee": ["电机工程", "电气工程", "电子工程"], "cityu-ie": ["创新及企业工程", "创新与企业工程"],
};

function mentions(text: string, phrase: string) {
  const token = phrase.normalize("NFKC").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return token && new RegExp(`(?<![a-z0-9])${token}(?![a-z0-9])`, "iu").test(text);
}

export function intakeMatches(input: string, rows: SavedApplication[]) {
  const text = input.normalize("NFKC");
  const schools = rows.filter((row) => [row.school, row.short, ...(schoolAliases[row.short] ?? [])].some((term) => mentions(text, term)));
  const programmes = rows.filter((row) =>
    [row.code, row.program, ...(projectAliases[row.id] ?? [])].some((term) => mentions(text, term)));
  const matchedWithinSchool = programmes.filter((row) => schools.includes(row));
  if (!schools.length) return { matches: programmes, multipleSchools: false };
  const multipleSchools = new Set(schools.map((row) => row.school)).size > 1;
  const matches = multipleSchools ? schools : matchedWithinSchool.length ? matchedWithinSchool : programmes.length ? [] : schools;
  return { matches, multipleSchools };
}

const uncertain = /待核实|待确认|不确定|不清楚|尚不清楚|是否|会不会|可能|似乎|据说|听说|如果|假如|未确认|还没确认|未收到|还没收到|尚未收到|\b(?:maybe|might|not yet|have not|haven't|unconfirmed|tentative|if)\b/i;
const statusSignals: [ProjectStatus, RegExp][] = [
  ["有条件录取", /收到.{0,12}有条件录取|获.{0,5}有条件录取|已被有条件录取|\b(?:received|offered|made you)\b.{0,28}\bconditional offer\b/i],
  ["录取", /收到.{0,12}(?:无条件录取|录取通知)|获(?:得)?无条件录取|已被录取|\b(?:received|offered|made you)\b.{0,28}\bunconditional offer\b/i],
  ["已接受", /已接受.{0,12}(?:录取|offer)|已确认入读|\b(?:accepted|firmly accepted)\b.{0,15}\boffer\b/i],
  ["选拔中", /进入(?:下一轮)?选拔|通过初筛|收到.{0,12}面试邀请|\binvited to (?:an? )?(?:interview|selection)\b/i],
  ["待校方确认", /等待(?:校方|学校)(?:确认|审核)|待校方确认|\b(?:pending|awaiting) (?:university )?(?:review|confirmation)\b/i],
  ["已提交", /申请.{0,10}(?:已提交|已递交|提交了|递交了|提交成功)|(?:已提交|已递交|成功提交).{0,10}申请|\bapplication\b.{0,28}\b(?:has been submitted|submitted successfully|was submitted)\b/i],
];

const deadline = /截至|截止|最晚|之前|前提交|补件期限|\d\s*(?:日|号)?\s*前|\b(?:deadline|due(?: by| on)?|no later than|by)\b/i;
const requirement = /补交|补件|待办|需要提交|需提交|前提交|请.{0,30}提交|记得|上传|发送成绩|预约|\b(?:upload|provide|please submit|send your|book your)\b/i;
const questionPhrase = /是否|能否|可否|怎么|什么时候|什么时间|如何|请问|想确认|需要核实|\b(?:whether|could you|how (?:do|can)|when (?:do|is)|can i)\b/i;
const datePattern = /\b(?:20\d{2})\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?(?!\d)/g;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function textDate(line: string) {
  const dates = new Set<string>();
  const add = (year: string, month: string, day: string) => {
    const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(parsed.valueOf()) && parsed.toISOString().startsWith(value)) dates.add(value);
  };
  for (const match of line.matchAll(datePattern)) {
    const [year, month, day] = match[0].match(/\d+/g) ?? [];
    if (year && month && day) add(year, month, day);
  }
  for (const [, day, month, year] of line.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?[,]? (20\d{2})\b/gi)) {
    const index = months.findIndex((name) => month.slice(0, 3).toLowerCase() === name.toLowerCase());
    if (index >= 0) add(year, String(index + 1), day);
  }
  return dates.size === 1 ? [...dates][0] : "";
}

function eventKind(line: string): DateKind | null {
  if (deadline.test(line) && requirement.test(line)) return "待办";
  if (/考试|测试|\b(?:test date|exam date|assessment)\b/i.test(line)) return "考试";
  if (/面试|选拔|\b(?:interview|selection)\b/i.test(line)) return "选拔";
  if (/出结果|发榜|公布结果|\b(?:decision date|results released)\b/i.test(line)) return "结果";
  if (deadline.test(line)) {
    if (/申请截止|递交申请|网申|\bapplication deadline\b/i.test(line)) return "申请截止";
    return "条件 / 回复";
  }
  return null;
}

export function prepareIntake(input: string): IntakeDraft {
  const text = input.trim();
  const lines = text.normalize("NFKC").split(/[\n。；！!?？;]+/).map((line) => line.trim()).filter(Boolean);
  const question = lines.find((line) => questionPhrase.test(line)) ?? (/[?？]/.test(text) && lines.length === 1 ? lines[0] : "");
  const evidence = (uncertain.test(text) || question) ? "待核实" : "个人记录";
  const statusLine = lines.filter((line) => !uncertain.test(line) && !questionPhrase.test(line) &&
    !/尚未|没有|并未|未能|还未|以后|尚不|\b(?:did not|has not|was not|not received|not been)\b/i.test(line));
  const stages = statusSignals.filter(([, pattern]) => statusLine.some((line) => pattern.test(line)));
  const entry = lines.map((line) => ({ line, date: textDate(line), kind: eventKind(line) }))
    .filter((item) => item.date && item.kind && !questionPhrase.test(item.line));
  const taskLine = lines.find((line) => requirement.test(line) &&
    !/已(?:经)?(?:上传|发送|完成|补交|预约)|上传完成|不用|无需|无需补件|\b(?:already|completed|not required|no need)\b/i.test(line) &&
    !questionPhrase.test(line) && !uncertain.test(line) && (deadline.test(line) || /需要|补交|补件|待办|记得|\bplease\b/i.test(line)));
  const separateEvents = entry.filter((item) => item.kind !== "待办" || item.line !== taskLine);
  const timeline = separateEvents.length === 1 ? separateEvents[0] : entry.length === 1 ? entry[0] : null;
  const important = lines.filter((line) => line === question || line === taskLine || entry.some((item) => item.line === line) ||
    stages.some(([, pattern]) => pattern.test(line)));
  const summary = text.length <= 400 ? text : (important.length ? important : lines.slice(0, 3)).join("。").slice(0, 1200) || text.slice(0, 1200);
  return {
    summary, evidence, status: evidence === "个人记录" && stages.length === 1 ? stages[0][0] : "",
    event: timeline?.kind
      ? { title: timeline.line.slice(0, 220), date: timeline.date, kind: timeline.kind }
      : null,
    task: taskLine ? { title: taskLine.slice(0, 220), date: textDate(taskLine) } : null,
    question: question.slice(0, 220),
  };
}

export function applyIntake(record: SavedApplication, draft: IntakeDraft, today: string, original: string): SavedApplication {
  const summary = draft.summary.trim();
  if (!summary) throw new Error("请填写动态摘要。");
  const { event, task, status, evidence } = draft;
  if (event && (!event.title.trim() || !event.date)) throw new Error("请填写时间线标题和完整日期。");
  if (task && !task.title.trim()) throw new Error("请填写待办内容。");
  const updateStatus = evidence === "个人记录" && status && status !== record.status;
  const title = summary.split(/\r?\n|。/)[0].trim().slice(0, 84) || "新增申请动态";
  const sourceText = original.trim();
  const note = sourceText === summary ? summary : `${summary}\n\n录入原文\n${sourceText}`;
  const fact = { title, note, evidence, date: today, url: "" };
  const question = draft.question.trim();
  const facts = record.facts.some((item) => item.note === fact.note && item.evidence === fact.evidence) ? record.facts : [...record.facts, fact];
  const dates = event && !record.dates.some((item) => item.title === event.title.trim() && item.date === event.date)
    ? [...record.dates, { ...event, title: event.title.trim(), evidence, note: "", url: "" }] : record.dates;
  const tasks = task && !record.tasks.some((item) => item.title === task.title.trim() && item.date === task.date)
    ? [...record.tasks, { ...task, title: task.title.trim(), done: false }] : record.tasks;
  const questions = question && !record.questions.some((item) => item.title === question)
    ? [...record.questions, { title: question, done: false, note: summary }] : record.questions;
  const next = applicationSchema.safeParse({
    ...record, facts, dates, tasks, questions,
    ...(updateStatus ? { status, progress: summary, progressSource: evidence } : {}),
  });
  if (!next.success) throw new Error("有字段格式不正确，或项目记录已到容量上限。请检查日期和内容。");
  return { ...next.data, revision: record.revision };
}
