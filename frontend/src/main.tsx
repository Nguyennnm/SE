import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { InventoryPage } from './components/inventory/InventoryPage';
import { inventoryBase } from './components/inventory/InventorySection';
import './search.css';
import './discovery.css';

const path = window.location.pathname;
const inventoryPage = path === inventoryBase || path.startsWith(`${inventoryBase}/`);
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{inventoryPage ? <InventoryPage path={path} /> : <App />}</React.StrictMode>,
);
