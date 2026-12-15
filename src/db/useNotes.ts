import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { listNotes, type Note } from 'src/db/db';

export interface NotesState {
  /** Notes, oldest first. Undefined until the first read. */
  notes: Note[] | undefined;
  /** True when reading the notes failed. */
  error: boolean;
}

/** Reads the notes and updates when the table changes. */
export function useNotes(): NotesState {
  const [state, setState] = useState<NotesState>({ notes: undefined, error: false });
  useEffect(() => {
    const sub = liveQuery(listNotes).subscribe({
      next: (notes) => {
        setState({ notes, error: false });
      },
      error: (error: unknown) => {
        console.error('Could not read notes', error);
        setState((prev) => ({ ...prev, error: true }));
      },
    });
    return () => {
      sub.unsubscribe();
    };
  }, []);
  return state;
}
