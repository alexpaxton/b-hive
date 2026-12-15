import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from 'src/app/App';
import { startAutoUpdate } from 'src/app/autoUpdate';
import { requestPersistentStorage } from 'src/db/persist';
import { blockNativeGestures } from 'src/layout/blockNativeGestures';
import { NavigationProvider } from 'src/navigation';
import 'src/styles/global.css';

startAutoUpdate();
blockNativeGestures();
void requestPersistentStorage();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <NavigationProvider>
      <App />
    </NavigationProvider>
  </StrictMode>,
);
