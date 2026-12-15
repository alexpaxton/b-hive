import { ScreenTransition } from 'src/gestures';
import { useKeyboardViewport } from 'src/layout/useKeyboardViewport';
import { screenKey, topScreen, useNavigation, type Screen } from 'src/navigation';
import { HiveScreen } from 'src/hive/HiveScreen';
import { DetailScreen } from 'src/screens/DetailScreen';
import { FormScreen } from 'src/screens/FormScreen';
import { ListScreen } from 'src/screens/ListScreen';
import s from 'src/app/App.module.css';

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
