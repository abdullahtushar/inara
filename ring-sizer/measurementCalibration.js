/**
 * INARA — Universal Physical Measurement Calibration System
 * Central Calibration Engine
 */

export const ISO_CARD_WIDTH_MM = 85.60;
export const ISO_CARD_HEIGHT_MM = 53.98;
export const RULER_LENGTH_INCHES = 5.5;
export const RULER_LENGTH_MM = 5.5 * 25.4; // 139.70 mm
export const CALIBRATION_VERSION = 'v5';
export const CALIBRATION_STORAGE_KEY = 'inara-device-calibration-v5';

function requirePositive(value, label) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be positive`);
  }
  return value;
}

export function inchesToMM(inches) {
  return inches * 25.4;
}

export function pixelsPerMM(displayedReferenceLengthPx, knownPhysicalLengthMM) {
  return requirePositive(displayedReferenceLengthPx, 'Displayed reference length') /
    requirePositive(knownPhysicalLengthMM, 'Known physical length');
}

export function mmToPx(mm, pxPerMM) {
  if (!Number.isFinite(mm) || mm < 0) throw new RangeError('Millimetres must not be negative');
  return mm * requirePositive(pxPerMM, 'Pixels per millimetre');
}

export function pxToMm(px, pxPerMM) {
  if (!Number.isFinite(px) || px < 0) throw new RangeError('Pixels must not be negative');
  return px / requirePositive(pxPerMM, 'Pixels per millimetre');
}

export function inchToPx(inches, pxPerMM) {
  if (!Number.isFinite(inches) || inches < 0) throw new RangeError('Inches must not be negative');
  return inches * 25.4 * requirePositive(pxPerMM, 'Pixels per millimetre');
}

export function cmToPx(cm, pxPerMM) {
  if (!Number.isFinite(cm) || cm < 0) throw new RangeError('Centimetres must not be negative');
  return cm * 10 * requirePositive(pxPerMM, 'Pixels per millimetre');
}

function getStorage() {
  if (typeof window === 'undefined') return null;
  try {
    const testKey = '__inara_storage_test__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return window.localStorage;
  } catch {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }
}

export function validateCalibration(calibration, context) {
  if (!calibration || !Number.isFinite(calibration.pixelsPerMM) || calibration.pixelsPerMM <= 0) {
    return false;
  }
  if (!context) return true;

  const dprMatch = Math.abs(calibration.deviceViewport.dpr - context.devicePixelRatio) <= 0.01;
  const zoomMatch = Math.abs((calibration.deviceViewport.visualScale || 1) - (context.visualScale || 1)) <= 0.01;
  const orientationMatch = calibration.screenOrientation === context.orientation;
  const screenWidthMatch = Math.abs(calibration.deviceViewport.width - context.screenWidth) <= 2;
  const screenHeightMatch = Math.abs(calibration.deviceViewport.height - context.screenHeight) <= 2;

  return dprMatch && zoomMatch && orientationMatch && screenWidthMatch && screenHeightMatch;
}

export const calibrationEngine = {
  pixelsPerMM: null,
  pixelsPerInch: null,
  calibrationStatus: 'uncalibrated', // 'uncalibrated' | 'calibrated' | 'invalidated'
  calibrationMethod: null, // 'bank-card' | 'bank-card-and-ruler'
  calibrationTimestamp: null,
  deviceViewport: null,
  screenOrientation: null,
  calibrationVersion: CALIBRATION_VERSION,

  setPixelsPerMM(val, method = 'bank-card', context = null) {
    const pxPerMM = requirePositive(val, 'Pixels per millimetre');
    this.pixelsPerMM = pxPerMM;
    this.pixelsPerInch = pxPerMM * 25.4;
    this.calibrationStatus = 'calibrated';
    this.calibrationMethod = method;
    this.calibrationTimestamp = Date.now();
    if (context) {
      this.deviceViewport = {
        width: context.screenWidth,
        height: context.screenHeight,
        dpr: context.devicePixelRatio,
        visualScale: context.visualScale || 1
      };
      this.screenOrientation = context.orientation;
    }
    return this;
  },

  mmToPx(mm) {
    if (!this.pixelsPerMM) throw new Error('Screen calibration required');
    return mmToPx(mm, this.pixelsPerMM);
  },

  pxToMm(px) {
    if (!this.pixelsPerMM) throw new Error('Screen calibration required');
    return pxToMm(px, this.pixelsPerMM);
  },

  inchToPx(inches) {
    if (!this.pixelsPerMM) throw new Error('Screen calibration required');
    return inchToPx(inches, this.pixelsPerMM);
  },

  cmToPx(cm) {
    if (!this.pixelsPerMM) throw new Error('Screen calibration required');
    return cmToPx(cm, this.pixelsPerMM);
  },

  getCalibration() {
    const storage = getStorage();
    if (!storage) return null;
    try {
      const data = storage.getItem(CALIBRATION_STORAGE_KEY);
      if (!data) return null;
      const parsed = JSON.parse(data);
      if (parsed && Number.isFinite(parsed.pixelsPerMM) && parsed.pixelsPerMM > 0) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  },

  saveCalibration(pxPerMm, method = 'bank-card', verified = true, context = null) {
    const storage = getStorage();
    this.setPixelsPerMM(pxPerMm, method, context);
    const payload = {
      pixelsPerMM: this.pixelsPerMM,
      pixelsPerInch: this.pixelsPerInch,
      calibrationStatus: 'calibrated',
      calibrationMethod: method,
      calibrationTimestamp: this.calibrationTimestamp,
      deviceViewport: this.deviceViewport || {
        width: typeof window !== 'undefined' ? window.screen.width : 0,
        height: typeof window !== 'undefined' ? window.screen.height : 0,
        dpr: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
        visualScale: typeof window !== 'undefined' ? (window.visualViewport?.scale || 1) : 1
      },
      screenOrientation: this.screenOrientation || (typeof window !== 'undefined' ? (window.screen.width < window.screen.height ? 'portrait' : 'landscape') : 'portrait'),
      calibrationVersion: CALIBRATION_VERSION,
      verified
    };

    if (storage) {
      try {
        storage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(payload));
      } catch (e) {
        console.warn('Storage save error:', e);
      }
    }
    return payload;
  },

  validateCalibration(context) {
    const saved = this.getCalibration();
    if (!saved) return false;
    return validateCalibration(saved, context);
  },

  clearCalibration() {
    this.pixelsPerMM = null;
    this.pixelsPerInch = null;
    this.calibrationStatus = 'uncalibrated';
    this.calibrationMethod = null;
    this.calibrationTimestamp = null;
    this.deviceViewport = null;
    this.screenOrientation = null;

    const storage = getStorage();
    if (storage) {
      try {
        storage.removeItem(CALIBRATION_STORAGE_KEY);
      } catch (e) {
        console.warn('Storage clear error:', e);
      }
    }
  }
};

export const physicalScale = calibrationEngine;
export const getCalibration = () => calibrationEngine.getCalibration();
export const saveCalibration = (pxPerMm, method, verified, context) => calibrationEngine.saveCalibration(pxPerMm, method, verified, context);
export const clearCalibration = () => calibrationEngine.clearCalibration();

