export type OperatingMode = 'AUTO' | 'MANUAL';

export type TankStatus = 'LOW' | 'NORMAL' | 'FULL' | 'ERROR';

export type AlarmType = 'NONE' | 'DRY_RUN_DETECTED' | 'SENSOR_ERROR';

export type PumpStatus =
  | 'OFF'
  | 'STARTING'
  | 'STABILIZING'
  | 'PUMP RUNNING NORMAL'
  | 'DRY RUN DETECTED'
  | 'WATER TANK FULL'
  | 'SENSOR ERROR';

export type NavPage =
  | 'dashboard'
  | 'monitoring'
  | 'control'
  | 'history'
  | 'settings';

export type TimeRangeFilter = '1h' | '6h' | '24h' | '7d';

export interface Esp32ConfigPayload {
  minWaterLevelPct: number;
  fullWaterLevelPct: number;
  dryRunTimeoutMs: number;
  flowConfirmTimeMs: number;
  minFlowRateLpm: number;
  tankEmptyDistanceCm: number;
  tankFullDistanceCm: number;
}

export interface Esp32LogEntry {
  uptimeSeconds: number;
  activity: string;
  pumpOn: boolean;
  waterLevel: number;
  note: string;
}

export interface Esp32StatusResponse {
  pumpOn: boolean;
  waterLevel: number;
  flowRate: number;
  tankStatus: TankStatus;
  pumpStatus: PumpStatus | string;
  mode: OperatingMode;
  alarm: AlarmType;
  wifiConnected: boolean;
  sensorConnected: boolean;
  uptimeSeconds: number;
  lastUpdate: number;
  distanceCm?: number;
  pumpRuntimeSeconds?: number;
  flowDetected?: boolean;
  flowStableSeconds?: number;
  dryRunElapsedMs?: number;
  tankFullLockout?: boolean;
  config?: Esp32ConfigPayload;
  logs?: Esp32LogEntry[];
}

export interface SensorSettings extends Esp32ConfigPayload {
  esp32Ip: string;
  mockMode: boolean;
  pollingIntervalMs: number;
}

export interface TelemetryPoint {
  timestamp: number;
  timeLabel: string;
  waterLevel: number;
  flowRate: number;
  pumpOn: number;
  source: 'live' | 'simulation';
}

export interface ActivityRecord {
  id: string;
  timestamp: number;
  date: string;
  time: string;
  activity: string;
  pumpStatus: 'ON' | 'OFF';
  waterLevel: number;
  note: string;
  source: 'live' | 'simulation';
}

export type SimulationScenario =
  | 'normal_fill'
  | 'dry_run'
  | 'low_tank'
  | 'full_tank'
  | 'sensor_error'
  | 'recover_sensor';

export const DEFAULT_SETTINGS: SensorSettings = {
  esp32Ip: '192.168.1.100',
  mockMode: true,
  pollingIntervalMs: 1500,
  minWaterLevelPct: 30,
  fullWaterLevelPct: 95,
  dryRunTimeoutMs: 5000,
  flowConfirmTimeMs: 10000,
  minFlowRateLpm: 1.5,
  tankEmptyDistanceCm: 150,
  tankFullDistanceCm: 20,
};
