import 'reflect-metadata';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

dotenv.config({ path: resolve(__dirname, '../../../.env') });

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: true });

  // Allow larger payloads for batch ZK proof bundles (32-bit OR-proofs)
  const expressApp = app.getHttpAdapter().getInstance();
  const express = require('express');
  expressApp.use(express.json({ limit: '15mb' }));

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`[ENVEL API] Modular Monolith listening on http://localhost:${port}/api`);
}

bootstrap().catch((err) => {
  console.error('[ENVEL API] Fatal startup error:', err);
  process.exit(1);
});
