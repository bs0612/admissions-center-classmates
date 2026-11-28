"use client";

import { useState, type FormEvent } from "react";
import { Check, Clock, Pencil } from "lucide-react";
import { applyFollowUp, type FollowUpEdit, type FollowUpGroup } from "./follow-ups";
import { evidence, statuses, type SavedApplication } from "./model";

type Save = (record: SavedApplication) => Promise<SavedApplication>;
const labels = { tasks: "待办", questions: "问题", facts: "资料" };

function ReviewCard({ group, today, online, onSave, onOpen }: {
  group: FollowUpGroup; today: string; online: boolean; onSave: Save; onOpen: (record: SavedApplication) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const projects = [...new Map(group.members.map(({ record }) => [record.id, record])).values()];

  async function save(edit: FollowUpEdit) {
    if (!online || busy) return;
    setMessage("");
    setBusy(true);
    const changes = new Map<string, SavedApplication>();
    for (const { record, index } of group.members) {
      changes.set(record.id, applyFollowUp(changes.get(record.id) ?? record, group.list, index, edit, today));
    }
    const results = await Promise.allSettled([...changes.values()].map(onSave));
    const failures = results.filter((result) => result.status === "rejected");
    setBusy(false);
    if (failures.length) {
      const error = failures[0].reason;
      setMessage(failures.length < results.length ? "部分项目已保存。仍显示的项目可以重试。" :
        error instanceof Error ? error.message : "保存失败，请稍后重试。");
    } else {
      setEditing(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key: string) => String(form.get(key) ?? "").trim();
    if (!get("title")) { setMessage("请填写标题。"); return; }
    void save({
      title: get("title"), note: get("note"), done: form.has("resolved"),
      url: get("url"), evidence: get("evidence") as FollowUpEdit["evidence"], keepWaiting: group.waiting,
    });
  }

  return <article className="review-card">
    <div className="review-heading">
      <div>
        <div className="review-meta"><span>{group.school}</span><span>{labels[group.list]}</span>
          {group.list === "tasks" && group.date && <time dateTime={group.date}>{group.date}</time>}
          {projects.length > 1 && <span>{projects.length} 个项目共用</span>}
        </div>
        <h3>{group.title}</h3>
        {!editing && group.note && <p className="muted">{group.note}</p>}
      </div>
      {!editing && <div className="toolbar review-actions">
        {group.waiting ? <button type="button" className="button secondary" disabled={!online || busy} onClick={() => void save({ state: "active" })}>移到需处理</button> :
          group.list === "tasks" ? <button type="button" className="button secondary" disabled={!online || busy} onClick={() => void save({ done: true })}><Check size={16} aria-hidden="true" />完成</button> :
            <button type="button" className="button secondary" disabled={busy} onClick={() => setEditing(true)}><Pencil size={15} aria-hidden="true" />{group.list === "questions" ? "记录答案" : "记录核实结果"}</button>}
        {!group.waiting && <button type="button" className="text-button" disabled={!online || busy} onClick={() => void save({ state: "waiting" })}>稍后处理</button>}
        {group.waiting && group.list !== "tasks" && <button type="button" className="text-button" disabled={busy} onClick={() => setEditing(true)}>记录结果</button>}
      </div>}
    </div>
    {editing && <form className="review-form" onSubmit={submit}>
      <label className="field"><span>标题</span><input name="title" defaultValue={group.title} maxLength={220} required /></label>
      <label className="field"><span>{group.list === "questions" ? "答案或补充" : "核实结果或补充"}</span>
        <textarea name="note" rows={3} maxLength={4000} defaultValue={group.note} />
      </label>
      {group.list === "facts" && <div className="field-grid">
        <label className="field"><span>信息来源</span><select name="evidence" defaultValue="待核实">{evidence.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="field"><span>来源链接（选填）</span><input name="url" type="url" maxLength={2048} defaultValue={group.url} /></label>
      </div>}
      {group.list === "questions" && <label className="checkbox"><input type="checkbox" name="resolved" defaultChecked />标记为已解决</label>}
      <div className="toolbar review-actions">
        <button className="button primary" type="submit" disabled={!online || busy}>{busy ? "正在保存…" : "保存结果"}</button>
        <button className="button secondary" type="button" disabled={busy} onClick={() => { setEditing(false); setMessage(""); }}>取消</button>
      </div>
    </form>}
    {!editing && <div className="review-links">
      {projects.map((record) => <button key={record.id} type="button" className="text-button" onClick={() => onOpen(record)}>
        {projects.length === 1 ? "查看项目" : record.code || record.program}
      </button>)}
      {group.url && <a className="text-button" href={group.url} rel="noreferrer" target="_blank">查看来源</a>}
    </div>}
    {message && <p className="review-error" role="alert">{message}</p>}
  </article>;
}

export function FollowUpBoard({ groups, rows, today, online, onSave, onOpen }: {
  groups: { active: FollowUpGroup[]; waiting: FollowUpGroup[] }; rows: SavedApplication[]; today: string; online: boolean;
  onSave: Save; onOpen: (record: SavedApplication, tab: "行动" | "来源") => void;
}) {
  const [project, setProject] = useState("");
  const [status, setStatus] = useState<SavedApplication["status"] | "">("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const selected = rows.find((record) => record.id === project);
  async function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !status || !online || savingStatus) return;
    const note = String(new FormData(event.currentTarget).get("progress") ?? "").trim();
    setSavingStatus(true);
    setStatusMessage("");
    try {
      await onSave({ ...selected, status, ...(note ? { progress: note, progressSource: "个人记录" } : {}) });
      setStatusMessage(`已保存 · ${selected.short} · ${status}`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "更新失败，请稍后重试。");
    } finally {
      setSavingStatus(false);
    }
  }
  const renderGroup = (group: FollowUpGroup) => <ReviewCard group={group} key={group.key} today={today} online={online}
    onSave={onSave} onOpen={(record) => onOpen(record, group.list === "facts" ? "来源" : "行动")} />;
  return <div className="review-board">
    <details className="panel review-status">
      <summary>更新申请进度</summary>
      <form className="review-form" onSubmit={saveStatus}>
        <div className="field-grid">
          <label className="field"><span>申请项目</span><select required value={project} onChange={(event) => {
            setProject(event.target.value);
            setStatus(rows.find((record) => record.id === event.target.value)?.status ?? "");
            setStatusMessage("");
          }} disabled={savingStatus}>
            <option value="">请选择</option>{rows.map((record) => <option key={record.id} value={record.id}>{record.short} · {record.program}</option>)}
          </select></label>
          <label className="field"><span>申请状态</span><select value={status} disabled={!selected || savingStatus} onChange={(event) => {
            setStatus(event.target.value as SavedApplication["status"]); setStatusMessage("");
          }}><option value="" disabled>请选择</option>{statuses.map((value) => <option key={value}>{value}</option>)}</select></label>
        </div>
        <label className="field"><span>当前进度说明（可选）</span><textarea name="progress" rows={2} maxLength={4000} key={project}
          placeholder="留空时保留已有说明" disabled={savingStatus} /></label>
        <div className="toolbar review-actions">
          <button className="button primary" type="submit" disabled={!selected || !online || savingStatus}>{savingStatus ? "正在保存…" : "保存进度"}</button>
          <span className="muted" role="status">{statusMessage}</span>
        </div>
      </form>
    </details>
    <section className="panel" aria-labelledby="actionable-title">
      <div className="section-heading"><h2 id="actionable-title">需处理</h2><span className="muted">{groups.active.length} 项</span></div>
      {groups.active.length ? groups.active.map(renderGroup) : <p className="empty">目前没有需要你处理的事项。</p>}
    </section>
    <details className="panel review-waiting">
      <summary><Clock size={17} aria-hidden="true" />等待或稍后核对 <span className="muted">{groups.waiting.length} 项</span></summary>
      {groups.waiting.length ? groups.waiting.map(renderGroup) : <p className="empty">没有等待或稍后核对的事项。</p>}
    </details>
  </div>;
}
