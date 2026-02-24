export const API_CONFIG = {
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:1337/api',
  timeout: 10000,
} as const;
