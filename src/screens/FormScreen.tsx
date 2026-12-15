import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { addNote } from 'src/db/db';
import { useNotes } from 'src/db/useNotes';
import { NavBar } from 'src/screens/NavBar';
import s from 'src/screens/Screen.module.css';

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });

export function FormScreen() {
  const { notes, error: readError } = useNotes();
  const [text, setText] = useState('');
  const contentRef = useRef<HTMLElement>(null);

  // Show the newest note, which is last.
  const count = notes?.length ?? 0;
  useEffect(() => {
    const el = contentRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  const [saveError, setSaveError] = useState(false);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    if (value === '') return;
    addNote(value).then(
      () => {
        // Clear only the text that was saved. The user may have typed more meanwhile.
        setText((current) => (current.trim() === value ? '' : current));
        setSaveError(false);
      },
      (error: unknown) => {
        console.error('Could not save note', error);
        setSaveError(true);
      },
    );
  };

  return (
    <div className={s.screen}>
      <NavBar title="New note" back />
      <main ref={contentRef} className={`${s.content ?? ''} ${s.hasFooter ?? ''}`}>
        {readError ? (
          <p className={s.empty} role="alert">
            Could not load notes.
          </p>
        ) : notes === undefined ? null : notes.length === 0 ? (
          <p className={s.empty}>No notes yet.</p>
        ) : (
          <ul className={s.group} aria-label="Saved notes">
            {notes.map((note) => (
              <li key={note.id} className={s.note}>
                {note.text}
                <span className={s.noteTime}>{timeFormat.format(note.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </main>
      <footer className={s.footer}>
        {saveError && (
          <p className={s.error} role="alert">
            Could not save the note. Try again.
          </p>
        )}
        <form className={s.composer} onSubmit={onSubmit}>
          <input
            className={s.input}
            aria-label="Note"
            placeholder="Note"
            enterKeyHint="done"
            autoComplete="off"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
          {/* Keep focus in the field. Otherwise the keyboard closes, the layout moves and iOS loses the tap. */}
          <button
            type="submit"
            className={s.save}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
          >
            Save
          </button>
        </form>
      </footer>
    </div>
  );
}
