// Re-export the shared API client (../../src/lib/api.ts) so SPA routes that import
// from '../lib/api' keep working. Single source of truth for both front-ends.
export { apiFetch } from '@/lib/api';
