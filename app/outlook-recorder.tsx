"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { dateKinds, outlookNoticeTypes, type SavedApplication } from "./model";

import type { OutlookCandidate } from "./outlook-cloud-types";

const receivedFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function OutlookRecorder({ rows, candidate, onClose, onSaved }: {
  rows: SavedApplication[]; candidate?: OutlookCandidate; onClose: () => void; onSaved: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { modal.current?.showModal(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const preview = !reviewed;
    const values = new FormData(event.currentTarget);
    const field = (key: string) => String(values.get(key) ?? "").trim();
    const deadline = field("deadline");
    const time = field("received");
    const body = {
      projectIds: values.getAll("project"), sender: field("sender"), receivedAt: `${time}:00+08:00`,
      outlookUrl: field("outlook"), type: field("type"), title: field("subject"), summary: field("summary"),
      task: field("task") || undefined, preview,
      deadline: deadline ? { date: deadline, title: field("deadlineTitle"), kind: field("deadlineKind"), timezoneNote: field("timezone") } : undefined,
    };
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/outlook-notices", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json<{ message?: string } | { id: string; result: string; status: string }[]>();
      if (!response.ok || !Array.isArray(result)) {
        setMessage(!Array.isArray(result) && result.message || "暂时无法登记，请稍后重试。");
        return;
      }
      if (!preview) { onSaved(); return; }
      setReviewed(true);
      setMessage(result.map((item) => `${rows.find((row) => row.id === item.id)?.program ?? item.id} · ${item.result} · ${item.status}`).join("\n"));
    } catch {
      setMessage("连接失败，可以用同一封来信重试。");
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={modal} className="detail-dialog email-dialog outlook-dialog" aria-labelledby="outlook-recorder-title" onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <form className="email-layout" onSubmit={submit} onChange={() => {
      setReviewed(false);
      setMessage("");
    }}>
      <header className="detail-header">
        <div><h2 id="outlook-recorder-title">登记 Outlook 来信</h2><p className="muted">填写在 Outlook 网页核对过的信息。</p></div>
        <button type="button" className="icon-button" disabled={busy} aria-label="关闭来信登记" onClick={onClose}><X size={22} aria-hidden="true" /></button>
      </header>
      <div className="detail-body">
        <fieldset className="email-fields" disabled={busy}>
          <label className="field"><span>邮件明确涉及的申请项目</span>
            <select name="project" required multiple size={4} defaultValue={candidate?.projectIds.length === 1 ? candidate.projectIds : []}>
              {rows.map((row) => <option key={row.id} value={row.id}>{row.short} · {row.program}{row.code ? ` · ${row.code}` : ""}</option>)}
            </select>
          </label>
          <div className="field-grid">
            <label className="field"><span>官方发件邮箱</span><input type="email" name="sender" required maxLength={254} defaultValue={candidate?.sender} /></label>
            <label className="field"><span>邮件收到时间（北京）</span><input type="datetime-local" name="received" required defaultValue={candidate ? receivedFormat.format(new Date(candidate.receivedAt)).replace(" ", "T") : undefined} /></label>
            <label className="field"><span>邮件类型</span><select name="type" defaultValue="其他">
              {outlookNoticeTypes.map((type) => <option key={type}>{type}</option>)}
            </select></label>
            <label className="field"><span>Outlook 原邮件链接（选填）</span><input type="url" name="outlook" maxLength={2000} defaultValue={candidate?.url} /></label>
          </div>
          <label className="field"><span>原邮件主题</span><input name="subject" required maxLength={180} defaultValue={candidate?.title} /></label>
          <label className="field"><span>来信摘要</span><textarea name="summary" required maxLength={650} rows={3} defaultValue={candidate?.summary} /></label>
          <details className="intake-details">
            <summary>添加明确的日期或待办</summary>
            <div className="field-grid">
              <label className="field"><span>节点日期（选填）</span><input name="deadline" type="date" /></label>
              <label className="field"><span>节点类型</span><select name="deadlineKind" defaultValue="条件 / 回复">
                {dateKinds.map((kind) => <option key={kind}>{kind}</option>)}
              </select></label>
              <label className="field"><span>节点名称</span><input name="deadlineTitle" maxLength={180} /></label>
              <label className="field"><span>原文时间与时区</span><input name="timezone" maxLength={300} /></label>
            </div>
            <label className="field"><span>下一步待办（选填）</span><input name="task" maxLength={200} /></label>
          </details>
        </fieldset>
      </div>
      <footer className="detail-footer">
        <span className="outlook-review" role="status">{message}</span>
        <button type="submit" className="button primary" disabled={busy}>{busy ? "处理中…" : reviewed ? "保存来信并更新" : "核对并预览"}</button>
      </footer>
    </form>
  </dialog>;
}
