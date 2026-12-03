import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initBackend } from '@/api';
import { App } from './App';
import './index.css';

initBackend().then((mode) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App apiMode={mode} />
    </StrictMode>,
  );
});
