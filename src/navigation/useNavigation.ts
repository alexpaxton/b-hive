import { useContext } from 'react';
import { NavigationContext, type Navigation } from 'src/navigation/context';

export function useNavigation(): Navigation {
  const nav = useContext(NavigationContext);
  if (!nav) throw new Error('useNavigation must be used inside NavigationProvider');
  return nav;
}
