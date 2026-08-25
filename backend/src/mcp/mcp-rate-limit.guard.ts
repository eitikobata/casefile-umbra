import { CanActivate, ExecutionContext, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Global daily call budget for the public MCP endpoint - a separate,
 * cheap ioredis connection from the one BullMQ manages internally (no
 * need to share it for a couple of INCR/EXPIRE calls per request).
 *
 * This caps total tool *calls*, not AI provider calls directly - but
 * search_case_evidence calls through to VeritasService, which does burn a
 * Gemini/Groq/OpenRouter request each time. This is the outer guard rail
 * so a demo link getting hammered can't silently eat into the same
 * providers the rest of the app depends on.
 *
 * Same boolean-return contract as McpAuthGuard, for the same reason.
 */
@Injectable()
export class McpRateLimitGuard implements CanActivate, OnModuleDestroy {
  private readonly logger = new Logger(McpRateLimitGuard.name);
  private readonly redis: Redis;
  private readonly dailyLimit: number;

  constructor(private readonly config: ConfigService) {
    this.redis = new Redis({
      host: this.config.get<string>('REDIS_HOST', 'localhost'),
      port: this.config.get<number>('REDIS_PORT', 6379),
      password: this.config.get<string>('REDIS_PASSWORD') || undefined,
    });
    this.dailyLimit = this.config.get<number>('MCP_DAILY_CALL_LIMIT', 200);
  }

  async canActivate(_context: ExecutionContext): Promise<boolean> {
    const today = new Date().toISOString().slice(0, 10);
    const key = `mcp:calls:${today}`;

    const count = await this.redis.incr(key);
    if (count === 1) {
      // First call counted today for this key - give it a TTL a little
      // past 24h so the counter cleans itself up without a separate job.
      await this.redis.expire(key, 60 * 60 * 26);
    }

    if (count > this.dailyLimit) {
      this.logger.warn(`MCP daily call limit (${this.dailyLimit}) exceeded.`);
      return false;
    }

    return true;
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }
}
