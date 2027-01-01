import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import './styles/shell.css';
import './styles/work.css';
import { noticeDrags } from './dragged.ts';
import { learnWords } from './language.ts';
import { loadOrTryAgain } from './load-app.ts';
import { listenForInstallPrompt } from './phone.ts';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

noticeDrags();
listenForInstallPrompt();
await learnWords();
const { App } = await loadOrTryAgain(() => import('./App.tsx')).catch((error: unknown) => {
  root.textContent = 'ypuf didn’t load. Wait a minute, then reload the page.';
  throw error;
});

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
