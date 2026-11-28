import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const applications = sqliteTable("applications", {
  owner: text().notNull(),
  id: text().notNull(),
  record: text().notNull(),
  revision: integer().notNull(),
}, (table) => [primaryKey({ columns: [table.owner, table.id] })]);

export const outlookConnections = sqliteTable("outlook_connections", {
  owner: text().primaryKey(),
  connectionId: text("connection_id").notNull().unique(),
  refresh: text().notNull(),
  cursor: text().notNull(),
  lastChecked: text("last_checked"),
  nextCheck: integer("next_check").notNull(),
  lease: text(),
  leaseUntil: integer("lease_until"),
  state: text({ enum: ["connected", "reconnect", "retry"] }).notNull(),
}, (table) => [index("outlook_connections_due").on(table.nextCheck)]);

export const outlookCandidates = sqliteTable("outlook_candidates", {
  connectionId: text("connection_id").notNull().references(() => outlookConnections.connectionId, { onDelete: "cascade" }),
  id: text().notNull(),
  sender: text().notNull(),
  title: text().notNull(),
  receivedAt: text("received_at").notNull(),
  url: text().notNull(),
  summary: text().notNull(),
  projectIds: text("project_ids").notNull(),
  reviewed: integer({ mode: "boolean" }).notNull().default(false),
}, (table) => [
  primaryKey({ columns: [table.connectionId, table.id] }),
  index("outlook_candidates_received").on(table.connectionId, table.receivedAt),
]);
