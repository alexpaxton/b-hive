import { NavBar } from './NavBar';
import { ITEM_COUNT } from './ListScreen';
import s from './Screen.module.css';

export function DetailScreen({ itemId }: { itemId: number }) {
  // A saved screen stack can point to an item that no longer exists.
  const exists = itemId >= 1 && itemId <= ITEM_COUNT;
  const title = exists ? `Item ${String(itemId)}` : 'Not found';
  return (
    <div className={s.screen}>
      <NavBar title={title} back />
      <main className={s.content}>
        <p className={s.bodyText}>{exists ? `This is ${title}.` : 'This item does not exist.'}</p>
      </main>
    </div>
  );
}
