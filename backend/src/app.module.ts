import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { DrizzleModule } from '@nestjs/drizzle';
import { MailModule } from '@nestjs/mail';
import { createObserveModule } from '@nestjs/observe';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { BandsModule } from './bands/bands.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { appUrl } from './common/app-url.js';
import { frontendOrigins } from './common/frontend-origins.js';
import { relations } from './db/schema.js';
import { createMailOptions } from './mail/mail.config.js';
import { SetlistsModule } from './setlists/setlists.module.js';
import { SongsModule } from './songs/songs.module.js';
import { WritersModule } from './writers/writers.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'backend',
    }),
    ConfigModule.forRoot({ isGlobal: true }),
    DrizzleModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        drizzle,
        connection: config.getOrThrow<string>('DATABASE_URL'),
        relations,
      }),
    }),
    MailModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: createMailOptions,
    }),
    // Every route requires a signed-in user unless marked @Public().
    AuthenticationModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        session: {
          absoluteTtl: '30d',
          idleTtl: '7d',
          trustedOrigins: frontendOrigins(config),
          metadata: (request) => ({
            userAgent: request.headers['user-agent'],
            ip: request.ip,
          }),
        },
        // The page a verification link opens.
        emailVerification: { url: `${appUrl(config)}/verify-email` },
        // The page a password reset link opens.
        passwordReset: { url: `${appUrl(config)}/reset-password`, ttl: '1h' },
      }),
    }),
    // Default: 100 requests/minute per IP. Auth routes set stricter limits.
    ThrottlerModule.forRoot([{ name: 'default', ttl: minutes(1), limit: 100 }]),
    AuthModule,
    BandsModule,
    SongsModule,
    SetlistsModule,
    WritersModule,
    CatalogModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
