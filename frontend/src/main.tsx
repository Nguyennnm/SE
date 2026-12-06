import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { CatalogAdminPage } from './components/catalog-admin/CatalogAdminPage';
import { catalogAdminPath } from './components/catalog-admin/CatalogSection';
import './search.css';
import './discovery.css';

const path = window.location.pathname;
const catalogAdmin = path === catalogAdminPath || path.startsWith(`${catalogAdminPath}/`);
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{catalogAdmin ? <CatalogAdminPage path={path} /> : <App />}</React.StrictMode>,
);
