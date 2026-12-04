/**
 * frontend/src/config.ts
 * Centralized API configuration
 */

const isLocalHost =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

export const API_URL = isLocalHost
  ? `http://${window.location.hostname.includes(':') ? `[${window.location.hostname}]` : window.location.hostname}:5000`
  : import.meta.env.VITE_API_URL || 'https://zero-hunger-2-kwfn.onrender.com';
