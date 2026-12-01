#ifndef CONFIG_H
#define CONFIG_H

// --- KONFIGURASI WI-FI (SESUAIKAN DENGAN HOTSPOT / WI-FI ANDA) ---
#define WIFI_SSID       "localhost"
#define WIFI_PASSWORD   "phprunadmin"

// --- KONFIGURASI MQTT BROKER ---
#define MQTT_BROKER     "broker.emqx.io"
#define MQTT_PORT       1883
#define MQTT_PREFIX     "smartwell/qolbun"

// --- PINOUT HARDWARE AKTUAL (TANPA OLED & TANPA YF-S201) ---
#define PIN_TRIG        33
#define PIN_ECHO        32
#define PIN_RELAY       26
#define PIN_LED_GREEN   14
#define PIN_LED_RED     27

// --- KONFIGURASI RELAY & SENSOR HC-SR04 ---
#define RELAY_ACTIVE_HIGH       true
#define ULTRASONIC_MIN_VALID_CM 1.5f
#define ULTRASONIC_MAX_VALID_CM 400.0f
#define MEDIAN_SAMPLES          7

// --- DEFAULT THRESHOLD & KALIBRASI (DISIMPAN PERMANEN DI NVS) ---
#define DEFAULT_MIN_WATER_PCT   15.0f
#define DEFAULT_FULL_WATER_PCT  100.0f
#define DEFAULT_DRY_RUN_MS      8000UL
#define DEFAULT_FLOW_CONFIRM_MS 5000UL
#define DEFAULT_MIN_FLOW_LPM    1.5f
#define DEFAULT_EMPTY_DIST_CM   16.0f
#define DEFAULT_FULL_DIST_CM    1.0f

// --- DETEKSI DRY-RUN TANPA SENSOR YF-S201 ---
#define MIN_LEVEL_RISE_PCT      2.0f

#endif