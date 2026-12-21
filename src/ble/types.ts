import type { FtmsFeatures, Range } from './ftms';

export interface Metrics {
  powerW?: number;
  cadenceRpm?: number;
  speedKmh?: number;
  heartRateBpm?: number;
  distanceM?: number;
}

export type ConnState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface DeviceInfo {
  name: string;
  manufacturer?: string;
  model?: string;
  firmware?: string;
  hardware?: string;
  batteryPct?: number;
}

export type TrainerSource = 'ftms' | 'cps' | 'demo' | 'phone';

export interface TrainerCapabilities {
  source: TrainerSource;
  erg: boolean;
  sim: boolean;
  resistance: boolean;
  powerRange?: Range;
  resistanceRange?: Range;
  features?: FtmsFeatures;
}

export type Target =
  | { kind: 'free' }
  | { kind: 'erg'; watts: number }
  | { kind: 'sim'; gradePct: number }
  | { kind: 'resistance'; level: number };

export interface CommandResult {
  ok: boolean;
  message: string;
}

export type LogLevel = 'info' | 'warn' | 'error' | 'data';

export interface LogEntry {
  t: number;
  level: LogLevel;
  source: string;
  msg: string;
}

export interface SensorEvents {
  metrics: Metrics;
  state: ConnState;
  log: LogEntry;
}

export interface Trainer {
  readonly info: DeviceInfo;
  readonly capabilities: TrainerCapabilities;
  readonly state: ConnState;
  readonly target: Target;
  connect(): Promise<void>;
  setTarget(t: Target): Promise<CommandResult>;
  disconnect(): Promise<void>;
  on<K extends keyof SensorEvents>(ev: K, cb: (v: SensorEvents[K]) => void): () => void;
}
