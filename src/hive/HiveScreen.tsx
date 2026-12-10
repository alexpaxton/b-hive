import { useEffect, useRef, useState } from 'react';
import { addSticky, deleteSticky, listStickies, moveSticky } from 'src/db/db';
import { useStickies } from 'src/db/useStickies';
import { useNavigation } from 'src/navigation';
import { hiveConfig } from 'src/hive/config';
import type { Rect } from 'src/hive/grid';
import s from 'src/hive/Hive.module.css';
import { HiveScene, type HiveCallbacks } from 'src/hive/HiveScene';

export function HiveScreen() {
  const { pop } = useNavigation();
  const boardRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HiveScene | null>(null);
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
      onFocus: setFocused,
    };

    const scene = new HiveScene(board, hiveConfig, callbacks);
    sceneRef.current = scene;
    scene.init().catch((error: unknown) => {
      console.error('Could not start the hive renderer', error);
    });
    return () => {
      scene.destroy();
      sceneRef.current = null;
    };
  }, []);

  // Runs after the effect above, also on mount, so a new scene gets the current stickies.
  useEffect(() => {
    if (stickies) sceneRef.current?.setStickies(stickies);
  }, [stickies]);

  return (
    <div ref={boardRef} className={s.board} role="application" aria-label="Hive board">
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
