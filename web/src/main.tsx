import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './styles/tokens.css';
import './styles/components.css';
import './styles/panels.css';
import './styles/app.css';
// After app.css so trace rules win over the shared .stack layout at equal specificity.
import './styles/trace.css';
import './styles/state-map.css';
import './styles/motion.css';

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Root element #root is missing');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
