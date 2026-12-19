import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StartupScreen } from './components/StartupScreen';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartupScreen>
      <App />
    </StartupScreen>
  </StrictMode>,
);
