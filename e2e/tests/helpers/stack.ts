// Addresses of the Docker Compose stack (docker-compose.e2e.yml).
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8000';
export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';

// The SPA keeps its refresh token here (frontend/src/api/refreshTokenStorage.ts).
export const REFRESH_TOKEN_STORAGE_KEY = 'fc-refresh-token';

// Not a secret: it only exists in the throw-away test stack.
export const TEST_PASSWORD = 'E2e-password-123';
