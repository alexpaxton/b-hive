import { afterEach, describe, expect, it } from 'vitest';
import { DB_NAME, addNote, createDb, db, listNotes } from '../src/db/db';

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
