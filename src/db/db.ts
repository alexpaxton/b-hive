import Dexie, { type EntityTable } from 'dexie';

export interface Note {
  id: number;
  text: string;
  createdAt: number;
}

/** All storage names start with 'b-hive': GitHub Pages projects on one domain share storage. */
export const DB_NAME = 'b-hive';

export type AppDb = Dexie & { notes: EntityTable<Note, 'id'> };

export function createDb(name = DB_NAME): AppDb {
  const db = new Dexie(name) as AppDb;
  db.version(1).stores({ notes: '++id, createdAt' });
  return db;
}

export const db = createDb();

export async function addNote(text: string, now = Date.now()): Promise<number> {
  return db.notes.add({ text, createdAt: now });
}

/** Notes, oldest first. */
export function listNotes(): Promise<Note[]> {
  return db.notes.orderBy('createdAt').toArray();
}
