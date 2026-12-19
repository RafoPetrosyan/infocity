import { config as dotenvConfig } from 'dotenv';
dotenvConfig({ path: '.env' });

export const DOMAIN_URL = process.env.DOMAIN_URL;
export const GOOGLE_CLOUD_BUCKET_NAME = process.env.GOOGLE_CLOUD_BUCKET_NAME;
export const GOOGLE_CLOUD_BASE_URL = GOOGLE_CLOUD_BUCKET_NAME
  ? `https://storage.googleapis.com/${GOOGLE_CLOUD_BUCKET_NAME}`
  : '';

// JWT token expiration times
export const ACCESS_TOKEN_EXPIRATION = '3d';
export const REFRESH_TOKEN_EXPIRATION = '15d';
export const VERIFICATION_TOKEN_EXPIRATION = '12h';
export const VERIFICATION_CODE_EXPIRATION_MS = 5 * 60 * 1000;
export const JWT_DEFAULT_EXPIRATION = '15m';
// Time to set a new password after the reset code has been accepted
export const PASSWORD_RESET_WINDOW_MS = 15 * 60 * 1000;
