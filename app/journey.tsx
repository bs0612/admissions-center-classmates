"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Flag, Heart, PartyPopper } from "lucide-react";
import { advancesStage, type SavedApplication } from "./model";
import { Confetti, confettiSettings, type ConfettiScope as Scope } from "./confetti";

export { Confetti } from "./confetti";

const submitted = ["已提交", "选拔中", "有条件录取", "录取", "已接受"];
const milestones = ["选拔中", "有条件录取", "录取", "已接受"];
type Cue = { scope: Scope; caption: string };
const motionForStage = {
  "已提交": "card", "选拔中": "section", "有条件录取": "viewport", "录取": "viewport", "已接受": "viewport",
} as const;
const motionKey = "admissions-2027:quiet-motion";

export function changeMotion(previous: SavedApplication[], next: SavedApplication[]) {
  const old = new Map(previous.map((row) => [row.id, row]));
  let cue: Cue | undefined;
  for (const row of next) {
    const before = old.get(row.id);
    if (!before || row.revision <= before.revision) continue;
    const stage = row.status as keyof typeof motionForStage;
    const scope = advancesStage(before.status, row.status) ? motionForStage[stage] : undefined;
    if (scope && (!cue || confettiSettings[scope].count > confettiSettings[cue.scope].count)) {
      cue = { scope, caption: `${row.short} · ${row.program} · ${row.status}` };
    }
    else if (before.tasks.some((task) => !task.done &&
      row.tasks.some((item) => item.title === task.title && item.date === task.date && item.done)) && !cue) {
      cue = { scope: "card", caption: `${row.short} 完成了一项待办。` };
    }
  }
  return cue;
}

export function useCelebration(rows: SavedApplication[], recordsReady: boolean) {
  const [animation, setAnimation] = useState<(Cue & { key: number }) | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [systemQuiet, setSystemQuiet] = useState(false);
  const previousRows = useRef<SavedApplication[] | null>(null);
  const motionPaused = quiet || systemQuiet;
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSystemQuiet(preference.matches);
    sync();
    try { setQuiet(localStorage.getItem(motionKey) === "yes"); } catch { /* Session-only when storage is unavailable. */ }
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!animation) return;
    const timer = window.setTimeout(() => setAnimation(null), confettiSettings[animation.scope].duration);
    return () => window.clearTimeout(timer);
  }, [animation]);
  useEffect(() => {
    if (!recordsReady) return;
    const previous = previousRows.current;
    previousRows.current = rows;
    if (!previous || motionPaused) return;
    const cue = changeMotion(previous, rows);
    if (!cue) return;
    const frame = window.requestAnimationFrame(() => setAnimation({ ...cue, key: performance.now() }));
    return () => window.cancelAnimationFrame(frame);
  }, [recordsReady, rows, motionPaused]);

  function toggleMotion() {
    setAnimation(null);
    setQuiet(!quiet);
    try { localStorage.setItem(motionKey, quiet ? "no" : "yes"); } catch { /* Session-only when storage is unavailable. */ }
  }
  function play(scope: Scope) {
    if (!motionPaused) setAnimation({ scope, key: performance.now(), caption: "给已经完成的那一步一点掌声。" });
  }
  return { animation: motionPaused ? null : animation, quiet, systemQuiet, motionPaused, toggleMotion, play };
}

export function Journey({ rows, today, celebration, onOpen }: {
  rows: SavedApplication[]; today: string; celebration: ReturnType<typeof useCelebration>; onOpen: (record: SavedApplication) => void;
}) {
  const { animation, quiet, systemQuiet, motionPaused, toggleMotion, play } = celebration;
  const inSubmitted = rows.filter((row) => submitted.includes(row.status)).length;
  const visibleMilestones = rows.filter((row) => milestones.includes(row.status));
  const due = rows.flatMap((row) => row.tasks.filter((task) => !task.done && task.followUp !== "waiting" && task.date === today).map((task) => ({ row, title: task.title })));
  const next = rows.flatMap((row) => row.tasks.filter((task) => !task.done && task.followUp !== "waiting" && task.date > today).map((task) => ({ row, task })))
    .sort((a, b) => a.task.date.localeCompare(b.task.date))[0];

  return <div className="journey-grid">
    {animation?.scope === "section" && <Confetti key={animation.key} scope="section" />}
    <section className="panel journey-card" aria-labelledby="journey-title">
      <h2 id="journey-title"><Flag size={19} aria-hidden="true" /> 申请里程碑</h2>
      <div className="milestone-meter">
        <span>进入已提交或后续阶段</span><strong>{inSubmitted} / {rows.length}</strong>
        <progress aria-label="进入已提交或后续阶段" value={inSubmitted} max={Math.max(rows.length, 1)} />
      </div>
      {visibleMilestones.length > 0 && <ul className="milestone-list">
        {visibleMilestones.map((row) => <li key={row.id}>
          <button type="button" className="text-button" onClick={() => onOpen(row)}><span>{row.short}</span><small>{row.program}</small></button>
          <span className={`pill ${row.status === "选拔中" ? "purple" : "green"}`}>{row.status}</span>
        </li>)}
      </ul>}
    </section>
    <section className="panel journey-card calm-card" aria-labelledby="today-title">
      {animation?.scope === "card" && <Confetti key={animation.key} scope="card" />}
      <h2 id="today-title"><Heart size={19} aria-hidden="true" /> 今天只做下一件</h2>
      {due.length ? <div className="calm-next"><p>今天有 {due.length} 条排定的待办。</p><button className="text-button" type="button" onClick={() => onOpen(due[0].row)}>{due[0].title}</button></div> :
        <div className="calm-next"><p><CheckCircle2 size={18} aria-hidden="true" />今天没有排定的申请待办。</p>
          {next && <button className="text-button" type="button" onClick={() => onOpen(next.row)}>{next.task.date} · {next.task.title}</button>}
        </div>}
      <p className="calm-caption" aria-live="polite">{animation?.caption ?? "等校方回信时，可以把注意力放回今天能完成的一件小事。"}</p>
      <div className="journey-actions">
        <button className="button secondary motion-button" type="button" disabled={motionPaused} onClick={() => play("card")}>
          <PartyPopper size={16} aria-hidden="true" />撒点彩纸
        </button>
        <button className="button secondary motion-button" type="button" disabled={motionPaused} onClick={() => play("viewport")}>
          全屏庆祝
        </button>
      </div>
      <div className="motion-preference">
        <button className="text-button" type="button" aria-pressed={quiet} onClick={toggleMotion}>{quiet ? "重新开启动效" : "关闭动效"}</button>
        {systemQuiet && <span>系统已启用减少动态效果</span>}
      </div>
    </section>
  </div>;
}
