import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';

import { PrismaModule } from './prisma/prisma.module';
import { GeminiModule } from './gemini/gemini.module';
import { AiRouterModule } from './ai-router/ai-router.module';
import { AudioStorageModule } from './audio-storage/audio-storage.module';
import { CasesModule } from './cases/cases.module';
import { EvidenceModule } from './evidence/evidence.module';
import { GenerationModule } from './generation/generation.module';
import { EchoModule } from './echo/echo.module';
import { IndexingModule } from './indexing/indexing.module';
import { VeritasModule } from './veritas/veritas.module';
import { EventsModule } from './events/events.module';
import { CleanupModule } from './cleanup/cleanup.module';
import { McpModule } from './mcp/mcp.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: Number(process.env.REDIS_PORT) || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
      },
    }),
    PrismaModule,
    GeminiModule,
    AiRouterModule,
    AudioStorageModule,
    EventsModule,
    CasesModule,
    EvidenceModule,
    GenerationModule,
    EchoModule,
    IndexingModule,
    VeritasModule,
    CleanupModule,
    McpModule,
  ],
})
export class AppModule {}
