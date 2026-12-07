import { ScreenTransition } from '../gestures';
import { useKeyboardViewport } from '../layout/useKeyboardViewport';
import { screenKey, topScreen, useNavigation, type Screen } from '../navigation';
import { HiveScreen } from '../hive/HiveScreen';
import { DetailScreen } from '../screens/DetailScreen';
import { FormScreen } from '../screens/FormScreen';
import { ListScreen } from '../screens/ListScreen';
import s from './App.module.css';

function renderScreen(screen: Screen) {
  switch (screen.name) {
    case 'list':
      return <ListScreen />;
    case 'detail':
      return <DetailScreen itemId={screen.itemId} />;
    case 'form':
      return <FormScreen />;
    case 'hive':
      return <HiveScreen />;
  }
}

export function App() {
  useKeyboardViewport();
  const { stack, direction } = useNavigation();
  return (
    <>
      <div className={s.frame}>
        <ScreenTransition screenKey={screenKey(stack)} direction={direction} className={s.screen}>
          {renderScreen(topScreen(stack))}
        </ScreenTransition>
      </div>
      <div className={s.rotate} role="alert">
        Rotate your phone
      </div>
    </>
  );
}
