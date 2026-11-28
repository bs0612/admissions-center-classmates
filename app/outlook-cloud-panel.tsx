"use client";

import { useCallback, useEffect, useState } from "react";
import type { OutlookCandidate, OutlookState } from "./outlook-cloud-types";

const mailDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const resultMessages: Record<string, string> = {
  connected: "已保存微软授权，可以开始检查收件箱。",
  consent: "微软授权没有完成。请核对校方是否允许此应用。",
  failed: "连接没有完成。请从此页重新授权。",
};
const stateMessages = {
  disconnected: "尚未连接。授权后可以只读检查你的 Outlook 收件箱。",
  connected: "已保存授权",
  reconnect: "授权失效或访问被拒绝，请重新连接 Outlook。",
  retry: "上次检查未完成，可以再试一次。",
};

export function OutlookCloudPanel({ onReview, completed }: { onReview: (item: OutlookCandidate) => void; completed: number }) {
  const [state, setState] = useState<OutlookState>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/outlook-cloud", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setState(await response.json());
    } catch {
      setMessage("暂时无法读取连接状态。");
    }
  }, []);

  useEffect(() => {
    void load();
    const url = new URL(window.location.href);
    const result = url.searchParams.get("outlook");
    if (result) {
      setMessage(resultMessages[result] ?? "");
      url.searchParams.delete("outlook");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    const refresh = () => { void load(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);

  useEffect(() => { if (completed) void load(); }, [completed, load]);

  async function update(method: "POST" | "DELETE" | "PATCH", id?: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/outlook-cloud", {
        method, ...(id ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) } : {}),
      });
      const data = await response.json<OutlookState & { message?: string }>();
      if (!response.ok) throw new Error(data.message || "Outlook 操作未完成。");
      setState(data);
      if (method === "DELETE") setConfirmDisconnect(false);
      if (method === "POST" && data.state === "connected") setMessage("已检查。已记录的来信可在上方查看。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Outlook 操作未完成。");
    } finally {
      setBusy(false);
    }
  }

  return <div className="outlook-cloud">
    <h3>Outlook 只读连接</h3>
    <p role="status">{!state ? message || "正在检查配置…" :
      !state.configured ? "此站尚未开通微软授权。可以继续手动登记来信。" : stateMessages[state.state]}</p>
    {state?.configured && <>
      {(state.state === "disconnected" || state.state === "reconnect") && <form action="/api/outlook-cloud/connect" method="post" target="_top">
        <p>微软登录后授权读取收件箱的发件人、主题、时间和链接。</p>
        <button type="submit" className="button secondary">{state.state === "reconnect" ? "重新授权 Outlook" : "连接 Outlook"}</button>
      </form>}
      {state.state !== "disconnected" && <div className="outlook-cloud-actions">
        {state.state !== "reconnect" && <button type="button" className="text-button" disabled={busy} onClick={() => void update("POST")}>
          {busy ? "正在处理…" : "立即查信"}
        </button>}
        <button type="button" className="text-button" disabled={busy} aria-expanded={confirmDisconnect}
          onClick={() => setConfirmDisconnect(!confirmDisconnect)}>断开连接</button>
      </div>}
      {confirmDisconnect && <div className="outlook-cloud-actions">
        <span>断开后本站会移除保存的连接和待核来信，已经登记的申请记录会保留。</span>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void update("DELETE")}>确认断开</button>
      </div>}
      {state.lastChecked && <p className="outlook-cloud-date">上次成功检查 · {mailDate.format(new Date(state.lastChecked))} 北京时间</p>}
      {message && <p role="status">{message}</p>}
      {state.candidates.length > 0 && <ol aria-label="待核申请来信" className="outlook-cloud-list">
        {state.candidates.map((item) => <li key={item.id}>
          <strong>{item.title}</strong>
          <p>{item.summary}</p>
          <div className="outlook-cloud-actions">
            {item.url && <a className="text-button" href={item.url} target="_blank" rel="noreferrer">查看 Outlook 原信</a>}
            <button type="button" className="text-button" disabled={busy} onClick={() => onReview(item)}>核对并登记</button>
            <button type="button" className="text-button" disabled={busy} onClick={() => void update("PATCH", item.id)}>忽略</button>
          </div>
        </li>)}
      </ol>}
    </>}
  </div>;
}
