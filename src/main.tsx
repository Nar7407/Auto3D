import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installDesktopFileInputInterceptor } from './services/desktopBridge';

installDesktopFileInputInterceptor();

createRoot(document.getElementById('root')!).render(<App />);
