import 'reflect-metadata';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

dotenv.config({ path: resolve(__dirname, '../../../.env') });

async function bootstrap() {
  // Validate critical secrets early in production
  if (process.env.NODE_ENV === 'production') {
    const required = ['DATABASE_URL', 'KMS_MASTER_KEY', 'JWT_SECRET'];
    const missing = required.filter((k) => !process.env[k]);
    if (missing.length > 0) {
      console.error(`[ENVEL API] Missing required env vars in production: ${missing.join(', ')}`);
      process.exit(1);
    }
  }

  const app = await NestFactory.create(AppModule, { bodyParser: true });

  // Graceful shutdown for Docker / Kubernetes SIGTERM & SIGINT
  app.enableShutdownHooks();

  const expressApp = app.getHttpAdapter().getInstance();
  const express = require('express');
  expressApp.use(express.json({ limit: '15mb' }));

  // Lightweight security headers (zero extra dependencies)
  expressApp.use((_req: any, res: any, next: any) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  app.setGlobalPrefix('api');

  const configuredOrigins = (process.env.WEB_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: configuredOrigins.length > 0 ? configuredOrigins : true,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  const port = Number(process.env.API_PORT || process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`[ENVEL API] Modular Monolith listening on http://0.0.0.0:${port}/api (env=${process.env.NODE_ENV || 'development'})`);
}

bootstrap().catch((err) => {
  console.error('[ENVEL API] Fatal startup error:', err);
  process.exit(1);
});
