import type {
  AlarmType,
  Esp32LogEntry,
  Esp32StatusResponse,
  OperatingMode,
  PumpStatus,
  SensorSettings,
  SimulationScenario,
  TankStatus,
} from '../types/iot';

class SmartWellSimulator {
  private bootTimeMs = Date.now();
  private lastTickMs = Date.now();
  private waterLevelPct = 42.0;
  private flowRateLpm = 0.0;
  private pumpOn = false;
  private mode: OperatingMode = 'AUTO';
  private alarm: AlarmType = 'NONE';
  private sensorConnected = true;
  private tankFullLockout = false;
  private pumpStartTimeMs = 0;
  private flowStableStartMs = 0;
  private flowConfirmedNormal = false;
  private dryWellFault = false;
  private logs: Esp32LogEntry[] = [];

  constructor() {
    this.pushLog('System Boot', 'Simulation engine initialized (SIMULATION MODE)');
  }

  private pushLog(activity: string, note: string) {
    const uptimeSeconds = Math.floor((Date.now() - this.bootTimeMs) / 1000);
    this.logs.push({
      uptimeSeconds,
      activity,
      pumpOn: this.pumpOn,
      waterLevel: Number(this.waterLevelPct.toFixed(1)),
      note,
    });
    if (this.logs.length > 25) {
      this.logs.shift();
    }
  }

  private setPump(on: boolean, now: number) {
    if (this.pumpOn === on) return;
    this.pumpOn = on;
    if (on) {
      this.pumpStartTimeMs = now;
      this.flowStableStartMs = 0;
      this.flowConfirmedNormal = false;
    } else {
      this.flowStableStartMs = 0;
      this.flowConfirmedNormal = false;
      this.flowRateLpm = 0;
    }
  }

  public tick(settings: SensorSettings): Esp32StatusResponse {
    const now = Date.now();
    const dtSec = Math.min(Math.max((now - this.lastTickMs) / 1000, 0.1), 5);
    this.lastTickMs = now;

    // 1. Sensor Error check
    if (!this.sensorConnected) {
      if (this.pumpOn) {
        this.setPump(false, now);
        this.pushLog('Pump Stopped', 'Emergency stop: ultrasonic sensor error');
      }
      this.alarm = 'SENSOR_ERROR';
      this.flowRateLpm = 0;
      return this.buildResponse(settings, now);
    }

    // 2. Simulate water flow & tank level physics
    if (this.pumpOn) {
      const pumpElapsedMs = now - this.pumpStartTimeMs;
      if (this.dryWellFault) {
        this.flowRateLpm = 0;
      } else if (pumpElapsedMs < 1500) {
        // Pipe priming delay in first 1.5s
        this.flowRateLpm = Number((0.4 + (pumpElapsedMs / 1500) * 1.2).toFixed(2));
      } else {
        // Normal steady flow with slight realistic sensor jitter
        const jitter = (Math.random() - 0.5) * 0.7;
        this.flowRateLpm = Number(Math.max(11.0, 12.6 + jitter).toFixed(2));
      }

      if (this.flowRateLpm >= settings.minFlowRateLpm) {
        this.waterLevelPct = Math.min(100, this.waterLevelPct + 1.6 * dtSec);
      }
    } else {
      this.flowRateLpm = 0;
      // Gradual simulated household water consumption when tank has water
      if (this.waterLevelPct > 12) {
        this.waterLevelPct = Math.max(12, this.waterLevelPct - 0.25 * dtSec);
      }
    }

    // 3. Tank Full & Hysteresis check
    if (this.waterLevelPct >= settings.fullWaterLevelPct) {
      if (!this.tankFullLockout) {
        this.tankFullLockout = true;
        if (this.pumpOn) {
          this.setPump(false, now);
          this.pushLog('Water Tank Full', 'Tank reached full threshold; pump stopped automatically');
        } else {
          this.pushLog('Water Tank Full', 'Tank full lockout engaged');
        }
      } else if (this.pumpOn) {
        this.setPump(false, now);
        this.pushLog('Pump Stopped', 'Safety cutoff: tank is full');
      }
    } else if (this.waterLevelPct <= settings.minWaterLevelPct) {
      this.tankFullLockout = false;
    }

    // 4. Dry-run & 10s flow stabilization check
    if (this.pumpOn) {
      const runtimeMs = now - this.pumpStartTimeMs;
      if (runtimeMs >= settings.dryRunTimeoutMs) {
        if (this.flowRateLpm < settings.minFlowRateLpm) {
          const wasConfirmed = this.flowConfirmedNormal;
          this.setPump(false, now);
          this.alarm = 'DRY_RUN_DETECTED';
          this.pushLog(
            'Dry Run Detected',
            wasConfirmed
              ? 'Flow lost during operation; pump cut off'
              : 'No water flow after 5s startup window; pump cut off'
          );
        } else {
          if (this.flowStableStartMs === 0) {
            this.flowStableStartMs = now;
            this.pushLog('Water Flow Detected', 'Water flow detected above minimum threshold');
          }
          if (
            !this.flowConfirmedNormal &&
            now - this.flowStableStartMs >= settings.flowConfirmTimeMs
          ) {
            this.flowConfirmedNormal = true;
            this.pushLog('Pump Running Normal', 'Stable water flow confirmed for 10 seconds');
          }
        }
      }
    }

    // 5. AUTO mode control
    if (this.mode === 'AUTO') {
      const safeToStart =
        this.sensorConnected &&
        this.alarm === 'NONE' &&
        !this.tankFullLockout &&
        this.waterLevelPct <= settings.minWaterLevelPct;

      if (!this.pumpOn && safeToStart) {
        this.setPump(true, now);
        this.pushLog('Pump Started', 'AUTO mode started pump (water level low)');
      }
    }

    return this.buildResponse(settings, now);
  }

  public commandPump(state: 'ON' | 'OFF', settings: SensorSettings): Esp32StatusResponse {
    const now = Date.now();
    if (state === 'OFF') {
      if (this.mode === 'AUTO') {
        this.mode = 'MANUAL';
        this.pushLog('Mode Changed', 'Switched to MANUAL on user STOP command');
      }
      if (this.pumpOn) {
        this.setPump(false, now);
        this.pushLog('Pump Stopped', 'Manual STOP command from dashboard');
      }
      return this.buildResponse(settings, now);
    }

    if (this.mode !== 'MANUAL') {
      throw new Error('Pindahkan ke MANUAL MODE terlebih dahulu untuk menyalakan pompa secara manual.');
    }
    if (!this.sensorConnected) {
      throw new Error('Sensor ultrasonik error; pompa diblokir demi keselamatan.');
    }
    if (this.alarm !== 'NONE') {
      throw new Error('Alarm keselamatan masih aktif; periksa sistem dan klik RESET ALARM.');
    }
    if (this.waterLevelPct >= settings.fullWaterLevelPct) {
      throw new Error('Tandon sudah penuh; perlindungan tandon penuh mencegah pompa menyala.');
    }

    if (!this.pumpOn) {
      this.setPump(true, now);
      this.pushLog('Pump Started', 'Manual START command from dashboard');
    }
    return this.buildResponse(settings, now);
  }

  public commandMode(mode: OperatingMode, settings: SensorSettings): Esp32StatusResponse {
    const now = Date.now();
    if (this.mode !== mode) {
      this.mode = mode;
      this.pushLog('Mode Changed', `Operating mode changed to ${mode}`);
    }
    return this.buildResponse(settings, now);
  }

  public resetAlarm(settings: SensorSettings): Esp32StatusResponse {
    const now = Date.now();
    if (!this.sensorConnected) {
      throw new Error('Tidak dapat mereset alarm saat sensor masih dalam kondisi error.');
    }
    if (this.alarm !== 'NONE') {
      this.alarm = 'NONE';
      this.dryWellFault = false;
      this.pushLog('Alarm Reset', 'Safety alarm reset by operator');
    }
    return this.buildResponse(settings, now);
  }

  public triggerScenario(scenario: SimulationScenario, settings: SensorSettings): Esp32StatusResponse {
    const now = Date.now();
    switch (scenario) {
      case 'normal_fill':
        this.sensorConnected = true;
        this.alarm = 'NONE';
        this.dryWellFault = false;
        this.tankFullLockout = false;
        this.waterLevelPct = Math.max(15, settings.minWaterLevelPct - 4);
        this.mode = 'AUTO';
        this.setPump(true, now);
        this.pushLog('Pump Started', 'Simulation: Normal tank fill cycle started');
        break;
      case 'dry_run':
        this.sensorConnected = true;
        this.alarm = 'NONE';
        this.dryWellFault = true;
        this.tankFullLockout = false;
        if (this.waterLevelPct >= settings.fullWaterLevelPct) {
          this.waterLevelPct = 45;
        }
        this.mode = 'MANUAL';
        this.setPump(true, now);
        this.pushLog('Pump Started', 'Simulation: Dry-run scenario (0 L/min) — watch 5s cutoff');
        break;
      case 'low_tank':
        this.sensorConnected = true;
        this.dryWellFault = false;
        this.tankFullLockout = false;
        this.waterLevelPct = Math.max(5, settings.minWaterLevelPct - 6);
        this.pushLog('Water Level Low', 'Simulation: Tank drained below low threshold');
        break;
      case 'full_tank':
        this.sensorConnected = true;
        this.dryWellFault = false;
        this.waterLevelPct = settings.fullWaterLevelPct;
        this.tankFullLockout = true;
        if (this.pumpOn) {
          this.setPump(false, now);
        }
        this.pushLog('Water Tank Full', 'Simulation: Tank reached full threshold');
        break;
      case 'sensor_error':
        this.sensorConnected = false;
        this.alarm = 'SENSOR_ERROR';
        if (this.pumpOn) {
          this.setPump(false, now);
        }
        this.pushLog('Sensor Error', 'Simulation: JSN-SR04T sensor disconnected');
        break;
      case 'recover_sensor':
        this.sensorConnected = true;
        this.pushLog('Sensor Recovered', 'Simulation: Sensor signal restored (ready for Reset Alarm)');
        break;
    }
    return this.buildResponse(settings, now);
  }

  private buildResponse(settings: SensorSettings, now: number): Esp32StatusResponse {
    let tankStatus: TankStatus = 'NORMAL';
    if (!this.sensorConnected) tankStatus = 'ERROR';
    else if (this.waterLevelPct >= settings.fullWaterLevelPct) tankStatus = 'FULL';
    else if (this.waterLevelPct < settings.minWaterLevelPct) tankStatus = 'LOW';

    let pumpStatus: PumpStatus = 'OFF';
    if (this.alarm === 'DRY_RUN_DETECTED') pumpStatus = 'DRY RUN DETECTED';
    else if (this.alarm === 'SENSOR_ERROR' || !this.sensorConnected) pumpStatus = 'SENSOR ERROR';
    else if (this.pumpOn) {
      const runtime = now - this.pumpStartTimeMs;
      if (runtime < settings.dryRunTimeoutMs) pumpStatus = 'STARTING';
      else if (!this.flowConfirmedNormal) pumpStatus = 'STABILIZING';
      else pumpStatus = 'PUMP RUNNING NORMAL';
    } else if (this.waterLevelPct >= settings.fullWaterLevelPct) {
      pumpStatus = 'WATER TANK FULL';
    }

    const span = Math.max(1, settings.tankEmptyDistanceCm - settings.tankFullDistanceCm);
    const distanceCm =
      settings.tankEmptyDistanceCm - (this.waterLevelPct / 100) * span;

    const pumpRuntimeSeconds = this.pumpOn
      ? Math.floor((now - this.pumpStartTimeMs) / 1000)
      : 0;

    const flowStableSeconds =
      this.pumpOn && this.flowStableStartMs > 0
        ? Math.floor((now - this.flowStableStartMs) / 1000)
        : 0;

    const dryRunElapsedMs = this.pumpOn
      ? Math.min(now - this.pumpStartTimeMs, settings.dryRunTimeoutMs)
      : 0;

    return {
      pumpOn: this.pumpOn,
      waterLevel: Number(this.waterLevelPct.toFixed(1)),
      flowRate: Number(this.flowRateLpm.toFixed(2)),
      tankStatus,
      pumpStatus,
      mode: this.mode,
      alarm: this.alarm,
      wifiConnected: true,
      sensorConnected: this.sensorConnected,
      uptimeSeconds: Math.floor((now - this.bootTimeMs) / 1000),
      lastUpdate: now,
      distanceCm: Number(distanceCm.toFixed(1)),
      pumpRuntimeSeconds,
      flowDetected: this.flowRateLpm >= settings.minFlowRateLpm,
      flowStableSeconds,
      dryRunElapsedMs,
      tankFullLockout: this.tankFullLockout,
      config: {
        minWaterLevelPct: settings.minWaterLevelPct,
        fullWaterLevelPct: settings.fullWaterLevelPct,
        dryRunTimeoutMs: settings.dryRunTimeoutMs,
        flowConfirmTimeMs: settings.flowConfirmTimeMs,
        minFlowRateLpm: settings.minFlowRateLpm,
        tankEmptyDistanceCm: settings.tankEmptyDistanceCm,
        tankFullDistanceCm: settings.tankFullDistanceCm,
      },
      logs: [...this.logs],
    };
  }
}

export const mockSimulator = new SmartWellSimulator();
