import { Logger } from '@nestjs/common';
import { ProviderStateService } from './provider-state.service';

describe('ProviderStateService', () => {
  let service: ProviderStateService;

  beforeEach(() => {
    service = new ProviderStateService();
  });

  it('reports a provider available by default, with no prior markUnavailable call', () => {
    expect(service.isAvailable('groq')).toBe(true);
  });

  it('reports a provider unavailable right after marking it', () => {
    service.markUnavailable('groq', 60_000, 'generateText');
    expect(service.isAvailable('groq')).toBe(false);
  });

  it('logs the exact provider, converted seconds, and context when marking unavailable', () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    service.markUnavailable('groq', 60_000, 'generateText');

    expect(warnSpy).toHaveBeenCalledWith('groq marked unavailable for 60s (generateText)');
    warnSpy.mockRestore();
  });

  it('does not affect the availability of a different provider', () => {
    service.markUnavailable('groq', 60_000, 'generateText');
    expect(service.isAvailable('openrouter')).toBe(true);
  });

  it('becomes available again once the cooldown window has fully elapsed', () => {
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now);

    service.markUnavailable('groq', 1_000, 'generateText');
    expect(service.isAvailable('groq')).toBe(false);

    jest.spyOn(Date, 'now').mockReturnValue(now + 1_000);
    expect(service.isAvailable('groq')).toBe(true);

    jest.restoreAllMocks();
  });

  it('is still unavailable one millisecond before the cooldown elapses (boundary check)', () => {
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now);

    service.markUnavailable('groq', 1_000, 'generateText');

    jest.spyOn(Date, 'now').mockReturnValue(now + 999);
    expect(service.isAvailable('groq')).toBe(false);

    jest.restoreAllMocks();
  });

  it('marking a provider unavailable again extends the cooldown from the new call', () => {
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now);
    service.markUnavailable('groq', 1_000, 'first failure');

    jest.spyOn(Date, 'now').mockReturnValue(now + 500);
    service.markUnavailable('groq', 1_000, 'second failure');

    jest.spyOn(Date, 'now').mockReturnValue(now + 1_000);
    // still within the SECOND cooldown window (500 + 1000 = 1500), even
    // though the first window alone would have expired by now
    expect(service.isAvailable('groq')).toBe(false);

    jest.restoreAllMocks();
  });
});
