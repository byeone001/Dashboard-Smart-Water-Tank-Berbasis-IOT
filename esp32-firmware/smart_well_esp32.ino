#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include "config.h"

WiFiClient espClient;
PubSubClient mqtt(espClient);
Preferences prefs;

// --- TOPIK MQTT ---
String topicStatus   = String(MQTT_PREFIX) + "/status";
String topicCmdPump  = String(MQTT_PREFIX) + "/cmd/pump";
String topicCmdMode  = String(MQTT_PREFIX) + "/cmd/mode";
String topicCmdReset = String(MQTT_PREFIX) + "/cmd/reset";
String topicCmdSet   = String(MQTT_PREFIX) + "/cmd/settings";
String topicCmdCal   = String(MQTT_PREFIX) + "/cmd/calibrate";

// --- STRUKTUR KONFIGURASI ---
struct SystemConfig {
  float minWaterLevelPct;
  float fullWaterLevelPct;
  unsigned long dryRunTimeoutMs;
  unsigned long flowConfirmTimeMs;
  float minFlowRateLpm;
  float tankEmptyDistanceCm;
  float tankFullDistanceCm;
} sysConfig;

// --- VARIABEL STATE SISTEM ---
bool pumpOn            = false;
String operatingMode   = "AUTO";     // "AUTO" | "MANUAL"
String activeAlarm     = "NONE";     // "NONE" | "DRY_RUN_DETECTED" | "SENSOR_ERROR"
String tankStatus      = "NORMAL";   // "LOW" | "NORMAL" | "FULL" | "ERROR"
String pumpStatusStr   = "OFF";
bool sensorConnected   = false;
bool tankFullLockout   = false;
bool flowConfirmed     = false;

float distanceCm       = 0.0f;
float waterLevelPct    = 0.0f;
float virtualFlowRate  = 0.0f;

unsigned long pumpStartMillis     = 0;
unsigned long dryRunCheckMillis   = 0;
float dryRunRefLevelPct           = 0.0f;
unsigned long lastSensorMillis    = 0;
unsigned long lastMqttPubMillis   = 0;
unsigned long lastMqttRetryMillis = 0;

// --- FUNGSI MEMORI PERMANEN NVS ---
void loadConfig() {
  prefs.begin("smartwell", true);
  sysConfig.minWaterLevelPct    = prefs.getFloat("minLvl", DEFAULT_MIN_WATER_PCT);
  sysConfig.fullWaterLevelPct   = prefs.getFloat("fullLvl", DEFAULT_FULL_WATER_PCT);
  sysConfig.dryRunTimeoutMs     = prefs.getULong("dryMs", DEFAULT_DRY_RUN_MS);
  sysConfig.flowConfirmTimeMs   = prefs.getULong("flowConfMs", DEFAULT_FLOW_CONFIRM_MS);
  sysConfig.minFlowRateLpm      = prefs.getFloat("minFlow", DEFAULT_MIN_FLOW_LPM);
  sysConfig.tankEmptyDistanceCm = prefs.getFloat("emptyCm", DEFAULT_EMPTY_DIST_CM);
  sysConfig.tankFullDistanceCm  = prefs.getFloat("fullCm", DEFAULT_FULL_DIST_CM);
  prefs.end();
}

void saveConfig() {
  prefs.begin("smartwell", false);
  prefs.putFloat("minLvl", sysConfig.minWaterLevelPct);
  prefs.putFloat("fullLvl", sysConfig.fullWaterLevelPct);
  prefs.putULong("dryMs", sysConfig.dryRunTimeoutMs);
  prefs.putULong("flowConfMs", sysConfig.flowConfirmTimeMs);
  prefs.putFloat("minFlow", sysConfig.minFlowRateLpm);
  prefs.putFloat("emptyCm", sysConfig.tankEmptyDistanceCm);
  prefs.putFloat("fullCm", sysConfig.tankFullDistanceCm);
  prefs.end();
}

// --- KONTROL HARDWARE ---
void setRelay(bool state) {
  if (state && !pumpOn) {
    pumpStartMillis   = millis();
    dryRunCheckMillis = millis();
    dryRunRefLevelPct = waterLevelPct;
    flowConfirmed     = false;
  }
  pumpOn = state;
  bool pinState = RELAY_ACTIVE_HIGH ? state : !state;
  digitalWrite(PIN_RELAY, pinState ? HIGH : LOW);
}

void updateLeds() {
  bool isFullSafe = (waterLevelPct >= sysConfig.fullWaterLevelPct) && !pumpOn && (activeAlarm == "NONE");
  digitalWrite(PIN_LED_GREEN, isFullSafe ? HIGH : LOW);
  digitalWrite(PIN_LED_RED, isFullSafe ? LOW : HIGH);
}

// --- BACA SENSOR HC-SR04 (FILTER MEDIAN 7 SAMPEL) ---
float readUltrasonicMedian() {
  float samples[MEDIAN_SAMPLES];
  int valid = 0;

  for (int i = 0; i < MEDIAN_SAMPLES; i++) {
    digitalWrite(PIN_TRIG, LOW);
    delayMicroseconds(2);
    digitalWrite(PIN_TRIG, HIGH);
    delayMicroseconds(10);
    digitalWrite(PIN_TRIG, LOW);

    long duration = pulseIn(PIN_ECHO, HIGH, 20000);
    if (duration > 0) {
      float d = (duration * 0.0343f) / 2.0f;
      if (d >= ULTRASONIC_MIN_VALID_CM && d <= ULTRASONIC_MAX_VALID_CM) {
        samples[valid++] = d;
      }
    }
    delayMicroseconds(500);
  }

  if (valid == 0) return -1.0f;

  for (int i = 0; i < valid - 1; i++) {
    for (int j = i + 1; j < valid; j++) {
      if (samples[i] > samples[j]) {
        float tmp = samples[i];
        samples[i] = samples[j];
        samples[j] = tmp;
      }
    }
  }
  return samples[valid / 2];
}

// --- PUBLISH STATUS KE REACT DASHBOARD ---
void publishStatus() {
  if (!mqtt.connected()) return;

  JsonDocument doc;
  unsigned long now = millis();
  unsigned long runtimeSec = pumpOn ? (now - pumpStartMillis) / 1000 : 0;
  unsigned long dryElapsed = (pumpOn && activeAlarm == "NONE") ? (now - dryRunCheckMillis) : 0;

  doc["pumpOn"]             = pumpOn;
  doc["waterLevel"]         = round(waterLevelPct * 10.0f) / 10.0f;
  doc["flowRate"]           = round(virtualFlowRate * 10.0f) / 10.0f;
  doc["tankStatus"]         = tankStatus;
  doc["pumpStatus"]         = pumpStatusStr;
  doc["mode"]               = operatingMode;
  doc["alarm"]              = activeAlarm;
  doc["wifiConnected"]      = (WiFi.status() == WL_CONNECTED);
  doc["sensorConnected"]    = sensorConnected;
  doc["uptimeSeconds"]      = now / 1000;
  doc["lastUpdate"]         = now;
  doc["distanceCm"]         = round(distanceCm * 10.0f) / 10.0f;
  doc["pumpRuntimeSeconds"] = runtimeSec;
  doc["flowDetected"]       = (pumpOn && virtualFlowRate >= sysConfig.minFlowRateLpm);
  doc["flowStableSeconds"]  = flowConfirmed ? (sysConfig.flowConfirmTimeMs / 1000) : min(runtimeSec, sysConfig.flowConfirmTimeMs / 1000);
  doc["dryRunElapsedMs"]    = dryElapsed;
  doc["tankFullLockout"]    = tankFullLockout;

  JsonObject cfg = doc["config"].to<JsonObject>();
  cfg["minWaterLevelPct"]    = sysConfig.minWaterLevelPct;
  cfg["fullWaterLevelPct"]   = sysConfig.fullWaterLevelPct;
  cfg["dryRunTimeoutMs"]     = sysConfig.dryRunTimeoutMs;
  cfg["flowConfirmTimeMs"]   = sysConfig.flowConfirmTimeMs;
  cfg["minFlowRateLpm"]      = sysConfig.minFlowRateLpm;
  cfg["tankEmptyDistanceCm"] = sysConfig.tankEmptyDistanceCm;
  cfg["tankFullDistanceCm"]  = sysConfig.tankFullDistanceCm;

  char payload[768];
  serializeJson(doc, payload);
  mqtt.publish(topicStatus.c_str(), payload);
}

// --- CALLBACK PERINTAH MQTT DARI REACT ---
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String msg;
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];
  msg.trim();

  String t = String(topic);
  Serial.println("[MQTT CMD] " + t + " -> " + msg);

  if (t == topicCmdMode) {
    if (msg == "AUTO" || msg == "MANUAL") {
      operatingMode = msg;
    }
  } 
  else if (t == topicCmdPump) {
    if (msg == "ON") {
      if (operatingMode == "MANUAL" && sensorConnected && activeAlarm == "NONE" && !tankFullLockout) {
        setRelay(true);
      }
    } else if (msg == "OFF") {
      setRelay(false);
    }
  } 
  else if (t == topicCmdReset) {
    activeAlarm = "NONE";
    if (operatingMode == "AUTO" && sensorConnected && !tankFullLockout && waterLevelPct <= sysConfig.minWaterLevelPct) {
      setRelay(true);
    }
  } 
  else if (t == topicCmdCal) {
    float d = readUltrasonicMedian();
    if (d > 0) {
      if (msg == "EMPTY" && d > sysConfig.tankFullDistanceCm + 1.0f) {
        sysConfig.tankEmptyDistanceCm = d;
        saveConfig();
      } else if (msg == "FULL" && d < sysConfig.tankEmptyDistanceCm - 1.0f) {
        sysConfig.tankFullDistanceCm = d;
        saveConfig();
      }
    }
  } 
  else if (t == topicCmdSet) {
    JsonDocument doc;
    if (!deserializeJson(doc, msg)) {
      if (doc["minWaterLevelPct"].is<float>())    sysConfig.minWaterLevelPct    = doc["minWaterLevelPct"];
      if (doc["fullWaterLevelPct"].is<float>())   sysConfig.fullWaterLevelPct   = doc["fullWaterLevelPct"];
      if (doc["dryRunTimeoutMs"].is<long>())      sysConfig.dryRunTimeoutMs     = doc["dryRunTimeoutMs"];
      if (doc["flowConfirmTimeMs"].is<long>())    sysConfig.flowConfirmTimeMs   = doc["flowConfirmTimeMs"];
      if (doc["minFlowRateLpm"].is<float>())      sysConfig.minFlowRateLpm      = doc["minFlowRateLpm"];
      if (doc["tankEmptyDistanceCm"].is<float>()) sysConfig.tankEmptyDistanceCm = doc["tankEmptyDistanceCm"];
      if (doc["tankFullDistanceCm"].is<float>())  sysConfig.tankFullDistanceCm  = doc["tankFullDistanceCm"];
      saveConfig();
    }
  }

  publishStatus();
}

void ensureMqttConnected() {
  if (mqtt.connected()) return;
  if (millis() - lastMqttRetryMillis < 3000) return;
  lastMqttRetryMillis = millis();

  if (WiFi.status() != WL_CONNECTED) {
    WiFi.reconnect();
    return;
  }

  String clientId = "SmartWell-ESP32-" + String(random(0xffff), HEX);
  if (mqtt.connect(clientId.c_str())) {
    Serial.println("[MQTT] Terhubung ke " + String(MQTT_BROKER));
    mqtt.subscribe(topicCmdPump.c_str());
    mqtt.subscribe(topicCmdMode.c_str());
    mqtt.subscribe(topicCmdReset.c_str());
    mqtt.subscribe(topicCmdSet.c_str());
    mqtt.subscribe(topicCmdCal.c_str());
    publishStatus();
  }
}

// --- SIKLUS UTAMA KONTROL & KESELAMATAN ---
void processControlLoop() {
  float d = readUltrasonicMedian();

  if (d < 0) {
    sensorConnected = false;
    activeAlarm     = "SENSOR_ERROR";
    tankStatus      = "ERROR";
    pumpStatusStr   = "SENSOR ERROR";
    virtualFlowRate = 0.0f;
    setRelay(false);
    updateLeds();
    return;
  }

  sensorConnected = true;
  distanceCm = d;
  if (activeAlarm == "SENSOR_ERROR") activeAlarm = "NONE";

  float span = sysConfig.tankEmptyDistanceCm - sysConfig.tankFullDistanceCm;
  if (span < 1.0f) span = 1.0f;

  float waterCm = sysConfig.tankEmptyDistanceCm - distanceCm;
  waterCm = constrain(waterCm, 0.0f, span);
  waterLevelPct = (waterCm / span) * 100.0f;

  // Hysteresis Penuh
  if (waterLevelPct >= sysConfig.fullWaterLevelPct) {
    tankFullLockout = true;
    tankStatus      = "FULL";
    if (pumpOn) setRelay(false);
  } else if (waterLevelPct <= sysConfig.minWaterLevelPct) {
    tankFullLockout = false;
    tankStatus      = "LOW";
  } else {
    tankStatus      = "NORMAL";
  }

  // Kontrol Otomatis
  if (activeAlarm != "NONE") {
    setRelay(false);
  } else if (operatingMode == "AUTO") {
    if (!tankFullLockout && waterLevelPct <= sysConfig.minWaterLevelPct) {
      setRelay(true);
    } else if (tankFullLockout) {
      setRelay(false);
    }
  }

  // Proteksi Dry-Run berbasis kenaikan level air (pengganti YF-S201)
  if (pumpOn && activeAlarm == "NONE") {
    unsigned long elapsed = millis() - dryRunCheckMillis;
    if (elapsed >= sysConfig.dryRunTimeoutMs) {
      float risePct = waterLevelPct - dryRunRefLevelPct;
      if (risePct < MIN_LEVEL_RISE_PCT) {
        activeAlarm   = "DRY_RUN_DETECTED";
        pumpStatusStr = "DRY RUN DETECTED";
        virtualFlowRate = 0.0f;
        setRelay(false);
      } else {
        // Air terbukti naik -> konfirmasi aliran stabil
        flowConfirmed   = true;
        virtualFlowRate = max(sysConfig.minFlowRateLpm + 2.5f, risePct * 1.8f);
        dryRunCheckMillis = millis();
        dryRunRefLevelPct = waterLevelPct;
      }
    } else {
      virtualFlowRate = flowConfirmed ? (sysConfig.minFlowRateLpm + 2.5f) : 0.8f;
    }
  } else {
    virtualFlowRate = 0.0f;
  }

  // Penentuan Status Teks Pompa untuk UI React
  if (activeAlarm == "DRY_RUN_DETECTED") {
    pumpStatusStr = "DRY RUN DETECTED";
  } else if (activeAlarm == "SENSOR_ERROR") {
    pumpStatusStr = "SENSOR ERROR";
  } else if (tankFullLockout && !pumpOn) {
    pumpStatusStr = "WATER TANK FULL";
  } else if (pumpOn) {
    unsigned long runMs = millis() - pumpStartMillis;
    if (runMs < 2000) pumpStatusStr = "STARTING";
    else if (!flowConfirmed) pumpStatusStr = "STABILIZING";
    else pumpStatusStr = "PUMP RUNNING NORMAL";
  } else {
    pumpStatusStr = "OFF";
  }

  updateLeds();

  // Serial Monitor Log
  Serial.printf("[%s] Jarak: %.1fcm | Level: %.1f%% | Mode: %s | Pompa: %s (%s)\n",
                mqtt.connected() ? "MQTT-OK" : "OFFLINE",
                distanceCm, waterLevelPct, operatingMode.c_str(),
                pumpOn ? "ON" : "OFF", pumpStatusStr.c_str());
}

void setup() {
  Serial.begin(115200);

  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_RELAY, OUTPUT);
  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_LED_RED, OUTPUT);

  setRelay(false);
  updateLeds();
  loadConfig();

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  espClient.setTimeout(2);
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setBufferSize(1024);
  mqtt.setCallback(onMqttMessage);
}

void loop() {
  ensureMqttConnected();
  if (mqtt.connected()) {
    mqtt.loop();
  }

  if (millis() - lastSensorMillis >= 250) {
    lastSensorMillis = millis();
    processControlLoop();
  }

  if (millis() - lastMqttPubMillis >= 1000) {
    lastMqttPubMillis = millis();
    publishStatus();
  }
}