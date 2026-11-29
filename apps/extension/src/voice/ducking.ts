/** Minimal surface the SDK audio element needs for client-side ducking. */
export interface DuckableAudio {
  volume: number;
}

export interface SpeechMonitorHandlers {
  onSpeech(): void;
  onSilence(): void;
}

export interface SpeechMonitor {
  start(): Promise<void>;
  stop(): void;
}

export type CreateSpeechMonitor = (
  handlers: SpeechMonitorHandlers,
) => SpeechMonitor;

export interface SpeechDetectorOptions {
  threshold?: number;
  onsetMs?: number;
  releaseMs?: number;
  now?: () => number;
}

/** RMS of a PCM byte slice, with 128 as the zero point. */
export function speechRms(samples: Uint8Array): number {
  if (samples.length === 0) {
    return 0;
  }
  let sum = 0;
  for (const sample of samples) {
    const centered = (sample - 128) / 128;
    sum += centered * centered;
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * Requires sustained local audio before firing, then waits for a quiet tail.
 * This keeps normal breathing and short backchannels from toggling ducking.
 */
export class LocalSpeechDetector {
  private readonly threshold: number;
  private readonly onsetMs: number;
  private readonly releaseMs: number;
  private readonly now: () => number;
  private speaking = false;
  private candidateSince: number | null = null;
  private lastLoudAt = 0;

  constructor(
    private readonly handlers: SpeechMonitorHandlers,
    options: SpeechDetectorOptions = {},
  ) {
    this.threshold = options.threshold ?? 0.035;
    this.onsetMs = options.onsetMs ?? 180;
    this.releaseMs = options.releaseMs ?? 420;
    this.now = options.now ?? (() => Date.now());
  }

  sample(level: number): void {
    const now = this.now();
    if (level >= this.threshold) {
      this.lastLoudAt = now;
      if (this.speaking) {
        return;
      }
      if (this.candidateSince === null) {
        this.candidateSince = now;
        return;
      }
      if (now - this.candidateSince >= this.onsetMs) {
        this.speaking = true;
        this.candidateSince = null;
        this.handlers.onSpeech();
      }
      return;
    }

    this.candidateSince = null;
    if (this.speaking && now - this.lastLoudAt >= this.releaseMs) {
      this.speaking = false;
      this.handlers.onSilence();
    }
  }

  reset(): void {
    this.speaking = false;
    this.candidateSince = null;
    this.lastLoudAt = 0;
  }
}

/**
 * Reads a second, silent copy of the microphone through Web Audio. The SDK's
 * `volume-level` event is the remote/agent level, so it cannot detect barge-in.
 */
export function createBrowserSpeechMonitor(
  handlers: SpeechMonitorHandlers,
): SpeechMonitor {
  const detector = new LocalSpeechDetector(handlers);
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let samples = new Uint8Array(0);
  let frame = 0;
  let stopped = false;

  const tick = (): void => {
    if (stopped || !analyser) {
      return;
    }
    analyser.getByteTimeDomainData(samples);
    detector.sample(speechRms(samples));
    frame = globalThis.requestAnimationFrame(tick);
  };

  return {
    async start() {
      const media = globalThis.navigator?.mediaDevices;
      const AudioContextCtor = globalThis.AudioContext;
      if (!media?.getUserMedia || !AudioContextCtor) {
        return;
      }
      stream = await media.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      context = new AudioContextCtor();
      source = context.createMediaStreamSource(stream);
      analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      samples = new Uint8Array(analyser.fftSize);
      tick();
    },
    stop() {
      stopped = true;
      if (frame) {
        globalThis.cancelAnimationFrame(frame);
        frame = 0;
      }
      source?.disconnect();
      analyser?.disconnect();
      source = null;
      analyser = null;
      if (context) {
        void context.close().catch(() => undefined);
        context = null;
      }
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      detector.reset();
    },
  };
}
