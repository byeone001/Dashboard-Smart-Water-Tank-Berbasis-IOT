import mqtt, { MqttClient } from 'mqtt';
import type {
  Esp32StatusResponse,
  OperatingMode,
  SensorSettings,
} from '../types/iot';

export const DEFAULT_MQTT_BROKER = 'wss://broker.emqx.io:8084/mqtt';
export const DEFAULT_MQTT_PREFIX = 'qolbun/tandon/esp32_01';

interface Esp32RawPayload {
  tinggi_cm?: number;
  max_cm?: number;
  persen?: number;
  pompa?: number;
  pompa_str?: string;
  mode?: string;
  dry_run?: number;
  durasi_detik?: number;
  status?: string;
}

function mapRawEsp32Payload(raw: Esp32RawPayload): Esp32StatusResponse {
  const persen = Number(raw.persen ?? 0);
  const pompaOn = raw.pompa === 1;
  const isDryRun = raw.dry_run === 1;

  return {
    pumpOn: Boolean(pompaOn),
    waterLevel: persen,
    mode: raw.mode === 'MANUAL' ? 'MANUAL' : 'AUTO',
    alarm: isDryRun ? 'DRY_RUN_DETECTED' : 'NONE',
    tankStatus: persen >= 100 ? 'FULL' : persen <= 15 ? 'LOW' : 'NORMAL',
    pumpStatus: isDryRun
      ? 'DRY RUN DETECTED'
      : pompaOn
        ? 'PUMP RUNNING NORMAL'
        : persen >= 100
          ? 'WATER TANK FULL'
          : 'OFF',
    flowRate: pompaOn && !isDryRun ? 4.2 : 0,
    flowDetected: pompaOn && !isDryRun,
    pumpRuntimeSeconds: Math.round(Number(raw.durasi_detik ?? 0)),
    distanceCm: Number(raw.tinggi_cm ?? 0),
    wifiConnected: true,
    sensorConnected: true,
    uptimeSeconds: Math.floor(Date.now() / 1000),
    lastUpdate: Date.now(),
  };
}

class SmartWellMqttService {
  private client: MqttClient | null = null;
  private currentBroker = '';
  private currentPrefix = '';

  connect(
    brokerUrl: string,
    topicPrefix: string,
    onStatus: (status: Esp32StatusResponse) => void,
    onConnectionChange: (connected: boolean) => void
  ) {
    const cleanBroker = brokerUrl.trim() || DEFAULT_MQTT_BROKER;
    const cleanPrefix = topicPrefix.trim().replace(/\/+$/, '') || DEFAULT_MQTT_PREFIX;

    if (
      this.client &&
      this.currentBroker === cleanBroker &&
      this.currentPrefix === cleanPrefix
    ) {
      return;
    }

    this.disconnect();
    this.currentBroker = cleanBroker;
    this.currentPrefix = cleanPrefix;

    this.client = mqtt.connect(cleanBroker, {
      clientId: `SmartWell-Web-${Math.random().toString(16).slice(2, 8)}`,
      clean: true,
      reconnectPeriod: 3000,
    });

    this.client.on('connect', () => {
      onConnectionChange(true);
      this.client?.subscribe(`${cleanPrefix}/data`);
    });

    this.client.on('message', (topic, payload) => {
      if (topic === `${cleanPrefix}/data`) {
        try {
          const raw = JSON.parse(payload.toString()) as Esp32RawPayload;
          onStatus(mapRawEsp32Payload(raw));
        } catch (e) {
          console.error('Gagal membaca JSON data MQTT:', e);
        }
      }
    });

    this.client.on('close', () => onConnectionChange(false));
    this.client.on('offline', () => onConnectionChange(false));
    this.client.on('error', () => onConnectionChange(false));
  }

  disconnect() {
    if (this.client) {
      this.client.end(true);
      this.client = null;
    }
    this.currentBroker = '';
    this.currentPrefix = '';
  }

  private publish(subtopic: string, message: string) {
    if (!this.client || !this.client.connected) {
      throw new Error('Koneksi MQTT belum terhubung ke broker');
    }
    this.client.publish(`${this.currentPrefix}/${subtopic}`, message);
  }

  sendPumpCommand(state: 'ON' | 'OFF') {
    this.publish('pompa', state);
  }

  sendModeCommand(mode: OperatingMode) {
    this.publish('mode', mode);
  }

  sendResetAlarm() {
    this.publish('reset', 'RESET');
  }

  sendCalibrateCommand(point: 'EMPTY' | 'FULL') {
    if (point === 'EMPTY') {
      this.publish('kal_kosong', 'SET_KOSONG');
    } else {
      this.publish('kal_penuh', 'SET_PENUH');
    }
  }

  sendSettings(settings: SensorSettings) {
    this.publish(
      'cmd/settings',
      JSON.stringify({
        minWaterLevelPct: settings.minWaterLevelPct,
        fullWaterLevelPct: settings.fullWaterLevelPct,
        dryRunTimeoutMs: settings.dryRunTimeoutMs,
        flowConfirmTimeMs: settings.flowConfirmTimeMs,
        minFlowRateLpm: settings.minFlowRateLpm,
        tankEmptyDistanceCm: settings.tankEmptyDistanceCm,
        tankFullDistanceCm: settings.tankFullDistanceCm,
      })
    );
  }
}

export const mqttService = new SmartWellMqttService();