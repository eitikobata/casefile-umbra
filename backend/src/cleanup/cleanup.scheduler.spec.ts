import { Logger } from '@nestjs/common';
import { CleanupScheduler } from './cleanup.scheduler';
import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';

function configWith(overrides: Record<string, string>): ConfigService {
  return {
    get: (key: string, defaultValue?: string) =>
      key === 'CLEANUP_ENABLED' ? (overrides[key] ?? defaultValue) : undefined,
  } as unknown as ConfigService;
}

describe('CleanupScheduler', () => {
  let queue: jest.Mocked<Pick<Queue, 'add'>>;

  beforeEach(() => {
    queue = { add: jest.fn().mockResolvedValue(undefined) };
  });

  it('schedules the repeatable sweep job with the exact daily-4am pattern and a stable jobId', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const scheduler = new CleanupScheduler(queue as unknown as Queue, configWith({}));

    await scheduler.onModuleInit();

    expect(queue.add).toHaveBeenCalledWith(
      'sweep',
      {},
      { repeat: { pattern: '0 4 * * *' }, jobId: 'daily-cleanup-sweep' },
    );
    expect(logSpy).toHaveBeenCalledWith('Cleanup sweep scheduled: daily at 04:00 server time.');
    logSpy.mockRestore();
  });

  it('is enabled by default when CLEANUP_ENABLED is not set at all', async () => {
    const scheduler = new CleanupScheduler(queue as unknown as Queue, configWith({}));

    await scheduler.onModuleInit();

    expect(queue.add).toHaveBeenCalled();
  });

  it('is enabled when CLEANUP_ENABLED is explicitly "true"', async () => {
    const scheduler = new CleanupScheduler(queue as unknown as Queue, configWith({ CLEANUP_ENABLED: 'true' }));

    await scheduler.onModuleInit();

    expect(queue.add).toHaveBeenCalled();
  });

  it('does not schedule anything and logs a warning when CLEANUP_ENABLED is exactly "false"', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const scheduler = new CleanupScheduler(queue as unknown as Queue, configWith({ CLEANUP_ENABLED: 'false' }));

    await scheduler.onModuleInit();

    expect(queue.add).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith('Cleanup sweep disabled via CLEANUP_ENABLED=false.');
    warnSpy.mockRestore();
  });

  it('treats any value other than the literal string "false" as enabled', async () => {
    const scheduler = new CleanupScheduler(queue as unknown as Queue, configWith({ CLEANUP_ENABLED: 'no' }));

    await scheduler.onModuleInit();

    expect(queue.add).toHaveBeenCalled();
  });
});
