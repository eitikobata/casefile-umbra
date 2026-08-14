'use client';

/**
 * Analyzes an audio clip's RMS energy in the browser (Web Audio API) to find
 * its real transient peaks - the actual "clacks"/beats in the clip - instead
 * of guessing a fixed interval per file. Any component that wants a visual
 * effect synced to a sound effect should go through this, not hardcode
 * timestamps: drop a new file in /public/sounds and it just works.
 */

export interface AnalyzedAudio {
  peaksMs: number[];
  durationMs: number;
}

interface AnalyzeOptions {
  windowMs?: number;
  minGapMs?: number;
  percentile?: number;
}

const analysisCache = new Map<string, Promise<AnalyzedAudio>>();

function getAudioContext(): AudioContext {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctor();
}

async function analyze(url: string, opts: AnalyzeOptions = {}): Promise<AnalyzedAudio> {
  const { windowMs = 15, minGapMs = 55, percentile = 65 } = opts;

  if (!analysisCache.has(url)) {
    analysisCache.set(
      url,
      (async () => {
        const ctx = getAudioContext();
        try {
          const res = await fetch(url);
          const arrayBuffer = await res.arrayBuffer();
          const buffer = await ctx.decodeAudioData(arrayBuffer);

          const length = buffer.length;
          const mono = new Float32Array(length);
          for (let c = 0; c < buffer.numberOfChannels; c++) {
            const data = buffer.getChannelData(c);
            for (let i = 0; i < length; i++) mono[i] += data[i] / buffer.numberOfChannels;
          }

          const sampleRate = buffer.sampleRate;
          const windowSize = Math.max(1, Math.floor((sampleRate * windowMs) / 1000));
          const windowCount = Math.floor(length / windowSize);
          const rms = new Float32Array(windowCount);
          for (let w = 0; w < windowCount; w++) {
            let sum = 0;
            const start = w * windowSize;
            for (let i = 0; i < windowSize; i++) {
              const s = mono[start + i];
              sum += s * s;
            }
            rms[w] = Math.sqrt(sum / windowSize);
          }

          const sorted = Float32Array.from(rms).sort();
          const threshold = sorted[Math.floor((sorted.length - 1) * (percentile / 100))];

          const peaksMs: number[] = [];
          let lastPeak = -minGapMs;
          for (let i = 1; i < rms.length - 1; i++) {
            if (rms[i] > threshold && rms[i] >= rms[i - 1] && rms[i] >= rms[i + 1]) {
              const t = i * windowMs;
              if (t - lastPeak >= minGapMs) {
                peaksMs.push(t);
                lastPeak = t;
              }
            }
          }

          return { peaksMs, durationMs: buffer.duration * 1000 };
        } finally {
          ctx.close();
        }
      })(),
    );
  }

  return analysisCache.get(url)!;
}

/**
 * Plays a clip and fires onPeak() at each detected transient, onSettle()
 * once it's done. If analysis fails (unsupported browser, decode error),
 * playback still happens and onSettle() fires immediately - sound sync is a
 * nice-to-have, never a blocker for the flow it's attached to.
 */
export function playWithPeakSync(
  url: string,
  handlers: {
    onStart?: (durationMs: number) => void;
    onPeak?: (index: number, total: number) => void;
    onSettle?: () => void;
  },
  opts?: AnalyzeOptions,
): { cancel: () => void } {
  let cancelled = false;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const audio = new Audio(url);

  analyze(url, opts)
    .then(({ peaksMs, durationMs }) => {
      if (cancelled) return;
      handlers.onStart?.(durationMs);
      audio.play().catch(() => {});
      peaksMs.forEach((offset, i) => {
        timers.push(setTimeout(() => handlers.onPeak?.(i, peaksMs.length), offset));
      });
      timers.push(setTimeout(() => handlers.onSettle?.(), durationMs + 60));
    })
    .catch(() => {
      audio.play().catch(() => {});
      handlers.onSettle?.();
    });

  return {
    cancel: () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      audio.pause();
    },
  };
}

/** Fire-and-forget one-shot sound, no sync needed (hover blips, short cues). */
export function playOnce(url: string, volume = 1): HTMLAudioElement {
  const audio = new Audio(url);
  audio.volume = volume;
  audio.play().catch(() => {});
  return audio;
}
