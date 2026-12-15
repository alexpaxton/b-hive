import { useLayoutEffect, useRef } from 'react';
import { Draggable } from 'src/gestures';
import { useNavigation } from 'src/navigation';
import { NavBar } from 'src/screens/NavBar';
import s from 'src/screens/Screen.module.css';

export const ITEM_COUNT = 30;
const itemIds = Array.from({ length: ITEM_COUNT }, (_, i) => i + 1);

// The list is removed while a detail screen is open. Keep its scroll position for the way back.
let savedScrollTop = 0;

export function ListScreen() {
  const { push } = useNavigation();
  const contentRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    el.scrollTop = savedScrollTop;
    return () => {
      savedScrollTop = el.scrollTop;
    };
  }, []);
  return (
    <div className={s.screen}>
      <NavBar
        title="Items"
        trailing={
          <>
            <button
              type="button"
              className={s.barButton}
              onClick={() => {
                push({ name: 'hive' });
              }}
            >
              Hive
            </button>
            <button
              type="button"
              className={s.barButton}
              onClick={() => {
                push({ name: 'form' });
              }}
            >
              New note
            </button>
          </>
        }
      />
      <main ref={contentRef} className={s.content}>
        <Draggable label="Drag me" className={s.card}>
          Drag me
        </Draggable>
        <ul className={s.group}>
          {itemIds.map((id) => (
            <li key={id}>
              <button
                type="button"
                className={s.row}
                onClick={() => {
                  push({ name: 'detail', itemId: id });
                }}
              >
                Item {id}
                <span className={s.rowChevron} aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
