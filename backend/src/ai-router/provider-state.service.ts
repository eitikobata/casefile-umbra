import { Injectable, Logger } from '@nestjs/common';

/**
 * In-memory circuit breaker state - good enough for one backend process,
 * which is all this project runs. Would need Redis-backed state to stay
 * correct across multiple replicas; not a concern at this scale.
 *
 * Cooldown is a blunt instrument on purpose: RPM limits recover within the
 * window anyway, and RPD (daily) limits just keep failing until Google/Groq's
 * own clock resets them - the cooldown mainly exists so a burst of requests
 * right after a 429 doesn't hammer the same exhausted provider on every
 * single call.
 */
@Injectable()
export class ProviderStateService {
  private readonly logger = new Logger(ProviderStateService.name);
  private readonly blockedUntil = new Map<string, number>();

  isAvailable(provider: string): boolean {
    const until = this.blockedUntil.get(provider);
    return !until || Date.now() >= until;
  }

  markUnavailable(provider: string, cooldownMs: number, context: string): void {
    this.blockedUntil.set(provider, Date.now() + cooldownMs);
    this.logger.warn(`${provider} marked unavailable for ${Math.round(cooldownMs / 1000)}s (${context})`);
  }
}
