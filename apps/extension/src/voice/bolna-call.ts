// Bolna path retired in Step 10. Stub kept only to avoid breaking legacy panel wiring.
export type BolnaWebCallEvents = Record<string, (...args: unknown[]) => void>;
export interface BolnaCallLike {
  on<K extends keyof BolnaWebCallEvents>(event: K, listener: BolnaWebCallEvents[K]): void;
  off<K extends keyof BolnaWebCallEvents>(event: K, listener: BolnaWebCallEvents[K]): void;
  start(): Promise<void>;
  stop(): Promise<void>;
  toggleMute(): boolean | void;
  isMuted(): boolean;
}
export type CreateBolnaCall = (options: Record<string, unknown>) => BolnaCallLike;
export type VoiceClientEvent = any;
export class PanelVoiceClient {
  readonly runId: any = null;
  readonly state: any = "idle";
  constructor(_opts: any) {}
  start(): any { return Promise.resolve(); }
  stop(): any { return Promise.resolve(); }
  dispose(): void {}
}
export const createBolnaWebCall: CreateBolnaCall = () => ({
  on() {},
  off() {},
  async start() {},
  async stop() {},
  toggleMute() { return false; },
  isMuted() { return false; },
});
