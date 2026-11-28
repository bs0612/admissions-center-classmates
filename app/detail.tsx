"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, ExternalLink, Mail, Pencil, Plus, X } from "lucide-react";
import { applicationSchema, dateKinds, directions, evidence, materialStates, regions, statuses, todayInChina, type SavedApplication } from "./model";

const tabs = ["进度", "要求与材料", "日期", "来源", "行动"] as const;
type Tab = typeof tabs[number];
type List = "materials" | "dates" | "facts" | "tasks" | "questions";
export const openConflictWarning = "另一设备已保存较新改动。本页已同步，请保留你的修改后重新打开该项目。";

function Field({ label, value, onChange, type = "text", multiline = false, required = false }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; multiline?: boolean; required?: boolean;
}) {
  return <label className="field"><span>{label}</span>
    {multiline
      ? <textarea value={value} onChange={(event) => onChange(event.target.value)} rows={3} maxLength={4000} required={required} />
      : <input type={type} value={value} onChange={(event) => onChange(event.target.value)} required={required} />}
  </label>;
}

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly T[]; onChange: (value: T) => void;
}) {
  return <label className="field"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value as T)}>
    {options.map((option) => <option key={option}>{option}</option>)}
  </select></label>;
}

function Section({ title, children, add, addLabel }: { title: string; children: ReactNode; add?: () => void; addLabel?: string }) {
  return <section className="detail-section">
    <div className="detail-section-head"><h3>{title}</h3>{add && <button type="button" className="button secondary" onClick={add}><Plus size={16} aria-hidden="true" />{addLabel}</button>}</div>
    {children}
  </section>;
}

function Evidence({ label }: { label: SavedApplication["progressSource"] }) {
  const tone = label === "待核实" ? "amber" : label === "个人记录" ? "neutral" : "green";
  return <span className={`pill ${tone}`}>{label}</span>;
}

export function ApplicationDialog({ initial, initialTab, connection, onClose, onSave, onContact }: {
  initial: SavedApplication; initialTab?: Tab;
  connection: string; onClose: () => void; onSave: (record: SavedApplication) => Promise<SavedApplication>;
  onContact: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [tab, setTab] = useState<Tab>(initialTab ?? "进度");
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [discard, setDiscard] = useState<"close" | "cancel" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const focus = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (focus instanceof HTMLElement && focus.isConnected) focus.focus();
    };
  }, []);
  const dirty = JSON.stringify(baseline) !== JSON.stringify(draft);
  const set = <K extends keyof SavedApplication>(key: K, value: SavedApplication[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const patch = <K extends List>(key: K, index: number, value: Partial<SavedApplication[K][number]>) =>
    set(key, draft[key].map((item, itemIndex) => itemIndex === index ? { ...item, ...value } : item) as SavedApplication[K]);
  const remove = (key: List, index: number) => set(key, draft[key].filter((_, itemIndex) => itemIndex !== index) as never);
  const editable = (name: "progress" | "language" | "exams" | "writing" | "scores" | "notes", label: string) =>
    editing ? <Field label={label} multiline value={draft[name]} onChange={(value) => set(name, value)} />
      : <div className="read-field"><strong>{label}</strong><p>{draft[name] || "暂未记录"}</p></div>;
  const deleteButton = (key: List, index: number, label: string) =>
    <button type="button" className="icon-button remove" onClick={() => remove(key, index)} aria-label={`移除${label} ${index + 1}`}><X size={18} aria-hidden="true" /></button>;
  const sourceLink = (url: string) => url && <a href={url} target="_blank" rel="noreferrer" className="source-link">
    查看来源 <ExternalLink size={15} aria-hidden="true" />
  </a>;

  function close() {
    if (saving) return;
    if (dirty) setDiscard("close");
    else onClose();
  }

  function cancelEdit() {
    setDraft(baseline);
    setEditing(false);
    setMessage("");
    setDiscard(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editing || saving || !dirty || connection !== "online") return;
    const result = applicationSchema.safeParse(draft);
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = String(issue.path[0]);
      const labels: Record<string, string> = {
        school: "学校", short: "学校简称", program: "专业", officialUrl: "官方入口", emailDomain: "校方发件域名", materials: "材料", facts: "来源",
        dates: "日期", tasks: "待办", questions: "问题",
      };
      const sections: Record<string, Tab> = { materials: "要求与材料", facts: "来源", dates: "日期", tasks: "行动", questions: "行动" };
      setTab(sections[field] ?? "进度");
      setMessage(`请检查「${labels[field] || "进度"}」的必填文字、日期和链接。`);
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const saved = await onSave({ ...result.data, revision: draft.revision });
      setBaseline(saved);
      setDraft(saved);
      setEditing(false);
      setMessage("已保存修改。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败，请稍后重试。");
    } finally {
      setSaving(false);
    }
  }

  const sourceGroups = [
    { title: "官方已确认", items: draft.facts.map((item, index) => ({ item, index })).filter(({ item }) => item.evidence.startsWith("官方")) },
    { title: "个人记录", items: draft.facts.map((item, index) => ({ item, index })).filter(({ item }) => item.evidence === "个人记录") },
    { title: "待核实", items: draft.facts.map((item, index) => ({ item, index })).filter(({ item }) => item.evidence === "待核实") },
  ];

  return <dialog ref={dialog} className="detail-dialog" onCancel={(event) => { event.preventDefault(); close(); }} aria-labelledby="detail-title">
    <form onSubmit={submit} noValidate onKeyDown={(event) => {
      if (event.key === "Enter" && !event.nativeEvent.isComposing &&
          event.target instanceof HTMLInputElement && ["text", "url"].includes(event.target.type)) event.preventDefault();
    }}>
      <header className="detail-header">
        <div><span className="muted">{baseline.school} · {baseline.region}{baseline.code ? ` · ${baseline.code}` : ""}</span>
          <h2 id="detail-title">{baseline.program}</h2></div>
        <button type="button" className="icon-button" aria-label="关闭项目" onClick={close}><X size={24} aria-hidden="true" /></button>
      </header>
      <nav className="detail-tabs" aria-label="项目详情">
        {tabs.map((label) => <button type="button" key={label} aria-current={label === tab ? "page" : undefined} onClick={() => setTab(label)}>{label}</button>)}
      </nav>
      <div className="detail-body">
        {tab === "进度" && <Section title="申请进度">
          {editing ? <div className="field-grid">
            <Field label="学校" value={draft.school} onChange={(value) => set("school", value)} required />
            <Field label="学校简称" value={draft.short} onChange={(value) => set("short", value)} required />
            <Field label="专业名称" value={draft.program} onChange={(value) => set("program", value)} required />
            <Field label="专业／UCAS 代码" value={draft.code} onChange={(value) => set("code", value)} />
            <Choice label="地区" options={regions} value={draft.region} onChange={(value) => set("region", value)} />
            <Choice label="专业方向" options={directions} value={draft.direction} onChange={(value) => set("direction", value)} />
            <Choice label="申请状态" options={statuses} value={draft.status} onChange={(value) => set("status", value)} />
            <Choice label="进度来源" options={evidence} value={draft.progressSource} onChange={(value) => set("progressSource", value)} />
          </div> : <div className="chip-row"><span className="pill blue">{draft.status}</span><span className="pill neutral">{draft.direction}</span><Evidence label={draft.progressSource} /></div>}
          {editable("progress", "当前进度")}{editable("notes", "备注")}
        </Section>}
        {tab === "要求与材料" && <>
          <Section title="申请要求">
            {editable("language", "语言要求")}{editable("exams", "考试与评估")}{editable("writing", "文书版本")}{editable("scores", "成绩发送方式")}
          </Section>
          <Section title="材料清单" addLabel="添加材料" add={editing ? () => set("materials", [...draft.materials, { title: "", state: "待准备" }]) : undefined}>
            {!draft.materials.length && <p className="muted">暂无材料记录。</p>}
            {draft.materials.map((item, index) => editing
              ? <div className="edit-item field-grid" key={index}>
                {deleteButton("materials", index, "材料")}<Field label="材料名称" value={item.title} onChange={(title) => patch("materials", index, { title })} />
                <Choice label="材料状态" options={materialStates} value={item.state} onChange={(state) => patch("materials", index, { state })} />
              </div>
              : <div className="read-item material" key={index}><span>{item.title}</span><span className={`pill ${item.state === "已提交" || item.state === "已备齐" ? "green" : "neutral"}`}>{item.state}</span></div>)}
          </Section>
        </>}
        {tab === "日期" && <Section title="截止日期与节点" addLabel="添加日期" add={editing ? () => set("dates", [...draft.dates, { title: "", date: "", kind: "申请截止", evidence: "待核实", note: "", url: "" }]) : undefined}>
          {!draft.dates.length && <p className="muted">暂无日期记录。</p>}
          {draft.dates.map((item, index) => editing
            ? <div className="edit-item" key={index}>
              {deleteButton("dates", index, "日期")}
              <Field label="节点名称" value={item.title} onChange={(title) => patch("dates", index, { title })} />
              <div className="field-grid">
                <Field label="日期（可留空）" type="date" value={item.date} onChange={(date) => patch("dates", index, { date })} />
                <Choice label="节点类型" options={dateKinds} value={item.kind} onChange={(kind) => patch("dates", index, { kind })} />
                <Choice label="来源类型" options={evidence} value={item.evidence} onChange={(evidence) => patch("dates", index, { evidence })} />
                <Field label="来源链接" type="url" value={item.url} onChange={(url) => patch("dates", index, { url })} />
              </div>
              <Field label="时间、时区或备注" multiline value={item.note} onChange={(note) => patch("dates", index, { note })} />
            </div>
            : <article className="read-item" key={index}>
              <div className="item-head"><strong>{item.title}</strong><Evidence label={item.evidence} /></div>
              <p>{item.date || "日期待核"} · {item.kind}</p>{item.note && <p>{item.note}</p>}{sourceLink(item.url)}
            </article>)}
        </Section>}
        {tab === "来源" && <>
          <Section title="校方联系入口">
            {editing ? <div className="field-grid">
              <Field label="学校官方链接" type="url" value={draft.officialUrl} onChange={(value) => set("officialUrl", value)} />
              <Field label="已核实的校方发件域名" value={draft.emailDomain} onChange={(value) => set("emailDomain", value)} />
            </div> : <div className="read-field">
              {draft.officialUrl ? sourceLink(draft.officialUrl) : <p>暂未记录学校官方链接。</p>}
              <p>{draft.emailDomain ? "校方发件域名 · " + draft.emailDomain : "可填写在校方官网或官方通知核实过的发件域名。"}</p>
            </div>}
          </Section>
          {editing ? <Section title="信息与来源" addLabel="添加信息／链接" add={() => set("facts", [...draft.facts, { title: "", evidence: "待核实", note: "", url: "", date: "" }])}>
            {draft.facts.map((item, index) => <div className="edit-item" key={index}>
              {deleteButton("facts", index, "来源")}
              <Field label="信息标题" value={item.title} onChange={(title) => patch("facts", index, { title })} />
              <div className="field-grid">
                <Choice label="来源类型" options={evidence} value={item.evidence} onChange={(evidence) => patch("facts", index, { evidence })} />
                <Field label="记录／核实日期" type="date" value={item.date} onChange={(date) => patch("facts", index, { date })} />
              </div>
              <Field label="来源链接" type="url" value={item.url} onChange={(url) => patch("facts", index, { url })} />
              <Field label="已确认或仍待查的内容" multiline value={item.note} onChange={(note) => patch("facts", index, { note })} />
            </div>)}
          </Section> : sourceGroups.map(({ title, items }) => <Section key={title} title={title}>
            {!items.length && <p className="muted">暂无记录。</p>}
            {items.map(({ item, index }) => <article className="read-item" key={index}>
              <div className="item-head"><strong>{item.title}</strong><Evidence label={item.evidence} /></div>
              {item.note && <p>{item.note}</p>}
              {item.mailSender && <p className="muted">{item.mailSender}</p>}
              <div className="item-head">{sourceLink(item.url)}{item.date && <time className="muted" dateTime={item.date}>{item.date}</time>}</div>
              {item.mailKey && <button type="button" className="text-button" onClick={() => {
                if (!draft.tasks.some((task) => task.sourceMailKey === item.mailKey)) {
                  set("tasks", [...draft.tasks, {
                    title: `跟进：${item.title}`.slice(0, 220), done: false, date: "", sourceMailKey: item.mailKey,
                  }]);
                  setEditing(true);
                }
                setTab("行动");
              }}>{draft.tasks.some((task) => task.sourceMailKey === item.mailKey) ? "查看关联待办" : "整理为待办"}</button>}
            </article>)}
          </Section>)}
        </>}
        {tab === "行动" && <>
          <Section title="下一步待办" addLabel="添加待办" add={editing ? () => set("tasks", [...draft.tasks, { title: "", date: "", done: false }]) : undefined}>
            {!draft.tasks.length && <p className="muted">暂无待办。</p>}
            {draft.tasks.map((item, index) => editing
              ? <div className="edit-item" key={index}>{deleteButton("tasks", index, "待办")}
                <Field label="待办内容" value={item.title} onChange={(title) => patch("tasks", index, { title })} />
                <Field label="计划日期" type="date" value={item.date} onChange={(date) => patch("tasks", index, { date })} />
                <label className="checkbox"><input type="checkbox" checked={item.done} onChange={(event) => {
                  const done = event.target.checked;
                  patch("tasks", index, { done, completedOn: done ? todayInChina() : undefined });
                }} />已完成</label>
                {item.done && <Field label="完成日期" type="date" value={item.completedOn ?? ""} onChange={(completedOn) => patch("tasks", index, { completedOn })} />}
              </div>
              : <article className="read-item" key={index}><div className="item-head"><strong>{item.title}</strong><span className={`pill ${item.done ? "green" : "neutral"}`}>{item.done ? "已完成" : "待处理"}</span></div>
                {(item.date || item.completedOn || item.sourceMailKey) && <p className="muted">{[
                  item.date && `计划 ${item.date}`, item.done && item.completedOn && `完成 ${item.completedOn}`, item.sourceMailKey && "Outlook 邮件",
                ].filter(Boolean).join(" · ")}</p>}
                {item.sourceMailKey && <button type="button" className="text-button" onClick={() => setTab("来源")}>查看邮件来源</button>}</article>)}
          </Section>
          <Section title="问题" addLabel="添加问题" add={editing ? () => set("questions", [...draft.questions, { title: "", note: "", done: false }]) : undefined}>
            {!draft.questions.length && <p className="muted">暂无问题。</p>}
            {draft.questions.map((item, index) => editing
              ? <div className="edit-item" key={index}>{deleteButton("questions", index, "问题")}
                <Field label="问题内容" value={item.title} onChange={(title) => patch("questions", index, { title })} />
                <Field label="答案／补充信息" multiline value={item.note} onChange={(note) => patch("questions", index, { note })} />
                <label className="checkbox"><input type="checkbox" checked={item.done} onChange={(event) => patch("questions", index, { done: event.target.checked })} />已解决</label>
              </div>
              : <article className="read-item" key={index}><div className="item-head"><strong>{item.title}</strong><span className={`pill ${item.done ? "green" : "amber"}`}>{item.done ? "已解决" : "待解答"}</span></div>
                {item.note && <p>{item.note}</p>}</article>)}
          </Section>
        </>}
      </div>
      <footer className="detail-footer">
        <span role="status">{discard ? "这次修改还未保存。" : message || (editing && connection === "login" ? "请先登录以同步改动。" : "")}</span>
        {discard ? <div className="toolbar">
          <button className="button secondary" type="button" onClick={() => setDiscard(null)}>继续编辑</button>
          <button className="button secondary" type="button" onClick={discard === "close" ? onClose : cancelEdit}>放弃修改</button>
        </div> : editing ? <div className="toolbar">
          <button className="button secondary" type="button" disabled={saving} onClick={() => {
            if (dirty) setDiscard("cancel");
            else cancelEdit();
          }}>取消</button>
          <button className="button primary" type="submit" disabled={!dirty || saving || connection !== "online"}><Check size={18} aria-hidden="true" />{saving ? "保存中…" : "保存修改"}</button>
        </div> : <div className="toolbar">
          <button className="button secondary" type="button" onClick={onContact}><Mail size={17} aria-hidden="true" />给招生办写草稿</button>
          <button className="button primary" type="button" onClick={() => { setEditing(true); setMessage(""); }}><Pencil size={17} aria-hidden="true" />编辑项目</button>
        </div>}
      </footer>
    </form>
  </dialog>;
}
