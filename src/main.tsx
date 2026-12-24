import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StoreProvider } from './store';
import { UIProvider } from './ui';
import { LobbyProvider } from './lobby';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <UIProvider>
        <LobbyProvider>
          <App />
        </LobbyProvider>
      </UIProvider>
    </StoreProvider>
  </StrictMode>,
);
