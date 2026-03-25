// src/lib/AppLogger.js
// Simple logging utility to control console output globally

class AppLogger {
  static enabled = true;

  static log(...args) {
    if (AppLogger.enabled) console.log(...args);
  }

  static warn(...args) {
    if (AppLogger.enabled) console.warn(...args);
  }

  static error(...args) {
    if (AppLogger.enabled) console.error(...args);
  }

  static info(...args) {
    if (AppLogger.enabled) console.info(...args);
  }

  static debug(...args) {
    if (AppLogger.enabled) console.debug(...args);
  }
}

export default AppLogger;
