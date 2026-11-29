import { describe, expect, it, vi } from "vitest";
import { LocalSpeechDetector, speechRms } from "./ducking";

describe("speechRms", () => {
  it("treats the PCM midpoint as silence", () => {
    expect(speechRms(new Uint8Array([128, 128, 128]))).toBe(0);
  });

  it("reports a strong level for alternating peak samples", () => {
    expect(speechRms(new Uint8Array([0, 255, 0, 255]))).toBeGreaterThan(0.9);
  });
});

describe("LocalSpeechDetector", () => {
  it("requires sustained audio before speech onset", () => {
    let now = 0;
    const onSpeech = vi.fn();
    const onSilence = vi.fn();
    const detector = new LocalSpeechDetector(
      { onSpeech, onSilence },
      { threshold: 0.1, onsetMs: 100, releaseMs: 200, now: () => now },
    );

    detector.sample(0.2);
    expect(onSpeech).not.toHaveBeenCalled();

    now = 50;
    detector.sample(0.2);
    expect(onSpeech).not.toHaveBeenCalled();

    now = 100;
    detector.sample(0.2);
    expect(onSpeech).toHaveBeenCalledTimes(1);
  });

  it("restores only after a quiet tail and fires once per utterance", () => {
    let now = 0;
    const onSpeech = vi.fn();
    const onSilence = vi.fn();
    const detector = new LocalSpeechDetector(
      { onSpeech, onSilence },
      { threshold: 0.1, onsetMs: 100, releaseMs: 200, now: () => now },
    );

    detector.sample(0.3);
    now = 100;
    detector.sample(0.3);
    now = 120;
    detector.sample(0.3);
    now = 150;
    detector.sample(0.01);
    now = 200;
    detector.sample(0.01);

    expect(onSpeech).toHaveBeenCalledTimes(1);
    expect(onSilence).not.toHaveBeenCalled();

    now = 360;
    detector.sample(0.01);

    expect(onSilence).toHaveBeenCalledTimes(1);
  });
});
