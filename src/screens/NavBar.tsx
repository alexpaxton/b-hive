import type { ReactNode } from 'react';
import { useNavigation } from 'src/navigation';
import s from 'src/screens/Screen.module.css';

interface NavBarProps {
  title: string;
  back?: boolean;
  trailing?: ReactNode;
}

/** iOS style header: a bar with buttons, then a large title. */
export function NavBar({ title, back = false, trailing }: NavBarProps) {
  const { pop } = useNavigation();
  return (
    <header className={s.header}>
      <div className={s.navBar}>
        {back ? (
          <button type="button" className={s.barButton} onClick={pop}>
            <span className={s.chevron} aria-hidden="true">
              ‹
            </span>
            Back
          </button>
        ) : (
          <span className={s.spacer} />
        )}
        {trailing}
      </div>
      <h1 className={s.title}>{title}</h1>
    </header>
  );
}
