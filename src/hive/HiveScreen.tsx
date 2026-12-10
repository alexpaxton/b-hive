import { useEffect, useRef, useState } from 'react';
import {
  addSticky,
  deleteSticky,
  listStickies,
  moveSticky,
  setStickyText,
  type Sticky,
} from 'src/db/db';
import { useStickies } from 'src/db/useStickies';
import { useNavigation } from 'src/navigation';
import { hiveConfig } from 'src/hive/config';
import type { Rect } from 'src/hive/grid';
import s from 'src/hive/Hive.module.css';
import { HiveScene, type HiveCallbacks } from 'src/hive/HiveScene';

/** Lines of text in the editor, counting wrapped lines. */
function lineCount(editor: HTMLTextAreaElement): number {
  const style = getComputedStyle(editor);
  const lineHeight = parseFloat(style.lineHeight);
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  // The box is taller than the text. At height 0, scrollHeight is the height of the text.
  const height = editor.style.height;
  editor.style.height = '0px';
  const textHeight = editor.scrollHeight - padding;
  editor.style.height = height;
  return Math.round(textHeight / lineHeight);
}

export function HiveScreen() {
  const { pop } = useNavigation();
  const boardRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HiveScene | null>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  /** Database id of the sticky in focus. */
  const focusedIdRef = useRef<number | null>(null);
  /** Latest stickies, read when a sticky comes into focus. */
  const stickiesRef = useRef<Sticky[]>([]);
  const beforeEditRef = useRef<{ value: string; start: number; end: number } | null>(null);
  const stickies = useStickies();
  const [backBox, setBackBox] = useState<Rect | null>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;

    // After a failed save, read the database again so the board shows what is stored.
    const resync = async <T,>(work: Promise<T>): Promise<T> => {
      try {
        return await work;
      } catch (error) {
        sceneRef.current?.setStickies(await listStickies());
        throw error;
      }
    };
    const callbacks: HiveCallbacks = {
      onCreate: (cell) => resync(addSticky(cell.q, cell.r)),
      onMove: (id, cell) => resync(moveSticky(id, cell.q, cell.r)),
      onDelete: (id) => resync(deleteSticky(id)),
      onLayout: ({ back }) => {
        setBackBox(back);
      },
      // Runs inside pointerup. For touch, the focus waits for touchend (see onTouchEnd below).
      onFocus: (id) => {
        focusedIdRef.current = id;
        const editor = editorRef.current;
        if (editor) {
          if (id === null) {
            editor.blur();
          } else {
            editor.value = stickiesRef.current.find((st) => st.id === id)?.text ?? '';
            editor.style.pointerEvents = 'auto';
            if (!touching) editor.focus({ preventScroll: true });
          }
        }
        setFocused(id !== null);
      },
    };

    // iOS shows the keyboard for a focus() call made in touchend, but not for one made in pointerup.
    // A focus without the keyboard would also block this one (focus() on the active element does nothing),
    // so during a touch only touchend sets the focus. touchend comes after pointerup in the same tap.
    let touching = false;
    const onTouchStart = () => {
      touching = true;
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length > 0) return;
      touching = false;
      const editor = editorRef.current;
      if (!editor || focusedIdRef.current === null || document.activeElement === editor) return;
      editor.focus({ preventScroll: true });
    };
    const onTouchCancel = (event: TouchEvent) => {
      if (event.touches.length === 0) touching = false;
    };
    // The text and selection before each edit, so an edit that makes too many lines can be undone.
    const editor = editorRef.current;
    const onBeforeInput = () => {
      if (!editor) return;
      beforeEditRef.current = {
        value: editor.value,
        start: editor.selectionStart,
        end: editor.selectionEnd,
      };
    };
    editor?.addEventListener('beforeinput', onBeforeInput);

    board.addEventListener('touchstart', onTouchStart);
    board.addEventListener('touchend', onTouchEnd);
    board.addEventListener('touchcancel', onTouchCancel);

    const scene = new HiveScene(board, hiveConfig, callbacks);
    sceneRef.current = scene;
    scene.setEditor(editorRef.current);
    scene.init().catch((error: unknown) => {
      console.error('Could not start the hive renderer', error);
    });
    return () => {
      editor?.removeEventListener('beforeinput', onBeforeInput);
      board.removeEventListener('touchstart', onTouchStart);
      board.removeEventListener('touchend', onTouchEnd);
      board.removeEventListener('touchcancel', onTouchCancel);
      scene.destroy();
      sceneRef.current = null;
    };
  }, []);

  // Runs after the effect above, also on mount, so a new scene gets the current stickies.
  useEffect(() => {
    if (!stickies) return;
    stickiesRef.current = stickies;
    sceneRef.current?.setStickies(stickies);
  }, [stickies]);

  return (
    <div ref={boardRef} className={s.board} role="application" aria-label="Hive board">
      {/* Always in the page, so it can take focus inside the tap. The scene moves it onto the focused hex. */}
      <textarea
        ref={editorRef}
        className={s.editor}
        aria-label="Sticky text"
        tabIndex={focused ? 0 : -1}
        onInput={(event) => {
          const editor = event.currentTarget;
          const before = beforeEditRef.current;
          if (before && lineCount(editor) > hiveConfig.focus.input.maxLines) {
            editor.value = before.value;
            editor.setSelectionRange(before.start, before.end);
            return;
          }
          const id = focusedIdRef.current;
          if (id === null) return;
          setStickyText(id, editor.value).catch((error: unknown) => {
            console.error('Could not save sticky text', error);
          });
        }}
        onBlur={(event) => {
          // The keyboard stays open while a sticky is in focus. Only the end of the focus closes it.
          if (focusedIdRef.current !== null) event.currentTarget.focus({ preventScroll: true });
        }}
      />
      {/* While a sticky is in focus, a tap on the back hex ends the focus, so the button is removed. */}
      {backBox && !focused && (
        <button
          type="button"
          className={s.back}
          aria-label="Back"
          style={{
            left: backBox.x,
            top: backBox.y,
            width: backBox.width,
            height: backBox.height,
          }}
          onPointerDown={() => {
            sceneRef.current?.pressBack(true);
          }}
          onPointerUp={() => {
            sceneRef.current?.pressBack(false);
          }}
          onPointerLeave={() => {
            sceneRef.current?.pressBack(false);
          }}
          onPointerCancel={() => {
            sceneRef.current?.pressBack(false);
          }}
          onClick={pop}
        />
      )}
    </div>
  );
}
