import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/companion.css';
import { MobileCompanionApp } from './MobileCompanionApp';

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.protocol !== 'chrome-extension:'
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MobileCompanionApp />
  </StrictMode>,
);
