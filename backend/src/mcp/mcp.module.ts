import { Module } from '@nestjs/common';
// See case-tools.service.ts for why this is a deep import instead of
// `@rekog/mcp-nest` directly.
import { McpModule as McpNestModule } from '@rekog/mcp-nest/dist/mcp';
import { VeritasModule } from '../veritas/veritas.module';
import { CaseToolsService } from './case-tools.service';
import { McpAuthGuard } from './mcp-auth.guard';
import { McpRateLimitGuard } from './mcp-rate-limit.guard';

@Module({
  imports: [
    VeritasModule,
    // Streamable HTTP only (the library's default) - this server is meant
    // to be hit remotely over the VPS, not run locally per-client, which
    // is why auth + rate limiting matter here at all. Guards apply to
    // every tool registered in this module.
    McpNestModule.forRoot({
      name: 'umbra-archive',
      version: '1.0.0',
      guards: [McpAuthGuard, McpRateLimitGuard],
    }),
  ],
  // CaseToolsService must live in the SAME module that calls forRoot() -
  // that's how this library's tool discovery finds it.
  providers: [CaseToolsService, McpAuthGuard, McpRateLimitGuard],
})
export class McpModule {}
