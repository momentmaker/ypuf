import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import './styles/shell.css';
import './styles/work.css';
import { learnWords } from './language.ts';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

await learnWords();
const { App } = await import('./App.tsx');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
