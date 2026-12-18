import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createSupabaseAuthClient } from './auth/supabase-auth-client';
import { PwaRegistration } from './components/PwaRegistration';
import { parseWebEnv } from './config/env';
import './styles/globals.css';

const env = parseWebEnv(import.meta.env);
const authClient = createSupabaseAuthClient(env.supabaseUrl, env.supabaseAnonKey);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App appEnv={env.appEnv} authClient={authClient} />
    <PwaRegistration />
  </StrictMode>,
);
