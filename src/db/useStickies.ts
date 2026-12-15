import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { listStickies, type Sticky } from 'src/db/db';

/** Reads the stickies and updates when the table changes. Undefined until the first read. */
export function useStickies(): Sticky[] | undefined {
  const [stickies, setStickies] = useState<Sticky[]>();
  useEffect(() => {
    const sub = liveQuery(listStickies).subscribe({
      next: setStickies,
      error: (error: unknown) => {
        console.error('Could not read stickies', error);
      },
    });
    return () => {
      sub.unsubscribe();
    };
  }, []);
  return stickies;
}
