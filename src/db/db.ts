import Dexie, { type EntityTable } from 'dexie';
import { randomStickyColor, type StickyColor } from 'src/hive/config';

export interface Note {
  id: number;
  text: string;
  createdAt: number;
}

/** A note on the hive grid. q and r are axial grid coordinates. Only one sticky can be at a cell. */
export interface Sticky {
  id: number;
  q: number;
  r: number;
  color: StickyColor;
  createdAt: number;
  /** Not set on a sticky that was never edited. */
  text?: string;
}

/** All storage names start with 'b-hive': GitHub Pages projects on one domain share storage. */
export const DB_NAME = 'b-hive';

export type AppDb = Dexie & {
  notes: EntityTable<Note, 'id'>;
  stickies: EntityTable<Sticky, 'id'>;
};

export function createDb(name = DB_NAME): AppDb {
  const db = new Dexie(name) as AppDb;
  db.version(1).stores({ notes: '++id, createdAt' });
  db.version(2).stores({ stickies: '++id, [q+r]' });
  // Stickies made before colors get a random color.
  db.version(3)
    .stores({})
    .upgrade((tx) =>
      tx
        .table<Partial<Sticky>>('stickies')
        .toCollection()
        .modify((sticky) => {
          sticky.color ??= randomStickyColor();
        }),
    );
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

export function listStickies(): Promise<Sticky[]> {
  return db.stickies.toArray();
}

/** Adds a sticky at a cell. Fails if the cell has a sticky. */
export function addSticky(
  q: number,
  r: number,
  color: StickyColor,
  now = Date.now(),
): Promise<number> {
  return db.transaction('rw', db.stickies, async () => {
    const taken = await db.stickies.where('[q+r]').equals([q, r]).count();
    if (taken > 0) throw new Error(`Cell ${String(q)},${String(r)} has a sticky`);
    return db.stickies.add({ q, r, color, createdAt: now });
  });
}

/** Moves a sticky to a cell. If another sticky is at that cell, the two change places. */
export function moveSticky(id: number, q: number, r: number): Promise<void> {
  return db.transaction('rw', db.stickies, async () => {
    const sticky = await db.stickies.get(id);
    if (!sticky) throw new Error(`No sticky ${String(id)}`);
    const others = await db.stickies.where('[q+r]').equals([q, r]).toArray();
    for (const other of others) {
      if (other.id !== id) await db.stickies.update(other.id, { q: sticky.q, r: sticky.r });
    }
    await db.stickies.update(id, { q, r });
  });
}

export async function setStickyText(id: number, text: string): Promise<void> {
  await db.stickies.update(id, { text });
}

export async function setStickyColor(id: number, color: StickyColor): Promise<void> {
  await db.stickies.update(id, { color });
}

export function deleteSticky(id: number): Promise<void> {
  return db.stickies.delete(id);
}
