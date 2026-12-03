const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = rawApiUrl ? `${rawApiUrl}/api` : '/api';
export const SOCKET_URL = rawApiUrl || (typeof window !== 'undefined' ? window.location.origin : '');
