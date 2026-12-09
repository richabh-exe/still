import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/instrument-sans/wdth.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource-variable/teko/index.css';
import '@fontsource/tiro-devanagari-hindi/400.css';
import '@fontsource-variable/noto-sans-devanagari/index.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/scenes.css';
import './styles/browse.css';
import App from './App';

// Installable on the tablet: offline app shell (production web builds only;
// the Windows app ships its files inside the exe).
if (import.meta.env.PROD && !__STILL_DESKTOP__ && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
