import React from 'react';
import { createRoot } from 'react-dom/client';
import Root from './Root';
import './search.css';
import './discovery.css';
import './components/account/account.css';

createRoot(document.getElementById('root')!).render(<React.StrictMode><Root /></React.StrictMode>);
