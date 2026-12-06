import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PlatformAuthProvider } from './context/PlatformAuthContext.jsx';
import App from './App.jsx';
import './styles/global.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PlatformAuthProvider>
      <App />
    </PlatformAuthProvider>
  </StrictMode>,
);
