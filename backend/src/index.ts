import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import fs from 'fs';
import path from 'path';
import { Server } from 'socket.io';

import { config } from './config';
import { errorHandler } from './middleware/errorHandler';
import { authMiddleware } from './middleware/auth';
import { auditMiddleware } from './middleware/audit';
import { apiRoutes } from './routes';
import { initializeSocket } from './services/socket';
import { defaultPropertyMiddleware } from './services/property';

const app = express();
const httpServer = createServer(app);

// Behind a hosting proxy (Render, Railway, etc.) so rate limits and secure cookies see the real client.
if (config.env === 'production') app.set('trust proxy', 1);

export const io = new Server(httpServer, {
  cors: {
    origin: config.frontendUrl,
    credentials: true,
  },
});

initializeSocket(io);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://images.unsplash.com', 'https://res.cloudinary.com'],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
    },
  },
}));
app.use(cors({
  origin: config.frontendUrl,
  credentials: true,
}));
// Keep the raw body so payment-gateway webhooks can verify their HMAC signatures.
app.use(express.json({
  limit: '10mb',
  verify: (req, _res, buf) => { (req as any).rawBody = buf; },
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser(config.cookie.secret));

// General API limiter: staff dashboards fire many parallel requests, so this is generous.
const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(config.apiPrefix, limiter);

// Strict limiter for credential and public-submission endpoints (brute force / spam).
const sensitiveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(`${config.apiPrefix}/auth/login`, sensitiveLimiter);
app.use(`${config.apiPrefix}/auth/forgot-password`, sensitiveLimiter);
app.use(`${config.apiPrefix}/auth/reset-password`, sensitiveLimiter);
app.post(`${config.apiPrefix}/inquiries`, sensitiveLimiter);

app.use(auditMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use(config.apiPrefix, defaultPropertyMiddleware, apiRoutes);

// Single-service deployments: serve the built website from the same origin as the API,
// so auth cookies are first-party in every browser.
const webRoot = path.resolve(process.cwd(), process.env.WEB_DIST_DIR || '../frontend/dist');
if (fs.existsSync(path.join(webRoot, 'index.html'))) {
  app.use(express.static(webRoot, { index: false, maxAge: '1h', setHeaders: (res, file) => {
    if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } }));
  app.get(/^(?!\/api\/|\/socket\.io\/|\/health$).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(webRoot, 'index.html'));
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(errorHandler);

httpServer.listen(config.port, () => {
  console.log(`Server running on port ${config.port} in ${config.env} mode`);
});

export default app;