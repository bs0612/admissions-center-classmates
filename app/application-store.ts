import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { applications as table } from "../db/schema";
import { applicationSchema, type Application, type SavedApplication } from "./model";

function fromRow(row: typeof table.$inferSelect): SavedApplication {
  return { ...applicationSchema.parse(JSON.parse(row.record)), revision: row.revision };
}

export async function listSaved(owner: string) {
  const entries = await getDb().select().from(table).where(eq(table.owner, owner));
  return entries.map(fromRow).sort((a, b) =>
    a.school.localeCompare(b.school, "zh-CN") || a.program.localeCompare(b.program, "zh-CN"));
}

export async function readSaved(owner: string, id: string) {
  const row = await getDb().select().from(table).where(and(eq(table.owner, owner), eq(table.id, id))).get();
  return row ? fromRow(row) : null;
}

export async function importSaved(owner: string, records: Application[]) {
  const rows = records.map((record) => ({ owner, id: record.id, record: JSON.stringify(record), revision: 1 }));
  const inserted = await getDb().insert(table).values(rows).onConflictDoNothing().returning({ id: table.id });
  return { added: inserted.length, existing: rows.length - inserted.length };
}

export async function writeSaved(owner: string, record: Application, revision: number) {
  const next = revision + 1;
  const changed = await getDb().update(table).set({ record: JSON.stringify(record), revision: next }).where(and(
    eq(table.owner, owner), eq(table.id, record.id), eq(table.revision, revision),
  )).returning({ revision: table.revision });
  return changed.length ? { ...record, revision: next } : null;
}
