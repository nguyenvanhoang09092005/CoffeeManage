import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { parseWebEnv } from './config/env';

const env = parseWebEnv(import.meta.env);
const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App appEnv={env.appEnv} />
  </StrictMode>,
);
