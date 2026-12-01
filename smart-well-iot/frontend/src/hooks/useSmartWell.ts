import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchEsp32Status,
  sendModeCommand,
  sendPumpCommand,
  sendResetAlarm,
  sendSettingsToEsp32,
} from '../services/esp32Api';
import { mockSimulator } from '../services/mockSimulator';
import {
  DEFAULT_SETTINGS,
  type ActivityRecord,
  type Esp32StatusResponse,
  type OperatingMode,
  type SensorSettings,
  type SimulationScenario,
  type TelemetryPoint,
} from '../types/iot';

const SETTINGS_KEY = 'smartwell_settings_v1';
const LIVE_HISTORY_KEY = 'smartwell_history_live_v1';
const SIM_HISTORY_KEY = 'smartwell_history_sim_v1';
const ACTIVITIES_KEY = 'smartwell_activities_v1';
const MAX_HISTORY_POINTS = 2500;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

function formatDateParts(ts: number): { date: string; time: string } {
  const d = new Date(ts);
  const date = d.toLocaleDateString('id-ID', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const time = d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return { date, time };
}

const DISCONNECTED_STATUS: Esp32StatusResponse = {
  pumpOn: false,
  waterLevel: 0,
  flowRate: 0,
  tankStatus: 'ERROR',
  pumpStatus: 'OFF',
  mode: 'AUTO',
  alarm: 'NONE',
  wifiConnected: false,
  sensorConnected: false,
  uptimeSeconds: 0,
  lastUpdate: 0,
  pumpRuntimeSeconds: 0,
  flowDetected: false,
  flowStableSeconds: 0,
  dryRunElapsedMs: 0,
  tankFullLockout: false,
};

export interface ActionFeedback {
  type: 'success' | 'error' | 'info';
  message: string;
}

export function useSmartWell() {
  const [settings, setSettings] = useState<SensorSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<SensorSettings>>(SETTINGS_KEY, {}),
  }));

  const [status, setStatus] = useState<Esp32StatusResponse>(DISCONNECTED_STATUS);
  const [esp32Connected, setEsp32Connected] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  const [liveHistory, setLiveHistory] = useState<TelemetryPoint[]>(() =>
    loadJson<TelemetryPoint[]>(LIVE_HISTORY_KEY, [])
  );
  const [simHistory, setSimHistory] = useState<TelemetryPoint[]>(() =>
    loadJson<TelemetryPoint[]>(SIM_HISTORY_KEY, [])
  );
  const [activities, setActivities] = useState<ActivityRecord[]>(() =>
    loadJson<ActivityRecord[]>(ACTIVITIES_KEY, [])
  );

  const prevStatusRef = useRef<Esp32StatusResponse | null>(null);
  const prevConnectedRef = useRef<boolean | null>(null);
  const seenEspLogsRef = useRef<Set<string>>(new Set());

  const showFeedback = useCallback(
    (type: ActionFeedback['type'], message: string) => {
      setFeedback({ type, message });
    },
    []
  );

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const appendActivity = useCallback(
    (
      activity: string,
      note: string,
      pumpOn: boolean,
      waterLevel: number,
      source: 'live' | 'simulation',
      timestamp = Date.now()
    ) => {
      const { date, time } = formatDateParts(timestamp);
      const record: ActivityRecord = {
        id: `${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        date,
        time,
        activity,
        pumpStatus: pumpOn ? 'ON' : 'OFF',
        waterLevel: Number(waterLevel.toFixed(1)),
        note,
        source,
      };
      setActivities((prev) => {
        const next = [record, ...prev].slice(0, 300);
        saveJson(ACTIVITIES_KEY, next);
        return next;
      });
    },
    []
  );

  const processTelemetry = useCallback(
    (next: Esp32StatusResponse, isSim: boolean) => {
      const now = Date.now();
      const source: 'live' | 'simulation' = isSim ? 'simulation' : 'live';

      // Check ESP32 connection state transitions (live mode)
      if (!isSim && prevConnectedRef.current !== true) {
        appendActivity(
          'ESP32 Connected',
          `Terhubung ke perangkat ESP32 (${settings.esp32Ip})`,
          next.pumpOn,
          next.waterLevel,
          'live',
          now
        );
      }
      prevConnectedRef.current = true;

      // Detect state transitions for activity history
      const prev = prevStatusRef.current;
      if (prev) {
        if (!prev.pumpOn && next.pumpOn) {
          appendActivity(
            'Pump Started',
            `Pompa dinyalakan (${next.mode} mode)`,
            next.pumpOn,
            next.waterLevel,
            source,
            now
          );
        } else if (prev.pumpOn && !next.pumpOn) {
          appendActivity(
            'Pump Stopped',
            `Pompa dimatikan (${next.pumpStatus})`,
            next.pumpOn,
            next.waterLevel,
            source,
            now
          );
        }

        if (
          prev.alarm !== 'DRY_RUN_DETECTED' &&
          next.alarm === 'DRY_RUN_DETECTED'
        ) {
          appendActivity(
            'Dry Run Detected',
            'Tidak ada aliran air yang cukup; pompa dimatikan otomatis',
            next.pumpOn,
            next.waterLevel,
            source,
            now
          );
        }

        if (prev.alarm !== 'SENSOR_ERROR' && next.alarm === 'SENSOR_ERROR') {
          appendActivity(
            'Sensor Error',
            'Sensor ultrasonik gagal membaca atau terputus',
            next.pumpOn,
            next.waterLevel,
            source,
            now
          );
        }

        if (prev.tankStatus !== 'FULL' && next.tankStatus === 'FULL') {
          appendActivity(
            'Water Tank Full',
            `Tandon mencapai ${next.waterLevel}% (penuh)`,
            next.pumpOn,
            next.waterLevel,
            source,
            now
          );
        }

        if (
          prev.pumpStatus !== 'PUMP RUNNING NORMAL' &&
          next.pumpStatus === 'PUMP RUNNING NORMAL'
        ) {
          appendActivity(
            'Water Flow Detected',
            `Aliran stabil ${next.flowRate.toFixed(1)} L/min selama masa konfirmasi`,
            next.pumpOn,
            next.waterLevel,
            source,
            now
          );
        }

        if (prev.mode !== next.mode) {
          appendActivity(
            'Mode Changed',
            `Mode diubah dari ${prev.mode} ke ${next.mode}`,
            next.pumpOn,
            next.waterLevel,
            source,
            now
          );
        }
      }

      // Sync any logs emitted directly by ESP32 firmware that weren't captured via transitions
      if (Array.isArray(next.logs)) {
        for (const entry of next.logs) {
          const sig = `${source}-${entry.uptimeSeconds}-${entry.activity}-${entry.note}`;
          if (!seenEspLogsRef.current.has(sig)) {
            seenEspLogsRef.current.add(sig);
            // Avoid duplicating identical transition just recorded
            if (!prev && entry.activity !== 'System Boot') {
              appendActivity(
                entry.activity,
                entry.note,
                entry.pumpOn,
                entry.waterLevel,
                source,
                now
              );
            }
          }
        }
      }

      prevStatusRef.current = next;
      setStatus(next);
      setEsp32Connected(true);
      setLastUpdatedAt(now);

      // Append telemetry point for Recharts
      const { time } = formatDateParts(now);
      const point: TelemetryPoint = {
        timestamp: now,
        timeLabel: time,
        waterLevel: Number(next.waterLevel.toFixed(1)),
        flowRate: Number(next.flowRate.toFixed(2)),
        pumpOn: next.pumpOn ? 1 : 0,
        source,
      };

      const cutoff = now - SEVEN_DAYS_MS;
      if (isSim) {
        setSimHistory((prevPts) => {
          const updated = [...prevPts.filter((p) => p.timestamp >= cutoff), point].slice(
            -MAX_HISTORY_POINTS
          );
          saveJson(SIM_HISTORY_KEY, updated);
          return updated;
        });
      } else {
        setLiveHistory((prevPts) => {
          const updated = [...prevPts.filter((p) => p.timestamp >= cutoff), point].slice(
            -MAX_HISTORY_POINTS
          );
          saveJson(LIVE_HISTORY_KEY, updated);
          return updated;
        });
      }
    },
    [appendActivity, settings.esp32Ip]
  );

  // Main polling loop (1–2s)
  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      if (settings.mockMode) {
        const simStatus = mockSimulator.tick(settings);
        if (!cancelled) {
          processTelemetry(simStatus, true);
        }
        return;
      }

      try {
        const liveStatus = await fetchEsp32Status(settings.esp32Ip);
        if (!cancelled) {
          processTelemetry(liveStatus, false);
        }
      } catch {
        if (!cancelled) {
          if (prevConnectedRef.current !== false) {
            appendActivity(
              'ESP32 Disconnected',
              `Tidak dapat menghubungi ESP32 di ${settings.esp32Ip}`,
              false,
              prevStatusRef.current?.waterLevel ?? 0,
              'live'
            );
          }
          prevConnectedRef.current = false;
          setEsp32Connected(false);
          setStatus((prev) => ({
            ...prev,
            wifiConnected: false,
            pumpOn: false,
          }));
        }
      }
    };

    poll();
    const intervalMs = Math.min(Math.max(settings.pollingIntervalMs, 1000), 5000);
    const id = window.setInterval(poll, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [settings, processTelemetry, appendActivity]);

  const handlePumpCommand = useCallback(
    async (state: 'ON' | 'OFF') => {
      setIsBusy(true);
      try {
        if (settings.mockMode) {
          const next = mockSimulator.commandPump(state, settings);
          processTelemetry(next, true);
          showFeedback(
            'success',
            state === 'ON'
              ? 'Pompa dinyalakan (Simulation Mode).'
              : 'Pompa dimatikan (Simulation Mode).'
          );
        } else {
          const next = await sendPumpCommand(settings.esp32Ip, state);
          processTelemetry(next, false);
          showFeedback(
            'success',
            state === 'ON'
              ? 'Perintah START PUMP diterima oleh ESP32.'
              : 'Perintah STOP PUMP diterima oleh ESP32.'
          );
        }
      } catch (err) {
        showFeedback(
          'error',
          err instanceof Error ? err.message : 'Gagal mengirim perintah pompa.'
        );
      } finally {
        setIsBusy(false);
      }
    },
    [settings, processTelemetry, showFeedback]
  );

  const handleModeChange = useCallback(
    async (mode: OperatingMode) => {
      setIsBusy(true);
      try {
        if (settings.mockMode) {
          const next = mockSimulator.commandMode(mode, settings);
          processTelemetry(next, true);
          showFeedback('info', `Mode diubah ke ${mode} (Simulation Mode).`);
        } else {
          const next = await sendModeCommand(settings.esp32Ip, mode);
          processTelemetry(next, false);
          showFeedback('success', `Mode ESP32 diubah ke ${mode}.`);
        }
      } catch (err) {
        showFeedback(
          'error',
          err instanceof Error ? err.message : 'Gagal mengubah mode operasi.'
        );
      } finally {
        setIsBusy(false);
      }
    },
    [settings, processTelemetry, showFeedback]
  );

  const handleResetAlarm = useCallback(async () => {
    setIsBusy(true);
    try {
      if (settings.mockMode) {
        const next = mockSimulator.resetAlarm(settings);
        processTelemetry(next, true);
        appendActivity(
          'Alarm Reset',
          'Alarm direset oleh operator setelah pemeriksaan (Simulation)',
          next.pumpOn,
          next.waterLevel,
          'simulation'
        );
        showFeedback('success', 'Alarm berhasil direset.');
      } else {
        const next = await sendResetAlarm(settings.esp32Ip);
        processTelemetry(next, false);
        appendActivity(
          'Alarm Reset',
          'Alarm direset oleh operator setelah pemeriksaan',
          next.pumpOn,
          next.waterLevel,
          'live'
        );
        showFeedback('success', 'Alarm ESP32 berhasil direset.');
      }
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'Gagal mereset alarm.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [settings, processTelemetry, appendActivity, showFeedback]);

  const handleSaveSettings = useCallback(
    async (nextSettings: SensorSettings) => {
      setIsBusy(true);
      try {
        setSettings(nextSettings);
        saveJson(SETTINGS_KEY, nextSettings);

        if (!nextSettings.mockMode) {
          try {
            const updated = await sendSettingsToEsp32(
              nextSettings.esp32Ip,
              nextSettings
            );
            processTelemetry(updated, false);
            showFeedback(
              'success',
              'Pengaturan disimpan & berhasil disinkronkan ke ESP32.'
            );
          } catch {
            showFeedback(
              'info',
              'Pengaturan disimpan di browser. ESP32 belum terhubung sehingga belum tersinkronisasi.'
            );
          }
        } else {
          const simStatus = mockSimulator.tick(nextSettings);
          processTelemetry(simStatus, true);
          showFeedback(
            'success',
            'Pengaturan berhasil disimpan (Simulation Mode aktif).'
          );
        }
      } finally {
        setIsBusy(false);
      }
    },
    [processTelemetry, showFeedback]
  );

  const handleTestConnection = useCallback(
    async (ipToTest: string): Promise<boolean> => {
      setIsBusy(true);
      try {
        const res = await fetchEsp32Status(ipToTest);
        showFeedback(
          'success',
          `Terhubung ke ESP32 (${ipToTest})! Level air: ${res.waterLevel}%`
        );
        return true;
      } catch (err) {
        showFeedback(
          'error',
          err instanceof Error
            ? `Gagal terhubung ke ${ipToTest}: ${err.message}`
            : `Gagal terhubung ke ${ipToTest}`
        );
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [showFeedback]
  );

  const handleToggleMockMode = useCallback(
    (enabled: boolean) => {
      prevStatusRef.current = null;
      prevConnectedRef.current = null;
      const updated = { ...settings, mockMode: enabled };
      setSettings(updated);
      saveJson(SETTINGS_KEY, updated);
      if (!enabled) {
        setEsp32Connected(false);
        setStatus(DISCONNECTED_STATUS);
        showFeedback(
          'info',
          `Beralih ke Live ESP32 Mode (${updated.esp32Ip}).`
        );
      } else {
        showFeedback('info', 'Simulation Mode diaktifkan.');
      }
    },
    [settings, showFeedback]
  );

  const handleTriggerSimScenario = useCallback(
    (scenario: SimulationScenario) => {
      if (!settings.mockMode) return;
      const next = mockSimulator.triggerScenario(scenario, settings);
      processTelemetry(next, true);
    },
    [settings, processTelemetry]
  );

  const clearHistory = useCallback(() => {
    if (settings.mockMode) {
      setSimHistory([]);
      saveJson(SIM_HISTORY_KEY, []);
    } else {
      setLiveHistory([]);
      saveJson(LIVE_HISTORY_KEY, []);
    }
    showFeedback('info', 'Data grafik historis dibersihkan.');
  }, [settings.mockMode, showFeedback]);

  const clearActivities = useCallback(() => {
    setActivities([]);
    saveJson(ACTIVITIES_KEY, []);
    showFeedback('info', 'Riwayat aktivitas dibersihkan.');
  }, [showFeedback]);

  const activeHistory = settings.mockMode ? simHistory : liveHistory;

  return {
    settings,
    status,
    esp32Connected,
    lastUpdatedAt,
    isBusy,
    feedback,
    history: activeHistory,
    activities,
    handlePumpCommand,
    handleModeChange,
    handleResetAlarm,
    handleSaveSettings,
    handleTestConnection,
    handleToggleMockMode,
    handleTriggerSimScenario,
    clearHistory,
    clearActivities,
    dismissFeedback: () => setFeedback(null),
  };
}
