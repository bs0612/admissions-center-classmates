"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  BookOpen, CalendarDays, CheckCircle2, ChevronDown, CircleHelp, ClipboardList,
  LayoutDashboard, Mail, ShieldCheck, X,
} from "lucide-react";
import { OutlookSetup, ProjectImport } from "./project-import-card";
import { directions, regions, statuses, todayInChina, type SavedApplication } from "./model";
import { ApplicationDialog, openConflictWarning } from "./detail";
import { EmailComposer } from "./email-composer";
import { Confetti, Journey, useCelebration } from "./journey";
import { QuickUpdate } from "./quick-update";
import { OutlookRecorder } from "./outlook-recorder";
import { OutlookCloudPanel } from "./outlook-cloud-panel";
import type { OutlookCandidate } from "./outlook-cloud-types";
import { FollowUpBoard } from "./follow-up-board";
import { groupFollowUps } from "./follow-ups";
import { completedTimeline } from "./history";

const filters = [
  ["school", "学校"], ["region", "地区"], ["direction", "专业方向"], ["status", "申请状态"],
] as const;
const navigation = [
  ["总览", LayoutDashboard], ["申请项目", ClipboardList], ["时间线", CalendarDays], ["待核实与问题", CircleHelp],
] as const;
type View = typeof navigation[number][0];
type TimelineEntry = {
  event: { title: string; date: string; kind: string; note: string; evidence?: string; url?: string };
  projects: SavedApplication[];
  completed?: { id: string; source: string };
};
const activeStages = ["已提交", "待校方确认", "选拔中", "有条件录取", "录取", "已接受"];
const offers = ["有条件录取", "录取", "已接受"];
const mailTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function Calendar({ entries, onOpen, detailed = false, visibleCount = Infinity, empty = "暂无排期。" }: {
  entries: TimelineEntry[]; onOpen: (record: SavedApplication) => void; detailed?: boolean; visibleCount?: number; empty?: string;
}) {
  if (!entries.length) return <p className="empty">{empty}</p>;
  return <ul className="calendar-list">
    {entries.map(({ event, projects, completed }, index) => <li key={completed?.id ?? `${event.date}-${event.title}-${event.kind}-${event.evidence}`}
      className={completed ? "calendar-completed" : undefined} inert={index >= visibleCount}>
      <time dateTime={event.date} className="date-tile"><b>{event.date.slice(8)}</b><span>{Number(event.date.slice(5, 7))} 月</span></time>
      <div><strong className="event-title">{completed && <CheckCircle2 size={16} aria-hidden="true" />}{event.title}{event.evidence === "待核实" && <small className="date-unverified">待核实</small>}</strong>
        {projects.length > 0 && projects.length <= 5 && <div className="event-schools">
          {projects.map((project) => <button type="button" className="text-button" key={project.id} onClick={() => onOpen(project)}>
            {project.short}{projects.filter((item) => item.short === project.short).length > 1 && project.code ? ` · ${project.code}` : ""}
          </button>)}
        </div>}
        {detailed && <><p className="muted event-meta">{[event.date, event.kind, event.evidence].filter(Boolean).join(" · ")}</p>{event.note && <p className="event-note">{event.note}</p>}
          {completed && <p className="muted event-source">来源 · {completed.source}</p>}
          {event.url && <a href={event.url} target="_blank" rel="noreferrer">来源网页</a>}</>}
      </div>
    </li>)}
  </ul>;
}

function OverviewTimeline({ upcoming, completed, onOpen, onViewAll }: {
  upcoming: TimelineEntry[]; completed: TimelineEntry[]; onOpen: (record: SavedApplication) => void; onViewAll: () => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<"upcoming" | "completed">("upcoming");
  const [fit, setFit] = useState({ count: 0, height: 0, totalHeight: 0 });
  const entries = mode === "upcoming" ? upcoming : completed;
  const last = completed[0]?.event;

  useEffect(() => {
    const viewport = frame.current;
    const list = viewport?.querySelector("ul");
    if (!viewport || !list || expanded) return;
    const measure = () => {
      let count = 0;
      let height = 0;
      for (const item of Array.from(list.children) as HTMLElement[]) {
        const bottom = item.offsetTop + item.offsetHeight;
        if (bottom > viewport.clientHeight) break;
        count++;
        height = bottom;
      }
      const totalHeight = list.offsetHeight;
      setFit((previous) => previous.count === count && previous.height === height && previous.totalHeight === totalHeight
        ? previous : { count, height, totalHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(list);
    for (const item of list.children) observer.observe(item);
    return () => observer.disconnect();
  }, [entries, expanded]);

  const folded = Math.max(0, entries.length - fit.count);
  return <section className={`panel recent${expanded ? " expanded" : ""}`} aria-labelledby="next-title">
    <div className="section-heading"><h2 id="next-title"><CalendarDays size={19} aria-hidden="true" /> 申请时间线</h2></div>
    <div className="timeline-views" role="group" aria-label="时间线视图">
      <button type="button" aria-pressed={mode === "upcoming"} onClick={() => { setMode("upcoming"); setExpanded(false); }}>接下来</button>
      <button type="button" aria-pressed={mode === "completed"} onClick={() => { setMode("completed"); setExpanded(false); }}>已完成 <span>{completed.length}</span></button>
    </div>
    {last && mode === "upcoming" && <button className="last-completed" type="button" onClick={() => { setMode("completed"); setExpanded(false); }}>
      <CheckCircle2 size={17} aria-hidden="true" />
      <span><small>最近完成 · <time dateTime={last.date}>{last.date.slice(5)}</time></small><strong>{last.title}</strong></span>
    </button>}
    <div className="calendar-frame" ref={frame} id="overview-calendar"
      style={fit.totalHeight ? { "--calendar-content-height": `${fit.totalHeight}px` } as CSSProperties : undefined}>
      <div className="calendar-crop" style={expanded || !entries.length ? undefined : { height: fit.height }}>
        <Calendar entries={entries} onOpen={onOpen} visibleCount={expanded ? Infinity : fit.count}
          empty={mode === "upcoming" ? "暂无即将到来的排期。" : "暂无有日期的完成记录。"} />
      </div>
    </div>
    <div className="recent-actions">
      {(folded > 0 || expanded) && <button type="button" className="text-button expand-dates" aria-expanded={expanded} aria-controls="overview-calendar" onClick={() => setExpanded(!expanded)}>
        <ChevronDown size={17} aria-hidden="true" />{expanded ? "收起" : `展开 ${folded} 条`}
      </button>}
      <button type="button" className="text-button view-dates" onClick={onViewAll}>查看完整时间线</button>
    </div>
  </section>;
}

export function Status({ status }: { status: string }) {
  const tone = offers.includes(status) ? "green" : status === "选拔中" ? "purple" :
    ["待成绩", "待校方确认"].includes(status) ? "amber" : status === "已提交" ? "blue" : "neutral";
  return <span className={`pill ${tone}`}><i />{status}</span>;
}

export default function Dashboard() {
  const [rows, setRows] = useState<SavedApplication[]>([]);
  const [importing, setImporting] = useState(false);
  const [view, setView] = useState<View>("总览");
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<{ record: SavedApplication; tab?: "行动" | "来源" } | null>(null);
  const [compose, setCompose] = useState<{ audience: "teacher" | "school"; projectId?: string } | null>(null);
  const [connection, setConnection] = useState<"loading" | "online" | "login" | "error">("loading");
  const [notice, setNotice] = useState("");
  const [recordingOutlook, setRecordingOutlook] = useState<true | OutlookCandidate | null>(null);
  const [outlookCompleted, setOutlookCompleted] = useState(0);
  const celebration = useCelebration(rows, connection === "online");
  const sync = useCallback(async () => {
    try {
      const response = await fetch("/api/applications", { cache: "no-store" });
      if (response.status === 401) { setConnection("login"); return; }
      if (!response.ok) throw new Error();
      const saved: SavedApplication[] = await response.json();
      setRows((current) => {
        const newest = new Map(current.map((record) => [record.id, record]));
        for (const record of saved) {
          if ((newest.get(record.id)?.revision ?? 0) <= record.revision) newest.set(record.id, record);
        }
        return [...newest.values()];
      });
      setConnection("online");
    } catch {
      setConnection("error");
    }
  }, []);
  useEffect(() => {
    const refresh = () => { void sync(); };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [sync]);
  const options = {
    school: [...new Set(rows.map((row) => row.school))],
    region: regions.filter((region) => rows.some((row) => row.region === region)),
    direction: directions.filter((direction) => rows.some((row) => row.direction === direction)), status: statuses,
  };
  const listed = rows.filter((row) => filters.every(([key]) => !selections[key] || row[key] === selections[key]));
  const today = todayInChina();
  const timeline = useMemo(() => {
    const grouped = new Map<string, TimelineEntry>();
    for (const project of rows) {
      const scheduledTasks = project.tasks.filter((task) => !task.done && task.date && !project.dates.some((event) => event.date === task.date && event.title === task.title)).map((task) => ({
        title: task.title, date: task.date, kind: "待办", evidence: "个人记录", note: "", url: "",
      }));
      for (const event of [...project.dates, ...scheduledTasks]) {
        if (!event.date) continue;
        const key = [event.date, event.title, event.kind, event.evidence].join("|");
        const existing = grouped.get(key);
        if (existing) existing.projects.push(project);
        else grouped.set(key, { event, projects: [project] });
      }
    }
    return [...grouped.values()].sort((a, b) => a.event.date.localeCompare(b.event.date));
  }, [rows]);
  const past = timeline.filter(({ event }) => event.date < today).reverse();
  const upcoming = timeline.filter(({ event }) => event.date >= today);
  const overviewEvents = useMemo(() => [
    ...timeline.filter(({ event, projects }) => event.date >= today &&
      (event.kind !== "申请截止" || projects.some((project) => !activeStages.includes(project.status)))),
  ], [timeline, today]);
  const completedEvents = useMemo(() => {
    const byId = new Map(rows.map((row) => [row.id, row]));
    return completedTimeline(rows, today).map(({ id, source, category, projectIds, ...event }): TimelineEntry => ({
      event: { ...event, kind: category }, completed: { id, source },
      projects: projectIds.flatMap((id) => byId.get(id) ?? []),
    }));
  }, [rows, today]);
  const undatedTasks = rows.reduce((total, record) => total + record.tasks.filter((task) => task.done && !task.completedOn).length, 0);
  const followUps = useMemo(() => groupFollowUps(rows, today), [rows, today]);
  const latestMail = rows.flatMap((record) => record.facts
    .filter((fact) => fact.mailKey && fact.mailReceivedAt)
    .map((fact) => ({ record, fact, received: new Date(fact.mailReceivedAt!) })))
    .sort((a, b) => b.received.getTime() - a.received.getTime())[0];
  const inReview = rows.filter((row) => activeStages.includes(row.status) && !offers.includes(row.status)).length;
  const offerCount = rows.filter((row) => offers.includes(row.status)).length;
  const show = (target: View) => { setView(target); setImporting(false); window.scrollTo({ top: 0 }); };

  async function persist(record: SavedApplication) {
    const { revision, ...payload } = record;
    const response = await fetch("/api/applications", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ record: payload, revision }),
    });
    if (response.status === 409) {
      void sync();
      throw new Error(openConflictWarning);
    }
    if (!response.ok) {
      const error = await response.json<{ message?: string }>().catch(() => ({ message: undefined }));
      throw new Error(error.message || "保存失败。请稍后重试。");
    }
    const saved: SavedApplication = await response.json();
    setRows((current) => current.some((item) => item.id === saved.id)
      ? current.map((item) => item.id === saved.id && item.revision <= saved.revision ? saved : item) : [...current, saved]);
    setNotice(`已保存 ${saved.short} · ${saved.program}`);
    setConnection("online");
    return saved;
  }

  const first = connection === "online" && rows.length === 0;
  const workspace = !first && connection === "online";
  return <div className="shell">
    <aside className="sidebar" aria-label="申请中心导航">
      <button type="button" className="brand" onClick={() => show("总览")}>
        <span className="brand-mark"><BookOpen size={22} aria-hidden="true" /></span>
        <span><strong>本科申请中心</strong><small>2027 入学</small></span>
      </button>
      <nav>{navigation.map(([name, Icon]) => <button type="button" key={name} onClick={() => show(name)} aria-current={name === view ? "page" : undefined}>
        <Icon size={19} aria-hidden="true" />{name}
      </button>)}</nav>
      <div className="sidebar-foot"><ShieldCheck size={18} aria-hidden="true" /> 私人申请空间</div>
    </aside>
    <main id="main">
      <header className="topline"><span>2027 本科申请 <span className="slash">/</span> {view}</span>
        <span className="connection" aria-live="polite">
          {connection === "online" ? <><i />申请记录已连接</> :
            connection === "loading" ? "正在读取进度…" :
            connection === "login" ? <a href="/signin-with-chatgpt?return_to=%2F" target="_top">登录以同步</a> :
            <button className="text-button" onClick={() => void sync()}>同步失败 · 重试</button>}
        </span>
      </header>
      <div className="content">
        {view !== "总览" && celebration.animation && celebration.animation.scope !== "viewport" &&
          <div className={`view-celebration view-celebration-${celebration.animation.scope}`}><Confetti key={celebration.animation.key} scope={celebration.animation.scope} /></div>}
        <div className="page-title">
          <div><h1>{view === "总览" ? "申请总览" : view}</h1><p>{view === "总览" ? "查看申请进度、录取条件和接下来的节点。" :
            view === "申请项目" ? "按学校、地区、专业方向或状态查找项目。" :
            view === "时间线" ? "查看接下来的日程，回顾已经走过的申请节点。" : "在这里办完手头的事、记录核实结果或更新申请进度。"}</p></div>
          {workspace && (view === "总览" || view === "申请项目") && <div className="contact-actions">
            <button type="button" className="button secondary" aria-expanded={importing} onClick={() => setImporting(!importing)}>{importing ? "收起导入" : "导入项目"}</button>
            <button type="button" className="button secondary" onClick={() => setCompose({ audience: "teacher" })}>给老师写草稿</button>
            <button type="button" className="button primary" onClick={() => setCompose({ audience: "school" })}><Mail size={17} aria-hidden="true" />给招生办写草稿</button>
          </div>}
        </div>
        {(first || importing) && <ProjectImport first={first} onSaved={({ added, existing }) => {
          setImporting(false);
          setView("总览");
          setNotice("已导入 " + added + " 项" + (existing ? "，已跳过 " + existing + " 个重复项目" : "") + "。");
          void sync();
        }} />}
        {workspace && view === "总览" && <>
          <div className="overview-grid">
            <section className="focus-card" aria-labelledby="mail-title">
              <h2 id="mail-title"><Mail size={19} aria-hidden="true" /> Outlook 申请动态</h2>
              {latestMail ? <article className="mail-latest">
                <div className="mail-meta"><span>{latestMail.record.short} · {latestMail.record.program}</span>
                  <time dateTime={latestMail.fact.mailReceivedAt}>{mailTime.format(latestMail.received)} 北京时间</time></div>
                <h3>{latestMail.fact.title}</h3>
                {latestMail.fact.note && <p>{latestMail.fact.note}</p>}
                <div className="mail-provenance">来源 · Outlook 来信</div>
                <div className="mail-actions">
                  <button className="text-button" type="button" onClick={() => setOpen({ record: latestMail.record, tab: "来源" })}>查看项目记录</button>
                  {latestMail.fact.url && <a className="text-button" href={latestMail.fact.url} target="_blank" rel="noreferrer">Outlook 原邮件</a>}
                </div>
              </article> : <article className="mail-latest">
                <p>还没有登记的申请来信。</p>
              </article>}
              <button type="button" className="text-button outlook-entry" onClick={() => setRecordingOutlook(true)}>登记 Outlook 来信</button>
              <OutlookCloudPanel onReview={setRecordingOutlook} completed={outlookCompleted} />
              <OutlookSetup />
            </section>
            <QuickUpdate rows={rows} today={today} online={connection === "online"} onSave={async (record) => { await persist(record); }} />
          </div>
          <div className="stats">
            <button className="panel stat" onClick={() => { setSelections({}); show("申请项目"); }}><b>{rows.length}</b><span>申请项目</span></button>
            <button className="panel stat" onClick={() => { setSelections({ status: "已提交" }); show("申请项目"); }} title={`共 ${inReview} 个已递交或在审核／选拔阶段`}><b>{rows.filter((record) => record.status === "已提交").length}</b><span>已提交</span></button>
            <button className="panel stat" onClick={() => { setSelections({ status: "有条件录取" }); show("申请项目"); }} title={`共 ${offerCount} 个录取状态`}><b>{rows.filter((record) => record.status === "有条件录取").length}</b><span>有条件录取</span></button>
            <button className="panel stat" onClick={() => show("待核实与问题")}><b>{followUps.active.length}</b><span>需处理</span></button>
          </div>
          <Journey rows={rows} today={today} celebration={celebration} onOpen={(record) => setOpen({ record, tab: "行动" })} />
        </>}
        {workspace && (view === "总览" || view === "申请项目") && <div className={view === "总览" ? "work-grid" : ""}>
          <section className="panel registry" aria-labelledby="registry-title">
            <div className="section-heading"><div><h2 id="registry-title">申请项目</h2><span className="muted" aria-live="polite">显示 {listed.length} / {rows.length} 项</span></div>
              {Object.values(selections).some(Boolean) && <button className="text-button" onClick={() => setSelections({})}><X size={16} aria-hidden="true" />清除筛选</button>}
            </div>
            <div className="filter-bar">
              <div className="selects">{filters.map(([key, label]) => <label key={key}><span className="sr-only">{label}</span><select value={selections[key] || ""} onChange={(event) => setSelections({ ...selections, [key]: event.target.value })}>
                <option value="">{label} · 全部</option>{options[key].map((option) => <option key={option}>{option}</option>)}
              </select></label>)}</div>
            </div>
            {listed.length ? <div className="registry-list">
              <div className="registry-labels"><span>学校与专业</span><span>地区</span><span>申请状态</span></div>
              {listed.map((record) => <button className="record-row" type="button" key={record.id} onClick={() => setOpen({ record })}>
                <span className="record-name"><strong>{record.short}<span className="school-name"> · {record.school}</span></strong><span>{record.program}{record.code && <small className="course-code">{record.code}</small>}</span></span>
                <span className="row-region">{record.region}</span><Status status={record.status} />
              </button>)}
            </div> : <p className="empty">没有符合筛选条件的申请。</p>}
          </section>
          {view === "总览" && <OverviewTimeline upcoming={overviewEvents} completed={completedEvents} onOpen={(record) => setOpen({ record })} onViewAll={() => show("时间线")} />}
        </div>}
        {workspace && view === "时间线" && <>
          <div className="timeline-grid">
            <section className="panel timeline" aria-labelledby="upcoming-title">
              <div className="section-heading"><h2 id="upcoming-title">接下来</h2><span className="muted">{upcoming.length} 项</span></div>
              <Calendar entries={upcoming} onOpen={(record) => setOpen({ record })} detailed empty="暂无即将到来的排期。" />
            </section>
            <section className="panel timeline history" aria-labelledby="history-title">
              <div className="section-heading"><h2 id="history-title"><CheckCircle2 size={20} aria-hidden="true" /> 已完成</h2><span className="history-count">{completedEvents.length} 项</span></div>
              <Calendar entries={completedEvents} onOpen={(record) => setOpen({ record })} detailed empty="暂无有日期的完成记录。" />
              {undatedTasks > 0 && <p className="history-undated muted">另有 {undatedTasks} 项已完成待办未记录完成日期。</p>}
            </section>
          </div>
          {past.length > 0 && <details className="panel timeline past-schedule">
            <summary>过往计划日期 <span className="muted">{past.length} 项</span></summary>
            <Calendar entries={past} onOpen={(record) => setOpen({ record })} detailed />
          </details>}
        </>}
        {workspace && view === "待核实与问题" && <FollowUpBoard groups={followUps} rows={rows} today={today}
          online={connection === "online"} onSave={persist} onOpen={(record, tab) => setOpen({ record, tab })} />}
        <footer>2027 本科申请中心 <span>邀请试用</span></footer>
      </div>
    </main>
    {open && <ApplicationDialog key={open.record.id} initial={open.record} initialTab={open.tab} connection={connection} onClose={() => setOpen(null)} onSave={persist} onContact={() => {
      setCompose({ audience: "school", projectId: open.record.id });
      setOpen(null);
    }} />}
    {compose && <EmailComposer rows={rows} {...compose} onClose={() => setCompose(null)} />}
    {recordingOutlook && <OutlookRecorder rows={rows} candidate={recordingOutlook === true ? undefined : recordingOutlook} onClose={() => setRecordingOutlook(null)} onSaved={() => {
      if (recordingOutlook !== true) {
        void fetch("/api/outlook-cloud", { method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: recordingOutlook.id }) })
          .catch(() => null).finally(() => setOutlookCompleted((value) => value + 1));
      }
      setRecordingOutlook(null);
      setNotice("Outlook 来信已登记，正在刷新申请动态。");
      void sync();
    }} />}
    {celebration.animation?.scope === "viewport" && <Confetti key={celebration.animation.key} scope="viewport" />}
    {notice && <div className="toast" role="status">{notice}<button className="icon-button" aria-label="关闭提示" onClick={() => setNotice("")}><X size={18} aria-hidden="true" /></button></div>}
  </div>;
}
