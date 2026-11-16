import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initBackend, type ApiMode } from '@/api';
import { App } from './App';
import './index.css';

const root = createRoot(document.getElementById('root')!);
const render = (mode: ApiMode) =>
  root.render(
    <StrictMode>
      <App apiMode={mode} />
    </StrictMode>,
  );

const start = initBackend();
// Demo-only builds wait for the demo transport; otherwise the first screen is drawn immediately.
if (start.mode === 'live') render('live');
start.fallback.then((mode) => {
  if (mode !== start.mode || mode === 'demo') render(mode);
});
