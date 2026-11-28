import { and, asc, desc, eq, isNull, lte, ne, or } from "drizzle-orm";
import { z } from "zod/v4";
import { getDb } from "../db";
import { outlookCandidates as candidates, outlookConnections as connections } from "../db/schema";
import { listSaved } from "./application-store";
import { base64url, graphInbox, inboxPageUrl, OutlookError, outlookConfig, randomToken, seal, tokenRequest, unseal } from "./outlook-cloud-auth";
import { trustedSender } from "./outlook-notice";
import type { SavedApplication } from "./model";
import type { OutlookCandidate, OutlookState } from "./outlook-cloud-types";

const interval = 3 * 60 * 60 * 1000;
type Config = NonNullable<ReturnType<typeof outlookConfig>>;
type Connection = typeof connections.$inferSelect;

async function findConnection(owner: string) {
  return await getDb().select().from(connections).where(eq(connections.owner, owner)).get();
}

export async function saveConnection(config: Config, owner: string, refresh: string, now = Date.now()) {
  const db = getDb();
  const connectionId = crypto.randomUUID();
  const secret = await seal(config, refresh, "refresh:" + owner + ":" + connectionId);
  await db.batch([
    db.delete(connections).where(eq(connections.owner, owner)),
    db.insert(connections).values({
      owner, connectionId, refresh: secret, state: "connected",
      cursor: new Date(now - 48 * 60 * 60 * 1000).toISOString(), nextCheck: now,
    }),
  ]);
}

export async function disconnectOutlook(owner: string) {
  await getDb().delete(connections).where(eq(connections.owner, owner));
}

export async function dismissCandidate(owner: string, id: string) {
  const connection = await findConnection(owner);
  if (!connection) return;
  await getDb().update(candidates).set({ reviewed: true })
    .where(and(eq(candidates.connectionId, connection.connectionId), eq(candidates.id, id)));
}

export async function outlookStatus(owner: string): Promise<OutlookState> {
  const configured = Boolean(outlookConfig());
  const connection = await findConnection(owner);
  if (!connection) return { configured, state: "disconnected", lastChecked: null, candidates: [] };
  const rows = await getDb().select().from(candidates)
    .where(and(eq(candidates.connectionId, connection.connectionId), eq(candidates.reviewed, false)))
    .orderBy(desc(candidates.receivedAt)).limit(40);
  return {
    configured, state: connection.state, lastChecked: connection.lastChecked,
    candidates: rows.map(({ connectionId: _connection, reviewed: _reviewed, projectIds, ...row }) =>
      ({ ...row, projectIds: JSON.parse(projectIds) })),
  };
}

const messageShape = z.object({
  id: z.string().min(1).max(1300),
  sender: z.object({ emailAddress: z.object({ address: z.email().max(254) }) }).nullish(),
  subject: z.string().trim().min(1).max(180),
  receivedDateTime: z.iso.datetime({ offset: true }),
  webLink: z.string().max(2000).nullish(),
});
const pageShape = z.object({ value: z.array(z.unknown()), "@odata.nextLink": z.string().max(12_000).optional() });

const mailTypes: [RegExp, string][] = [
  [/\b(?:conditional offer|offer of admission|admission decision|application decision|application outcome|unsuccessful|shortlist)\b|录取|錄取|申请结果|申請結果/i, "申请结果"],
  [/\b(?:interview|assessment|aptitude test|selection|admissions test)\b|面试|面試|选拔|選拔/i, "面试或选拔"],
  [/\b(?:missing|action required|submit|upload|supplementary|deadline|supporting documents|academic results)\b|补件|補件|截止|提交.{0,12}材料|成绩提交|成績提交/i, "材料、成绩或期限"],
  [/\b(?:received your application|assessing your application|application received|application confirmation|application acknowledgement|application status|under review)\b|申请收件|申請收件|申请进度|申請進度/i, "收件或审核"],
];
const marketing = /\b(?:survey|newsletter|open day|webinar|campus tour|marketing|unsubscribe)\b|问卷|問卷|开放日|開放日|线上宣讲|線上宣講/i;
const idBytes = new TextEncoder();

export async function candidateFor(input: unknown, rows: SavedApplication[]): Promise<OutlookCandidate | null> {
  const parsed = messageShape.safeParse(input);
  if (!parsed.success || !parsed.data.sender) return null;
  const { sender: { emailAddress: { address } }, subject, receivedDateTime, webLink, id } = parsed.data;
  const title = subject.replace(/[\r\n]/g, " ");
  const kind = mailTypes.find(([pattern]) => pattern.test(title))?.[1];
  if (!kind || marketing.test(title)) return null;
  const matched = rows.filter((record) => trustedSender(record, address));
  if (!matched.length) return null;
  if (matched.some((record) => record.facts.some((fact) => fact.mailSender?.toLowerCase() === address.toLowerCase() &&
      Math.floor(Date.parse(fact.mailReceivedAt ?? "") / 60_000) === Math.floor(Date.parse(receivedDateTime) / 60_000) &&
      fact.title.trim().normalize("NFKC").toLowerCase() === title.trim().normalize("NFKC").toLowerCase()))) return null;

  const normalized = title.normalize("NFKC").toLowerCase();
  const explicit = matched.filter((row) => normalized.includes(row.program.normalize("NFKC").toLowerCase()));
  const related = explicit.length ? explicit : matched;
  let url = "";
  try {
    const link = new URL(webLink ?? "");
    if (link.protocol === "https:" && /^outlook\.(?:live\.com|office\.com|office365\.com|cloud\.microsoft)$/.test(link.hostname) &&
        !link.username && !link.password) url = link.toString();
  } catch { /* A missing Outlook web link does not affect matching. */ }
  return {
    id: base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", idBytes.encode(id)))),
    title, sender: address, receivedAt: new Date(receivedDateTime).toISOString(), url,
    projectIds: related.map((row) => row.id),
    summary: "可能涉及" + kind + "。请核对原信，再确认适用项目和下一步。",
  };
}

async function scanInbox(token: string, cursor: string, end: string, records: SavedApplication[]) {
  const initial = new URL(graphInbox);
  initial.search = new URLSearchParams({
    "$select": "id,sender,subject,receivedDateTime,webLink",
    "$filter": "receivedDateTime ge " + cursor + " and receivedDateTime le " + end,
    "$orderby": "receivedDateTime asc", "$top": "50",
  }).toString();
  let page: string | undefined = initial.toString();
  let last = cursor;
  const discovered: OutlookCandidate[] = [];
  for (let i = 0; page && i < 4; i++) {
    const response = await fetch(inboxPageUrl(page), {
      headers: { Authorization: "Bearer " + token, Prefer: 'IdType="ImmutableId"' },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new OutlookError(response.status === 401 || response.status === 403);
    const body = pageShape.parse(await response.json());
    for (const source of body.value) {
      const date = z.object({ receivedDateTime: z.iso.datetime({ offset: true }) }).safeParse(source);
      if (date.success) last = new Date(Math.max(Date.parse(last), Date.parse(date.data.receivedDateTime))).toISOString();
      const match = await candidateFor(source, records);
      if (match) discovered.push(match);
    }
    page = body["@odata.nextLink"];
  }
  if (page && last <= cursor) throw new OutlookError(false);
  return { candidates: discovered, cursor: page ? last : end };
}

async function release(connection: Connection, lease: string, update: Partial<Connection>) {
  await getDb().update(connections).set({ ...update, lease: null, leaseUntil: null })
    .where(and(eq(connections.connectionId, connection.connectionId), eq(connections.lease, lease)));
}

export async function syncMailbox(config: Config, owner: string) {
  const db = getDb();
  const current = await findConnection(owner);
  if (!current || current.state === "reconnect") return current?.state ?? "disconnected";
  const now = Date.now();
  const lease = randomToken();
  const [connection] = await db.update(connections).set({ lease, leaseUntil: now + 55_000 })
    .where(and(eq(connections.connectionId, current.connectionId), ne(connections.state, "reconnect"),
      or(isNull(connections.leaseUntil), lte(connections.leaseUntil, now))))
    .returning();
  if (!connection) return "busy";

  let refresh = connection.refresh;
  try {
    const context = "refresh:" + owner + ":" + connection.connectionId;
    const old = await unseal(config, connection.refresh, context);
    const token = await tokenRequest(config, { grant_type: "refresh_token", refresh_token: old });
    if (token.refresh_token && token.refresh_token !== old) {
      refresh = await seal(config, token.refresh_token, context);
      await db.update(connections).set({ refresh })
        .where(and(eq(connections.connectionId, connection.connectionId), eq(connections.lease, lease)));
    }
    const end = new Date(now - 60_000).toISOString();
    const projects = await listSaved(owner);
    const scan = await scanInbox(token.access_token, connection.cursor, end, projects);
    if (scan.candidates.length) {
      const inserts = scan.candidates.map((row) => db.insert(candidates).values({
        ...row, projectIds: JSON.stringify(row.projectIds), connectionId: connection.connectionId,
      }).onConflictDoNothing());
      for (let i = 0; i < inserts.length; i += 40) {
        const [first, ...rest] = inserts.slice(i, i + 40);
        await db.batch([first, ...rest]);
      }
    }
    await release(connection, lease, {
      state: "connected", refresh, cursor: scan.cursor, lastChecked: new Date(now).toISOString(), nextCheck: now + interval,
    });
    return "connected";
  } catch (error) {
    const state = error instanceof OutlookError && error.reconnect ? "reconnect" : "retry";
    await release(connection, lease, { state, refresh, nextCheck: now + (state === "retry" ? 15 * 60_000 : interval) });
    return state;
  }
}

export async function syncDueOutlook(config: Config) {
  const due = await getDb().select({ owner: connections.owner }).from(connections)
    .where(and(lte(connections.nextCheck, Date.now()), ne(connections.state, "reconnect")))
    .orderBy(asc(connections.nextCheck)).limit(4);
  const results = await Promise.allSettled(due.map(({ owner }) => syncMailbox(config, owner)));
  return {
    checked: results.filter((item) => item.status === "fulfilled" && item.value === "connected").length,
    retry: results.filter((item) => item.status === "rejected" || item.value === "retry" || item.value === "reconnect").length,
  };
}
