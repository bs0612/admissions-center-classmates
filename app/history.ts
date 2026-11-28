import type { SavedApplication } from "./model";

export function completedTimeline(rows: SavedApplication[], today: string) {
  return rows.flatMap((record) => record.tasks.flatMap((task, index) =>
    task.done && task.completedOn && task.completedOn <= today
      ? [{ id: 'task-' + record.id + '-' + index, date: task.completedOn, title: task.title, category: "已完成",
          note: "", source: "申请中心 · 本人记录", projectIds: [record.id] }]
      : [])).sort((a, b) => b.date.localeCompare(a.date));
}
