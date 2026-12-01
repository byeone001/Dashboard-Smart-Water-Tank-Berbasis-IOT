import type {
  Esp32StatusResponse,
  OperatingMode,
  SensorSettings,
} from '../types/iot';

export function normalizeBaseUrl(ipOrUrl: string): string {
  const trimmed = ipOrUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://192.168.1.100';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 2500
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseApiResponse(res: Response): Promise<Esp32StatusResponse> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg =
      data && typeof data.error === 'string'
        ? data.error
        : `HTTP ${res.status} dari ESP32`;
    throw new Error(errMsg);
  }
  return data as Esp32StatusResponse;
}

export async function fetchEsp32Status(
  esp32Ip: string
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/status`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return parseApiResponse(res);
}

export async function sendPumpCommand(
  esp32Ip: string,
  state: 'ON' | 'OFF'
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/pump`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state }),
  });
  return parseApiResponse(res);
}

export async function sendModeCommand(
  esp32Ip: string,
  mode: OperatingMode
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/mode`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  return parseApiResponse(res);
}

export async function sendResetAlarm(
  esp32Ip: string
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/reset-alarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reset: true }),
  });
  return parseApiResponse(res);
}

export async function sendSettingsToEsp32(
  esp32Ip: string,
  settings: SensorSettings
): Promise<Esp32StatusResponse> {
  const baseUrl = normalizeBaseUrl(esp32Ip);
  const res = await fetchWithTimeout(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      minWaterLevelPct: settings.minWaterLevelPct,
      fullWaterLevelPct: settings.fullWaterLevelPct,
      dryRunTimeoutMs: settings.dryRunTimeoutMs,
      flowConfirmTimeMs: settings.flowConfirmTimeMs,
      minFlowRateLpm: settings.minFlowRateLpm,
      tankEmptyDistanceCm: settings.tankEmptyDistanceCm,
      tankFullDistanceCm: settings.tankFullDistanceCm,
    }),
  });
  return parseApiResponse(res);
}
