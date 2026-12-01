/*
 * ============================================================================
 * SMART WELL IoT - ESP32 Water Pump Monitoring & Safety Control Firmware
 * ============================================================================
 * Hardware:
 *   - ESP32 DevKit
 *   - JSN-SR04T Waterproof Ultrasonic Sensor (TRIG: GPIO 5, ECHO: GPIO 18)
 *   - YF-S201 Water Flow Sensor (GPIO 27, interrupt-driven)
 *   - Pump Relay Module (GPIO 26, failsafe OFF on boot/reset)
 *
 * All pump safety logic (dry-run protection, tank full cutoff, hysteresis,
 * sensor error fail-safe) executes autonomously on the ESP32 using millis()
 * non-blocking timers.
 * ============================================================================
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>
#include "config.h"

// ============================================================================
// ENUMS & DATA STRUCTURES
// ============================================================================
enum OperatingMode {
  MODE_AUTO = 0,
  MODE_MANUAL = 1
};

enum AlarmType {
  ALARM_NONE = 0,
  ALARM_DRY_RUN_DETECTED = 1,
  ALARM_SENSOR_ERROR = 2
};

struct SystemConfig {
  float minWaterLevelPct;
  float fullWaterLevelPct;
  unsigned long dryRunTimeoutMs;
  unsigned long flowConfirmTimeMs;
  float minFlowRateLpm;
  float tankEmptyDistanceCm;
  float tankFullDistanceCm;
};

struct ActivityLogEntry {
  unsigned long uptimeSeconds;
  char activity[40];
  bool pumpOn;
  float waterLevel;
  char note[96];
};

// ============================================================================
// GLOBAL STATE
// ============================================================================
WebServer server(HTTP_SERVER_PORT);
Preferences preferences;
SystemConfig sysConfig;

// Interrupt-safe flow pulse counter
portMUX_TYPE flowMux = portMUX_INITIALIZER_UNLOCKED;
volatile unsigned long flowPulseCount = 0;

// Ultrasonic rolling median buffer
const int MEDIAN_WINDOW = 5;
float distanceSamples[MEDIAN_WINDOW] = {0};
int sampleIndex = 0;
int validSampleCount = 0;
int consecutiveSensorFails = 0;

// Telemetry state
float currentDistanceCm = 0.0f;
float waterLevelPct = 0.0f;
float flowRateLpm = 0.0f;
bool sensorConnected = false;
bool wifiConnected = false;
bool pumpOn = false;
bool tankFullLockout = false;
bool flowConfirmedNormal = false;

OperatingMode operatingMode = MODE_AUTO;
AlarmType activeAlarm = ALARM_NONE;

String tankStatusStr = "ERROR";
String pumpStatusStr = "OFF";

// Non-blocking timers (millis)
unsigned long lastUltrasonicReadMs = 0;
unsigned long lastFlowReadMs = 0;
unsigned long lastWiFiCheckMs = 0;
unsigned long pumpStartTimeMs = 0;
unsigned long flowStableStartMs = 0;
unsigned long lastTelemetryUpdateMs = 0;

// Activity ring buffer
ActivityLogEntry activityLogs[MAX_ACTIVITY_LOGS];
int logWriteIndex = 0;
int logCount = 0;

// ============================================================================
// INTERRUPT SERVICE ROUTINE (YF-S201)
// ============================================================================
void IRAM_ATTR flowPulseISR() {
  portENTER_CRITICAL_ISR(&flowMux);
  flowPulseCount++;
  portEXIT_CRITICAL_ISR(&flowMux);
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================
void setPumpRelay(bool on) {
  if (on == pumpOn) return;

  pumpOn = on;
  bool pinLevel = RELAY_ACTIVE_HIGH ? on : !on;
  digitalWrite(PIN_PUMP_RELAY, pinLevel ? HIGH : LOW);

  if (on) {
    pumpStartTimeMs = millis();
    flowStableStartMs = 0;
    flowConfirmedNormal = false;
  } else {
    flowStableStartMs = 0;
    flowConfirmedNormal = false;
  }
}

void addActivityLog(const char* activity, const char* note) {
  ActivityLogEntry& entry = activityLogs[logWriteIndex];
  entry.uptimeSeconds = millis() / 1000UL;
  strncpy(entry.activity, activity, sizeof(entry.activity) - 1);
  entry.activity[sizeof(entry.activity) - 1] = '\0';
  entry.pumpOn = pumpOn;
  entry.waterLevel = waterLevelPct;
  strncpy(entry.note, note, sizeof(entry.note) - 1);
  entry.note[sizeof(entry.note) - 1] = '\0';

  logWriteIndex = (logWriteIndex + 1) % MAX_ACTIVITY_LOGS;
  if (logCount < MAX_ACTIVITY_LOGS) {
    logCount++;
  }
}

const char* alarmToString(AlarmType alarm) {
  switch (alarm) {
    case ALARM_DRY_RUN_DETECTED: return "DRY_RUN_DETECTED";
    case ALARM_SENSOR_ERROR:     return "SENSOR_ERROR";
    default:                     return "NONE";
  }
}

const char* modeToString(OperatingMode mode) {
  return (mode == MODE_AUTO) ? "AUTO" : "MANUAL";
}

void loadConfig() {
  preferences.begin("smartwell", true);
  sysConfig.minWaterLevelPct    = preferences.getFloat("minLvl", DEFAULT_MIN_WATER_LEVEL_PCT);
  sysConfig.fullWaterLevelPct   = preferences.getFloat("fullLvl", DEFAULT_FULL_WATER_LEVEL_PCT);
  sysConfig.dryRunTimeoutMs     = preferences.getULong("dryMs", DEFAULT_DRY_RUN_TIMEOUT_MS);
  sysConfig.flowConfirmTimeMs   = preferences.getULong("flowConfMs", DEFAULT_FLOW_CONFIRM_TIME_MS);
  sysConfig.minFlowRateLpm      = preferences.getFloat("minFlow", DEFAULT_MIN_FLOW_RATE_LPM);
  sysConfig.tankEmptyDistanceCm = preferences.getFloat("emptyCm", DEFAULT_TANK_EMPTY_DISTANCE_CM);
  sysConfig.tankFullDistanceCm  = preferences.getFloat("fullCm", DEFAULT_TANK_FULL_DISTANCE_CM);
  preferences.end();
}

void saveConfig() {
  preferences.begin("smartwell", false);
  preferences.putFloat("minLvl", sysConfig.minWaterLevelPct);
  preferences.putFloat("fullLvl", sysConfig.fullWaterLevelPct);
  preferences.putULong("dryMs", sysConfig.dryRunTimeoutMs);
  preferences.putULong("flowConfMs", sysConfig.flowConfirmTimeMs);
  preferences.putFloat("minFlow", sysConfig.minFlowRateLpm);
  preferences.putFloat("emptyCm", sysConfig.tankEmptyDistanceCm);
  preferences.putFloat("fullCm", sysConfig.tankFullDistanceCm);
  preferences.end();
}

String jsonEscape(const char* input) {
  String out;
  while (*input) {
    char c = *input++;
    if (c == '"' || c == '\\') out += '\\';
    if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else out += c;
  }
  return out;
}

bool extractJsonString(const String& body, const char* key, String& outValue) {
  String pattern = String("\"") + key + "\"";
  int keyIdx = body.indexOf(pattern);
  if (keyIdx < 0) return false;
  int colonIdx = body.indexOf(':', keyIdx + pattern.length());
  if (colonIdx < 0) return false;
  int firstQuote = body.indexOf('"', colonIdx + 1);
  if (firstQuote < 0) return false;
  int secondQuote = body.indexOf('"', firstQuote + 1);
  if (secondQuote < 0) return false;
  outValue = body.substring(firstQuote + 1, secondQuote);
  return true;
}

bool extractJsonFloat(const String& body, const char* key, float& outValue) {
  String pattern = String("\"") + key + "\"";
  int keyIdx = body.indexOf(pattern);
  if (keyIdx < 0) return false;
  int colonIdx = body.indexOf(':', keyIdx + pattern.length());
  if (colonIdx < 0) return false;

  int start = colonIdx + 1;
  while (start < (int)body.length() && (body[start] == ' ' || body[start] == '\t' || body[start] == '"')) {
    start++;
  }
  int end = start;
  while (end < (int)body.length() && (isDigit(body[end]) || body[end] == '.' || body[end] == '-')) {
    end++;
  }
  if (end <= start) return false;
  outValue = body.substring(start, end).toFloat();
  return true;
}

void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

void sendJsonResponse(int statusCode, const String& json) {
  sendCorsHeaders();
  server.send(statusCode, "application/json", json);
}

// ============================================================================
// CORE REQUIRED FIRMWARE FUNCTIONS
// ============================================================================

void connectWiFi() {
  unsigned long now = millis();
  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiConnected) {
      wifiConnected = true;
      Serial.print("[WiFi] Connected. IP Address: ");
      Serial.println(WiFi.localIP());
    }
    return;
  }

  wifiConnected = false;
  if (now - lastWiFiCheckMs >= WIFI_RECONNECT_INTERVAL_MS || lastWiFiCheckMs == 0) {
    lastWiFiCheckMs = now;
    Serial.print("[WiFi] Connecting to ");
    Serial.println(WIFI_SSID);
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

float calculateWaterPercentage(float distanceCm) {
  float span = sysConfig.tankEmptyDistanceCm - sysConfig.tankFullDistanceCm;
  if (span <= 1.0f) {
    return 0.0f;
  }
  float pct = ((sysConfig.tankEmptyDistanceCm - distanceCm) / span) * 100.0f;
  if (pct < 0.0f) pct = 0.0f;
  if (pct > 100.0f) pct = 100.0f;
  return pct;
}

void readWaterLevel() {
  unsigned long now = millis();
  if (now - lastUltrasonicReadMs < ULTRASONIC_SAMPLE_INTERVAL_MS) {
    return;
  }
  lastUltrasonicReadMs = now;

  // Trigger JSN-SR04T ultrasonic pulse
  digitalWrite(PIN_ULTRASONIC_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_ULTRASONIC_TRIG, HIGH);
  delayMicroseconds(12);
  digitalWrite(PIN_ULTRASONIC_TRIG, LOW);

  unsigned long duration = pulseIn(PIN_ULTRASONIC_ECHO, HIGH, ULTRASONIC_ECHO_TIMEOUT_US);
  float measuredCm = (duration * 0.0343f) / 2.0f;

  bool isValid = (duration > 0) &&
                 (measuredCm >= ULTRASONIC_MIN_VALID_CM) &&
                 (measuredCm <= ULTRASONIC_MAX_VALID_CM);

  if (!isValid) {
    consecutiveSensorFails++;
    if (consecutiveSensorFails >= ULTRASONIC_MAX_FAIL_COUNT) {
      if (sensorConnected) {
        sensorConnected = false;
        addActivityLog("Sensor Error", "JSN-SR04T ultrasonic reading invalid or timeout");
      }
    }
    return;
  }

  consecutiveSensorFails = 0;
  sensorConnected = true;

  // Rolling median filter for noise rejection
  distanceSamples[sampleIndex] = measuredCm;
  sampleIndex = (sampleIndex + 1) % MEDIAN_WINDOW;
  if (validSampleCount < MEDIAN_WINDOW) {
    validSampleCount++;
  }

  float sorted[MEDIAN_WINDOW];
  for (int i = 0; i < validSampleCount; i++) {
    sorted[i] = distanceSamples[i];
  }
  for (int i = 0; i < validSampleCount - 1; i++) {
    for (int j = i + 1; j < validSampleCount; j++) {
      if (sorted[j] < sorted[i]) {
        float tmp = sorted[i];
        sorted[i] = sorted[j];
        sorted[j] = tmp;
      }
    }
  }

  currentDistanceCm = sorted[validSampleCount / 2];
  waterLevelPct = calculateWaterPercentage(currentDistanceCm);
  lastTelemetryUpdateMs = now;
}

void readFlowRate() {
  unsigned long now = millis();
  unsigned long elapsedMs = now - lastFlowReadMs;
  if (elapsedMs < FLOW_SAMPLE_INTERVAL_MS) {
    return;
  }
  lastFlowReadMs = now;

  unsigned long pulses = 0;
  portENTER_CRITICAL(&flowMux);
  pulses = flowPulseCount;
  flowPulseCount = 0;
  portEXIT_CRITICAL(&flowMux);

  float elapsedSec = elapsedMs / 1000.0f;
  if (elapsedSec > 0.0f) {
    float frequencyHz = pulses / elapsedSec;
    flowRateLpm = frequencyHz / FLOW_CALIBRATION_FACTOR;
  } else {
    flowRateLpm = 0.0f;
  }
  lastTelemetryUpdateMs = now;
}

void updateAlarm(AlarmType newAlarm, const char* reason) {
  if (activeAlarm == newAlarm) return;

  activeAlarm = newAlarm;
  if (newAlarm == ALARM_DRY_RUN_DETECTED) {
    Serial.print("[ALARM] DRY RUN DETECTED: ");
    Serial.println(reason);
  } else if (newAlarm == ALARM_SENSOR_ERROR) {
    Serial.print("[ALARM] SENSOR ERROR: ");
    Serial.println(reason);
  } else {
    Serial.println("[ALARM] Cleared");
  }
}

void checkTankLevel() {
  if (!sensorConnected) {
    if (pumpOn) {
      setPumpRelay(false);
      addActivityLog("Pump Stopped", "Emergency stop due to ultrasonic sensor error");
    }
    updateAlarm(ALARM_SENSOR_ERROR, "Ultrasonic sensor disconnected or invalid reading");
    return;
  }

  // Clear sensor error automatically only if it was sensor error?
  // Safety requirement: require explicit alarm reset after inspection!
  // So we keep activeAlarm latched until POST /api/reset-alarm.

  if (waterLevelPct >= sysConfig.fullWaterLevelPct) {
    if (!tankFullLockout) {
      tankFullLockout = true;
      if (pumpOn) {
        setPumpRelay(false);
        addActivityLog("Water Tank Full", "Tank reached full level; pump stopped automatically");
      } else {
        addActivityLog("Water Tank Full", "Tank at full capacity lockout");
      }
    } else if (pumpOn) {
      setPumpRelay(false);
      addActivityLog("Pump Stopped", "Safety cutoff: tank is full");
    }
  } else if (waterLevelPct <= sysConfig.minWaterLevelPct) {
    // Hysteresis release: only allow auto-start again once tank drops to min level
    tankFullLockout = false;
  }
}

void checkDryRun() {
  if (!pumpOn) {
    return;
  }

  unsigned long now = millis();
  unsigned long runtimeMs = now - pumpStartTimeMs;

  // Startup grace period (default 5000 ms)
  if (runtimeMs < sysConfig.dryRunTimeoutMs) {
    return;
  }

  // After 5s startup grace, water flow must meet minimum threshold
  if (flowRateLpm < sysConfig.minFlowRateLpm) {
    bool wasConfirmed = flowConfirmedNormal;
    setPumpRelay(false);
    updateAlarm(ALARM_DRY_RUN_DETECTED,
                wasConfirmed ? "Water flow lost during normal operation"
                             : "No water flow detected after startup timeout");
    addActivityLog("Dry Run Detected",
                   wasConfirmed ? "Flow dropped below minimum during operation; pump cut off"
                                : "No water flow within startup window; pump cut off");
    return;
  }

  // Flow detected above threshold
  if (flowStableStartMs == 0) {
    flowStableStartMs = now;
    addActivityLog("Water Flow Detected", "Water flow confirmed above minimum threshold");
  }

  // Check 10-second stable flow confirmation
  if (!flowConfirmedNormal && (now - flowStableStartMs >= sysConfig.flowConfirmTimeMs)) {
    flowConfirmedNormal = true;
    addActivityLog("Pump Running Normal", "Stable water flow verified for confirmation duration");
  }
}

void updatePumpStatus() {
  if (!sensorConnected) {
    tankStatusStr = "ERROR";
  } else if (waterLevelPct >= sysConfig.fullWaterLevelPct) {
    tankStatusStr = "FULL";
  } else if (waterLevelPct < sysConfig.minWaterLevelPct) {
    tankStatusStr = "LOW";
  } else {
    tankStatusStr = "NORMAL";
  }

  if (activeAlarm == ALARM_DRY_RUN_DETECTED) {
    pumpStatusStr = "DRY RUN DETECTED";
  } else if (activeAlarm == ALARM_SENSOR_ERROR || !sensorConnected) {
    pumpStatusStr = "SENSOR ERROR";
  } else if (pumpOn) {
    unsigned long runtimeMs = millis() - pumpStartTimeMs;
    if (runtimeMs < sysConfig.dryRunTimeoutMs) {
      pumpStatusStr = "STARTING";
    } else if (!flowConfirmedNormal) {
      pumpStatusStr = "STABILIZING";
    } else {
      pumpStatusStr = "PUMP RUNNING NORMAL";
    }
  } else if (waterLevelPct >= sysConfig.fullWaterLevelPct) {
    pumpStatusStr = "WATER TANK FULL";
  } else {
    pumpStatusStr = "OFF";
  }
}

void controlPump() {
  // 1. Always enforce tank level & sensor safety first
  checkTankLevel();

  // 2. Always enforce dry-run safety whenever pump is running (AUTO or MANUAL)
  checkDryRun();

  // 3. Automatic start logic when in AUTO mode
  if (operatingMode == MODE_AUTO) {
    bool safeToStart = sensorConnected &&
                       (activeAlarm == ALARM_NONE) &&
                       !tankFullLockout &&
                       (waterLevelPct <= sysConfig.minWaterLevelPct);

    if (!pumpOn && safeToStart) {
      setPumpRelay(true);
      addActivityLog("Pump Started", "AUTO mode started pump (water level low)");
    }
  }

  // 4. Refresh status descriptors
  updatePumpStatus();
}

// ============================================================================
// HTTP REST API HANDLERS
// ============================================================================
String buildStatusJson() {
  unsigned long now = millis();
  unsigned long uptimeSec = now / 1000UL;
  unsigned long pumpRuntimeSec = pumpOn ? ((now - pumpStartTimeMs) / 1000UL) : 0;
  unsigned long flowStableSec = (pumpOn && flowStableStartMs > 0) ? ((now - flowStableStartMs) / 1000UL) : 0;
  unsigned long dryRunElapsedMs = pumpOn ? min(now - pumpStartTimeMs, sysConfig.dryRunTimeoutMs) : 0;
  bool flowDetected = flowRateLpm >= sysConfig.minFlowRateLpm;

  String json = "{";
  json += "\"pumpOn\":" + String(pumpOn ? "true" : "false") + ",";
  json += "\"waterLevel\":" + String(waterLevelPct, 1) + ",";
  json += "\"flowRate\":" + String(flowRateLpm, 2) + ",";
  json += "\"tankStatus\":\"" + tankStatusStr + "\",";
  json += "\"pumpStatus\":\"" + pumpStatusStr + "\",";
  json += "\"mode\":\"" + String(modeToString(operatingMode)) + "\",";
  json += "\"alarm\":\"" + String(alarmToString(activeAlarm)) + "\",";
  json += "\"wifiConnected\":" + String(wifiConnected ? "true" : "false") + ",";
  json += "\"sensorConnected\":" + String(sensorConnected ? "true" : "false") + ",";
  json += "\"uptimeSeconds\":" + String(uptimeSec) + ",";
  json += "\"lastUpdate\":" + String(lastTelemetryUpdateMs) + ",";
  json += "\"distanceCm\":" + String(currentDistanceCm, 1) + ",";
  json += "\"pumpRuntimeSeconds\":" + String(pumpRuntimeSec) + ",";
  json += "\"flowDetected\":" + String(flowDetected ? "true" : "false") + ",";
  json += "\"flowStableSeconds\":" + String(flowStableSec) + ",";
  json += "\"dryRunElapsedMs\":" + String(dryRunElapsedMs) + ",";
  json += "\"tankFullLockout\":" + String(tankFullLockout ? "true" : "false") + ",";

  // Config object
  json += "\"config\":{";
  json += "\"minWaterLevelPct\":" + String(sysConfig.minWaterLevelPct, 1) + ",";
  json += "\"fullWaterLevelPct\":" + String(sysConfig.fullWaterLevelPct, 1) + ",";
  json += "\"dryRunTimeoutMs\":" + String(sysConfig.dryRunTimeoutMs) + ",";
  json += "\"flowConfirmTimeMs\":" + String(sysConfig.flowConfirmTimeMs) + ",";
  json += "\"minFlowRateLpm\":" + String(sysConfig.minFlowRateLpm, 2) + ",";
  json += "\"tankEmptyDistanceCm\":" + String(sysConfig.tankEmptyDistanceCm, 1) + ",";
  json += "\"tankFullDistanceCm\":" + String(sysConfig.tankFullDistanceCm, 1);
  json += "},";

  // Recent logs array (oldest to newest)
  json += "\"logs\":[";
  int startIdx = (logCount < MAX_ACTIVITY_LOGS) ? 0 : logWriteIndex;
  for (int i = 0; i < logCount; i++) {
    int idx = (startIdx + i) % MAX_ACTIVITY_LOGS;
    const ActivityLogEntry& e = activityLogs[idx];
    if (i > 0) json += ",";
    json += "{";
    json += "\"uptimeSeconds\":" + String(e.uptimeSeconds) + ",";
    json += "\"activity\":\"" + jsonEscape(e.activity) + "\",";
    json += "\"pumpOn\":" + String(e.pumpOn ? "true" : "false") + ",";
    json += "\"waterLevel\":" + String(e.waterLevel, 1) + ",";
    json += "\"note\":\"" + jsonEscape(e.note) + "\"";
    json += "}";
  }
  json += "]";
  json += "}";
  return json;
}

void handleGetStatus() {
  updatePumpStatus();
  sendJsonResponse(200, buildStatusJson());
}

void handlePostPump() {
  String body = server.arg("plain");
  String stateArg;
  if (!extractJsonString(body, "state", stateArg)) {
    sendJsonResponse(400, "{\"ok\":false,\"error\":\"Missing 'state' field ('ON' or 'OFF')\"}");
    return;
  }
  stateArg.toUpperCase();

  if (stateArg == "OFF") {
    if (operatingMode == MODE_AUTO) {
      operatingMode = MODE_MANUAL;
      addActivityLog("Mode Changed", "Switched to MANUAL on user STOP command");
    }
    if (pumpOn) {
      setPumpRelay(false);
      addActivityLog("Pump Stopped", "Manual STOP command from dashboard");
    }
    updatePumpStatus();
    sendJsonResponse(200, buildStatusJson());
    return;
  }

  if (stateArg == "ON") {
    if (operatingMode != MODE_MANUAL) {
      sendJsonResponse(409, "{\"ok\":false,\"error\":\"Switch to MANUAL mode before starting pump manually\"}");
      return;
    }
    if (!sensorConnected) {
      sendJsonResponse(409, "{\"ok\":false,\"error\":\"Ultrasonic sensor error; pump start blocked for safety\"}");
      return;
    }
    if (activeAlarm != ALARM_NONE) {
      sendJsonResponse(409, "{\"ok\":false,\"error\":\"Active safety alarm; inspect system and reset alarm first\"}");
      return;
    }
    if (waterLevelPct >= sysConfig.fullWaterLevelPct) {
      sendJsonResponse(409, "{\"ok\":false,\"error\":\"Water tank is full; manual override blocked by safety policy\"}");
      return;
    }

    if (!pumpOn) {
      setPumpRelay(true);
      addActivityLog("Pump Started", "Manual START command from dashboard");
    }
    updatePumpStatus();
    sendJsonResponse(200, buildStatusJson());
    return;
  }

  sendJsonResponse(400, "{\"ok\":false,\"error\":\"Invalid state; expected 'ON' or 'OFF'\"}");
}

void handlePostMode() {
  String body = server.arg("plain");
  String modeArg;
  if (!extractJsonString(body, "mode", modeArg)) {
    sendJsonResponse(400, "{\"ok\":false,\"error\":\"Missing 'mode' field ('AUTO' or 'MANUAL')\"}");
    return;
  }
  modeArg.toUpperCase();

  if (modeArg == "AUTO") {
    if (operatingMode != MODE_AUTO) {
      operatingMode = MODE_AUTO;
      addActivityLog("Mode Changed", "Operating mode set to AUTO");
    }
    updatePumpStatus();
    sendJsonResponse(200, buildStatusJson());
    return;
  }

  if (modeArg == "MANUAL") {
    if (operatingMode != MODE_MANUAL) {
      operatingMode = MODE_MANUAL;
      addActivityLog("Mode Changed", "Operating mode set to MANUAL");
    }
    updatePumpStatus();
    sendJsonResponse(200, buildStatusJson());
    return;
  }

  sendJsonResponse(400, "{\"ok\":false,\"error\":\"Invalid mode; expected 'AUTO' or 'MANUAL'\"}");
}

void handlePostResetAlarm() {
  if (!sensorConnected) {
    sendJsonResponse(409, "{\"ok\":false,\"error\":\"Cannot reset alarm while ultrasonic sensor is disconnected or invalid\"}");
    return;
  }

  if (activeAlarm != ALARM_NONE) {
    updateAlarm(ALARM_NONE, "Reset requested after inspection");
    addActivityLog("Alarm Reset", "Safety alarm cleared by operator");
  }
  updatePumpStatus();
  sendJsonResponse(200, buildStatusJson());
}

void handlePostSettings() {
  String body = server.arg("plain");
  float val = 0.0f;

  if (extractJsonFloat(body, "minWaterLevelPct", val) && val >= 5.0f && val <= 80.0f) {
    sysConfig.minWaterLevelPct = val;
  }
  if (extractJsonFloat(body, "fullWaterLevelPct", val) && val >= 50.0f && val <= 100.0f) {
    sysConfig.fullWaterLevelPct = val;
  }
  if (sysConfig.fullWaterLevelPct <= sysConfig.minWaterLevelPct + 5.0f) {
    sysConfig.fullWaterLevelPct = min(100.0f, sysConfig.minWaterLevelPct + 10.0f);
  }
  if (extractJsonFloat(body, "dryRunTimeoutMs", val) && val >= 1000.0f && val <= 30000.0f) {
    sysConfig.dryRunTimeoutMs = (unsigned long)val;
  }
  if (extractJsonFloat(body, "flowConfirmTimeMs", val) && val >= 2000.0f && val <= 60000.0f) {
    sysConfig.flowConfirmTimeMs = (unsigned long)val;
  }
  if (extractJsonFloat(body, "minFlowRateLpm", val) && val >= 0.1f && val <= 50.0f) {
    sysConfig.minFlowRateLpm = val;
  }
  if (extractJsonFloat(body, "tankEmptyDistanceCm", val) && val >= 20.0f && val <= 450.0f) {
    sysConfig.tankEmptyDistanceCm = val;
  }
  if (extractJsonFloat(body, "tankFullDistanceCm", val) && val >= 5.0f && val < sysConfig.tankEmptyDistanceCm) {
    sysConfig.tankFullDistanceCm = val;
  }

  saveConfig();
  addActivityLog("Settings Updated", "Sensor & safety thresholds updated");
  sendJsonResponse(200, buildStatusJson());
}

void handleApiRequests() {
  server.handleClient();
}

void setupApiRoutes() {
  server.on("/api/status", HTTP_GET, handleGetStatus);
  server.on("/api/pump", HTTP_POST, handlePostPump);
  server.on("/api/mode", HTTP_POST, handlePostMode);
  server.on("/api/reset-alarm", HTTP_POST, handlePostResetAlarm);
  server.on("/api/settings", HTTP_GET, handleGetStatus);
  server.on("/api/settings", HTTP_POST, handlePostSettings);

  server.onNotFound([]() {
    if (server.method() == HTTP_OPTIONS) {
      sendCorsHeaders();
      server.send(204);
      return;
    }
    sendJsonResponse(404, "{\"ok\":false,\"error\":\"Endpoint not found\"}");
  });

  server.begin();
  Serial.println("[HTTP] REST API server started on port 80");
}

// ============================================================================
// ARDUINO SETUP & LOOP
// ============================================================================
void setup() {
  // FAILSAFE: Force pump relay OFF immediately on boot/reset
  digitalWrite(PIN_PUMP_RELAY, RELAY_ACTIVE_HIGH ? LOW : HIGH);
  pinMode(PIN_PUMP_RELAY, OUTPUT);
  pumpOn = false;

  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== SMART WELL IoT ESP32 FIRMWARE BOOTING ===");

  // Configure ultrasonic sensor pins
  pinMode(PIN_ULTRASONIC_TRIG, OUTPUT);
  digitalWrite(PIN_ULTRASONIC_TRIG, LOW);
  pinMode(PIN_ULTRASONIC_ECHO, INPUT);

  // Configure flow sensor pin with pull-up & rising edge interrupt
  pinMode(PIN_FLOW_SENSOR, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_FLOW_SENSOR), flowPulseISR, RISING);

  loadConfig();
  lastFlowReadMs = millis();

  addActivityLog("System Boot", "ESP32 initialized with relay in failsafe OFF state");

  connectWiFi();
  setupApiRoutes();
}

void loop() {
  connectWiFi();
  readWaterLevel();
  readFlowRate();
  controlPump();
  handleApiRequests();
}
