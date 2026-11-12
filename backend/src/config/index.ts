import dotenv from 'dotenv';
import { createHmac } from 'crypto';
dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Secrets must never fall back to a value published in the source code in production.
 * When one is not configured, derive it from the (secret) database URL so a demo
 * deployment works without extra setup; set JWT_SECRET etc. explicitly for real use.
 */
function secret(name: string, devDefault: string): string {
  const value = process.env[name];
  if (value) return value;
  if (!isProduction) return devDefault;
  const seed = process.env.DATABASE_URL;
  if (!seed) throw new Error(`${name} must be set in production`);
  return createHmac('sha256', seed).update(`grand-resort:${name}`).digest('hex');
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3001', 10),
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  frontendUrl: process.env.FRONTEND_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173',

  jwt: {
    secret: secret('JWT_SECRET', 'dev-jwt-secret'),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshSecret: secret('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },

  cookie: {
    secret: secret('COOKIE_SECRET', 'dev-cookie-secret'),
    // Unset means a host-only cookie for whatever domain serves the app.
    domain: process.env.COOKIE_DOMAIN || undefined,
    // The site and API share one origin, so Lax is enough and blocks cross-site request forgery.
    sameSite: (process.env.COOKIE_SAMESITE as 'lax' | 'strict' | 'none' | undefined) || 'lax',
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  email: {
    sendgridApiKey: process.env.SENDGRID_API_KEY,
    fromEmail: process.env.SENDGRID_FROM_EMAIL || 'noreply@hotel.com',
    fromName: process.env.SENDGRID_FROM_NAME || 'Hotel Management',
  },

  sms: {
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID,
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN,
    twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER,
  },

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },

  paymongo: {
    secretKey: process.env.PAYMONGO_SECRET_KEY,
    publicKey: process.env.PAYMONGO_PUBLIC_KEY,
    webhookSecret: process.env.PAYMONGO_WEBHOOK_SECRET,
  },

  ota: {
    bookingCom: {
      username: process.env.BOOKING_COM_USERNAME,
      password: process.env.BOOKING_COM_PASSWORD,
    },
    agoda: {
      apiKey: process.env.AGODA_API_KEY,
      hotelId: process.env.AGODA_HOTEL_ID,
    },
  },

  business: {
    defaultTimezone: process.env.DEFAULT_TIMEZONE || 'Asia/Manila',
    defaultCurrency: process.env.DEFAULT_CURRENCY || 'PHP',
    defaultCheckInTime: process.env.DEFAULT_CHECK_IN_TIME || '14:00',
    defaultCheckOutTime: process.env.DEFAULT_CHECK_OUT_TIME || '12:00',
  },

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '2000', 10),
  },

  upload: {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '10485760', 10),
    uploadDir: process.env.UPLOAD_DIR || './uploads',
  },

  logging: {
    level: process.env.LOG_LEVEL || 'info',
  },
};