import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { DEMO_MODE } from './lib/env';
import { startRemoteSync } from './lib/remote';

if (!DEMO_MODE) startRemoteSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
