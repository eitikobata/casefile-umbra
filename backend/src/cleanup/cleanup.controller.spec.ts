import { ForbiddenException } from '@nestjs/common';
import { CleanupController } from './cleanup.controller';
import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';

function configWith(token: string | undefined): ConfigService {
  return {
    get: (key: string) => (key === 'ADMIN_CLEANUP_TOKEN' ? token : undefined),
  } as unknown as ConfigService;
}

describe('CleanupController', () => {
  let queue: jest.Mocked<Pick<Queue, 'add'>>;

  beforeEach(() => {
    queue = { add: jest.fn().mockResolvedValue(undefined) };
  });

  it('queues a sweep job when the token matches exactly', async () => {
    const controller = new CleanupController(queue as unknown as Queue, configWith('secret-token'));

    const result = await controller.trigger('secret-token');

    expect(queue.add).toHaveBeenCalledWith('sweep', {});
    expect(result).toEqual({ queued: true });
  });

  it('rejects with ForbiddenException when the token does not match', async () => {
    const controller = new CleanupController(queue as unknown as Queue, configWith('secret-token'));

    await expect(controller.trigger('wrong-token')).rejects.toBeInstanceOf(ForbiddenException);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('rejects with ForbiddenException when no token is configured at all (fail closed, not open)', async () => {
    const controller = new CleanupController(queue as unknown as Queue, configWith(undefined));

    await expect(controller.trigger('anything')).rejects.toBeInstanceOf(ForbiddenException);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('rejects with ForbiddenException when no token is configured and none is supplied either', async () => {
    const controller = new CleanupController(queue as unknown as Queue, configWith(undefined));

    await expect(controller.trigger(undefined as unknown as string)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('carries the exact expected message on the ForbiddenException', async () => {
    const controller = new CleanupController(queue as unknown as Queue, configWith('secret-token'));

    await expect(controller.trigger('wrong')).rejects.toThrow('Invalid or missing cleanup token.');
  });
});
