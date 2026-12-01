#ifndef SMART_WELL_CONFIG_H
#define SMART_WELL_CONFIG_H

// ============================================================================
// WI-FI CONFIGURATION
// ============================================================================
#define WIFI_SSID               "YOUR_WIFI_SSID"
#define WIFI_PASSWORD           "YOUR_WIFI_PASSWORD"
#define WIFI_CONNECT_TIMEOUT_MS 15000UL
#define WIFI_RECONNECT_INTERVAL_MS 10000UL

// ============================================================================
// HTTP SERVER CONFIGURATION
// ============================================================================
#define HTTP_SERVER_PORT        80

// ============================================================================
// HARDWARE PIN CONFIGURATION (ESP32 DevKit V1)
// ============================================================================
#define PIN_ULTRASONIC_TRIG     5    // JSN-SR04T TRIG
#define PIN_ULTRASONIC_ECHO     18   // JSN-SR04T ECHO (use voltage divider if 5V echo!)
#define PIN_FLOW_SENSOR         27   // YF-S201 Water Flow Sensor pulse input
#define PIN_PUMP_RELAY          26   // Relay module control pin

// ============================================================================
// RELAY POLARITY
// Set to false for Active-LOW relay modules (most common optocoupler relays).
// Set to true  for Active-HIGH relay modules.
// ============================================================================
#define RELAY_ACTIVE_HIGH       false

// ============================================================================
// SENSOR CALIBRATION & HARDWARE LIMITS
// ============================================================================
// Distance measured by JSN-SR04T from sensor face to water surface (in cm)
#define DEFAULT_TANK_EMPTY_DISTANCE_CM  150.0f
#define DEFAULT_TANK_FULL_DISTANCE_CM   20.0f

// JSN-SR04T valid measurement bounds (cm)
#define ULTRASONIC_MIN_VALID_CM 15.0f
#define ULTRASONIC_MAX_VALID_CM 450.0f
#define ULTRASONIC_ECHO_TIMEOUT_US 30000UL
#define ULTRASONIC_SAMPLE_INTERVAL_MS 200UL
#define ULTRASONIC_MAX_FAIL_COUNT 5

// YF-S201 calibration factor: Pulse frequency (Hz) = 7.5 * Flow rate (L/min)
#define FLOW_CALIBRATION_FACTOR 7.5f
#define FLOW_SAMPLE_INTERVAL_MS 1000UL

// ============================================================================
// DEFAULT PUMP CONTROL & SAFETY THRESHOLDS
// ============================================================================
#define DEFAULT_MIN_WATER_LEVEL_PCT     30.0f   // Pump auto-start threshold (%)
#define DEFAULT_FULL_WATER_LEVEL_PCT    95.0f   // Pump auto-stop threshold (%)
#define DEFAULT_DRY_RUN_TIMEOUT_MS      5000UL  // 5 seconds startup grace period
#define DEFAULT_FLOW_CONFIRM_TIME_MS    10000UL // 10 seconds stable flow confirmation
#define DEFAULT_MIN_FLOW_RATE_LPM       1.5f    // Minimum valid water flow (L/min)

// Activity log ring buffer size stored in ESP32 RAM
#define MAX_ACTIVITY_LOGS       25

#endif // SMART_WELL_CONFIG_H
