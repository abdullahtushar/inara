export const SIZE_TABLE = Object.freeze([
  { size: 3, diameter: 14.1, circumference: 44.2 },
  { size: 3.5, diameter: 14.5, circumference: 45.5 },
  { size: 4, diameter: 14.9, circumference: 46.8 },
  { size: 4.5, diameter: 15.3, circumference: 48.0 },
  { size: 5, diameter: 15.7, circumference: 49.3 },
  { size: 5.5, diameter: 16.1, circumference: 50.6 },
  { size: 6, diameter: 16.5, circumference: 51.9 },
  { size: 6.5, diameter: 16.9, circumference: 53.1 },
  { size: 7, diameter: 17.3, circumference: 54.4 },
  { size: 7.5, diameter: 17.7, circumference: 55.7 },
  { size: 8, diameter: 18.1, circumference: 57.0 },
  { size: 8.5, diameter: 18.5, circumference: 58.3 },
  { size: 9, diameter: 18.9, circumference: 59.5 },
  { size: 9.5, diameter: 19.4, circumference: 60.8 },
  { size: 10, diameter: 19.8, circumference: 62.1 },
  { size: 10.5, diameter: 20.2, circumference: 63.4 },
  { size: 11, diameter: 20.6, circumference: 64.6 },
  { size: 11.5, diameter: 21.0, circumference: 65.9 },
  { size: 12, diameter: 21.4, circumference: 67.2 },
  { size: 12.5, diameter: 21.8, circumference: 68.5 },
  { size: 13, diameter: 22.2, circumference: 69.7 }
]);

export const LIMITS = Object.freeze({
  circumference: Object.freeze({ min: SIZE_TABLE[0].circumference, max: SIZE_TABLE.at(-1).circumference }),
  diameter: Object.freeze({ min: SIZE_TABLE[0].diameter, max: SIZE_TABLE.at(-1).diameter })
});

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';

export function normalizeNumber(value) {
  return String(value ?? '')
    .trim()
    .replace(/[০-৯]/g, digit => BENGALI_DIGITS.indexOf(digit))
    .replace(/,/g, '.')
    .replace(/\s+/g, '');
}

export function parsePositiveNumber(value) {
  const normalized = normalizeNumber(value);
  if (!normalized || !/^\d*\.?\d+$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function toMillimetres(value, unit) {
  if (unit === 'mm') return value;
  if (unit === 'cm') return value * 10;
  if (unit === 'inch') return value * 25.4;
  throw new RangeError(`Unsupported unit: ${unit}`);
}

export function circumferenceToDiameter(circumference) {
  return circumference / Math.PI;
}

export function diameterToCircumference(diameter) {
  return diameter * Math.PI;
}

export function closestSize(value, property) {
  if (!['circumference', 'diameter'].includes(property)) throw new RangeError('Unknown measurement type');
  let winner = SIZE_TABLE[0];
  let smallestDistance = Infinity;
  const tieTolerance = 1e-9;
  for (const entry of SIZE_TABLE) {
    const distance = Math.abs(entry[property] - value);
    if (distance < smallestDistance - tieTolerance ||
      (Math.abs(distance - smallestDistance) <= tieTolerance && entry.size > winner.size)) {
      winner = entry;
      smallestDistance = distance;
    }
  }
  return winner;
}

export function calculateRingSize(value, type, unit = 'mm') {
  const numeric = typeof value === 'number' ? value : parsePositiveNumber(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { ok: false, error: 'invalid' };
  }
  if (!['circumference', 'diameter'].includes(type)) {
    return { ok: false, error: 'type' };
  }
  let millimetres;
  try {
    millimetres = toMillimetres(numeric, unit);
  } catch {
    return { ok: false, error: 'unit' };
  }
  const range = LIMITS[type];
  if (millimetres < range.min || millimetres > range.max) {
    return { ok: false, error: 'range', min: range.min, max: range.max };
  }
  const circumference = type === 'circumference' ? millimetres : diameterToCircumference(millimetres);
  const diameter = type === 'diameter' ? millimetres : circumferenceToDiameter(millimetres);
  const match = closestSize(millimetres, type);
  return {
    ok: true,
    type,
    measuredMm: millimetres,
    circumference,
    diameter,
    size: match.size
  };
}

export {
  pixelsPerMM as calculatePxPerMm,
  mmToPx as millimetresToPixels,
  pxToMm as pixelsToMillimetres
} from './physical-scale.js';
