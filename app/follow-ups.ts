import type { SavedApplication } from "./model";
const reviewLists = ["tasks", "questions", "facts"] as const;
type ReviewList = typeof reviewLists[number];
export type FollowUpGroup = {
  key: string; list: ReviewList; title: string; note: string; url: string; date: string;
  school: string; waiting: boolean; members: { record: SavedApplication; index: number }[];
};

export function groupFollowUps(rows: SavedApplication[], today: string) {
  const horizon = new Date(`${today}T00:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + 14);
  const upcoming = horizon.toISOString().slice(0, 10);
  const groups = new Map<string, FollowUpGroup>();
  for (const record of rows) {
    for (const list of reviewLists) {
      for (const [index, item] of record[list].entries()) {
        if ("done" in item ? item.done : item.evidence !== "待核实") continue;
        const note = "note" in item ? item.note : "";
        const url = "url" in item ? item.url : "";
        const date = "date" in item ? item.date : "";
        const waiting = item.followUp ? item.followUp === "waiting" :
          list === "tasks" && (date > upcoming || /^(等待|关注)/.test(item.title));
        const key = JSON.stringify([record.school, list, item.title, note, url, date, waiting]);
        const existing = groups.get(key);
        const member = { record, index };
        if (existing) existing.members.push(member);
        else groups.set(key, { key, list, title: item.title, note, url, date, school: record.school, waiting, members: [member] });
      }
    }
  }
  const ordered = [...groups.values()].sort((a, b) =>
    (a.list === "tasks" && a.date ? a.date : "9999").localeCompare(b.list === "tasks" && b.date ? b.date : "9999"));
  return { active: ordered.filter((item) => !item.waiting), waiting: ordered.filter((item) => item.waiting) };
}

export type FollowUpEdit = {
  state?: "active" | "waiting"; title?: string; note?: string; url?: string;
  evidence?: SavedApplication["progressSource"]; done?: boolean; keepWaiting?: boolean;
};

export function applyFollowUp(record: SavedApplication, list: ReviewList, index: number, edit: FollowUpEdit, today: string): SavedApplication {
  if (edit.state) {
    const followUp = edit.state;
    switch (list) {
      case "tasks": return { ...record, tasks: record.tasks.map((item, i) => i === index ? { ...item, followUp } : item) };
      case "questions": return { ...record, questions: record.questions.map((item, i) => i === index ? { ...item, followUp } : item) };
      case "facts": return { ...record, facts: record.facts.map((item, i) => i === index ? { ...item, followUp } : item) };
    }
  }
  switch (list) {
    case "tasks": return { ...record, tasks: record.tasks.map((item, i) => i === index ? { ...item, done: true, completedOn: today } : item) };
    case "questions": return { ...record, questions: record.questions.map((item, i) => i === index ? {
      ...item, title: edit.title ?? item.title, note: edit.note ?? item.note, done: edit.done ?? item.done, followUp: edit.keepWaiting ? "waiting" : "active",
    } : item) };
    case "facts": return { ...record, facts: record.facts.map((item, i) => i === index ? {
      ...item, title: edit.title ?? item.title, note: edit.note ?? item.note, url: edit.url ?? item.url,
      evidence: edit.evidence ?? item.evidence, date: today, followUp: edit.keepWaiting ? "waiting" : "active",
    } : item) };
  }
}
