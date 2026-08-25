import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
// See case-tools.service.ts for why this is a deep import.
import type { HttpRequest } from '@rekog/mcp-nest/dist/mcp';

/**
 * Shared-secret auth for the public MCP endpoint - same shape as
 * ADMIN_CLEANUP_TOKEN elsewhere in this app. Not OAuth, not per-user by
 * design: every tool here is read-only over synthetic demo data, so a
 * shared token is enough to keep the endpoint off the open internet
 * without standing up a real auth server for a portfolio project.
 *
 * v1.9.11 of @rekog/mcp-nest mounts tools as plain HTTP routes (no
 * NestJS microservices transport, unlike the 2.x Strategy API this was
 * first written against), so this is a completely ordinary NestJS guard:
 * switchToHttp(), nothing RPC-specific.
 *
 * Returns a boolean rather than throwing - deliberately not raising a
 * custom exception here, since it's not confirmed how a thrown error
 * surfaces through this library's tool response envelope. A boolean
 * false is guaranteed well-defined regardless of that internal plumbing.
 */
@Injectable()
export class McpAuthGuard implements CanActivate {
  private readonly logger = new Logger(McpAuthGuard.name);

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('MCP_ACCESS_TOKEN');

    if (!expected) {
      // Fail closed: an unconfigured token means nobody gets in, not
      // everybody - same "fail closed, not open" stance as CleanupController.
      this.logger.warn('MCP_ACCESS_TOKEN is not configured - rejecting all MCP requests.');
      return false;
    }

    const request = context.switchToHttp().getRequest<HttpRequest>();
    const header = request.headers['authorization'];
    const raw = Array.isArray(header) ? header[0] : header;
    const provided = raw?.replace(/^Bearer\s+/i, '');

    return provided === expected;
  }
}
