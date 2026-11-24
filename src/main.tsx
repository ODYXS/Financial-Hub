// App entry: loads the design kit CSS, then the site layers (tokens, buttons, shell) so they win, and mounts React.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './kit/design.css';
import './theme/site.css';
import './theme/buttons.css';
import './theme/shell.css';
import './theme/popover.css';
import { App } from './app/App';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
