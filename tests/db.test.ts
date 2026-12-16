import { afterEach, describe, expect, it } from 'vitest';
import {
  DB_NAME,
  addNote,
  addSticky,
  createDb,
  db,
  deleteSticky,
  listNotes,
  listStickies,
  moveSticky,
  setStickyColor,
} from 'src/db/db';

afterEach(async () => {
  await db.notes.clear();
});

describe('db', () => {
  it('uses the b-hive name', () => {
    expect(DB_NAME).toBe('b-hive');
    expect(db.name).toBe('b-hive');
  });

  it('adds a note and reads it back', async () => {
    const id = await addNote('Hello', 1000);
    expect(await db.notes.get(id)).toEqual({ id, text: 'Hello', createdAt: 1000 });
  });

  it('lists notes oldest first', async () => {
    await addNote('second', 2000);
    await addNote('first', 1000);
    expect((await listNotes()).map((note) => note.text)).toEqual(['first', 'second']);
  });

  it('keeps data after the database is opened again', async () => {
    const name = 'b-hive-test-reopen';
    const first = createDb(name);
    await first.notes.add({ text: 'kept', createdAt: 1 });
    first.close();

    const second = createDb(name);
    expect((await second.notes.toArray()).map((note) => note.text)).toEqual(['kept']);
    await second.delete();
  });
});

describe('stickies', () => {
  afterEach(async () => {
    await db.stickies.clear();
  });

  it('adds a sticky at a cell', async () => {
    const id = await addSticky(1, -2, 4, 5);
    expect(await db.stickies.get(id)).toEqual({ id, q: 1, r: -2, color: 4, createdAt: 5 });
  });

  it('does not add a second sticky at a cell', async () => {
    await addSticky(1, 1, 0);
    await expect(addSticky(1, 1, 0)).rejects.toThrow();
    expect(await db.stickies.count()).toBe(1);
  });

  it('moves a sticky to a free cell', async () => {
    const id = await addSticky(1, 0, 0);
    await moveSticky(id, 2, 0);
    expect(await db.stickies.get(id)).toMatchObject({ q: 2, r: 0 });
  });

  it('swaps two stickies', async () => {
    const a = await addSticky(1, 0, 0);
    const b = await addSticky(2, 0, 0);
    await moveSticky(a, 2, 0);
    expect(await db.stickies.get(a)).toMatchObject({ q: 2, r: 0 });
    expect(await db.stickies.get(b)).toMatchObject({ q: 1, r: 0 });
  });

  it('changes the color of a sticky', async () => {
    const id = await addSticky(1, 0, 0);
    await setStickyColor(id, 3);
    expect(await db.stickies.get(id)).toMatchObject({ color: 3 });
  });

  it('deletes a sticky', async () => {
    const id = await addSticky(1, 0, 0);
    await deleteSticky(id);
    expect(await listStickies()).toEqual([]);
  });
});
