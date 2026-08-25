import { Global, Module } from '@nestjs/common';
import { AiRouterService } from './ai-router.service';
import { GroqService } from './groq.service';
import { OpenRouterService } from './openrouter.service';
import { ProviderStateService } from './provider-state.service';

// GeminiService and PrismaService are injected into AiRouterService without
// being imported here - GeminiModule and PrismaModule are both @Global and
// already imported once in AppModule, which is enough for Nest to make
// their exports available app-wide.
@Global()
@Module({
  providers: [AiRouterService, GroqService, OpenRouterService, ProviderStateService],
  exports: [AiRouterService],
})
export class AiRouterModule {}
