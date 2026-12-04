import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { startAutoUpdate } from './app/autoUpdate';
import { requestPersistentStorage } from './db/persist';
import { blockNativeGestures } from './layout/blockNativeGestures';
import { NavigationProvider } from './navigation';
import './styles/global.css';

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
