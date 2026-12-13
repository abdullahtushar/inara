import {
  LIMITS,
  calculateRingSize,
  diameterToCircumference
} from './ring-engine.js';
import {
  CALIBRATION_STORAGE_KEY,
  ISO_CARD_HEIGHT_MM,
  ISO_CARD_WIDTH_MM,
  RULER_LENGTH_INCHES,
  RULER_LENGTH_MM,
  inchesToMM,
  mmToPx,
  pixelsPerMM,
  pxToMm,
  physicalScale
} from './physical-scale.js';

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const CALIBRATION_KEY = CALIBRATION_STORAGE_KEY;
const LEGACY_CALIBRATION_KEY = 'inara-screen-calibration-v4';
const DEFAULT_PX_PER_MM = 96 / 25.4;
const METHOD_NAMES = {
  paper: 'কাগজের ফিতা + screen ruler',
  ring: 'আগের আংটি + calibrated circle',
  manual: 'নিজে লেখা মাপ'
};

function parseSafeReturnTo() {
  try {
    const raw = new URLSearchParams(window.location.search).get('returnTo');
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) return null;
    return trimmed;
  } catch {
    return null;
  }
}

const initialCalibration = loadCalibration();
const initialCardOrientation = preferredCardOrientation();
const initialReturnTo = parseSafeReturnTo();

const state = {
  screen: 'welcome',
  history: ['welcome'],
  pendingDestination: null,
  returnTo: initialReturnTo,
  calibration: initialCalibration,
  previewPxPerMm: initialCalibration?.pxPerMm || DEFAULT_PX_PER_MM,
  cardOrientation: initialCardOrientation,
  manualType: 'circumference',
  manualUnit: 'mm',
  paperLength: 54.4,
  ringDiameter: 17.35,
  result: null,
  resultMethod: ''
};

const screens = [...document.querySelectorAll('.screen')];
const topbar = document.getElementById('topbar');
const backButton = document.getElementById('backButton');
const stepLabel = document.getElementById('stepLabel');
const progressBar = document.getElementById('progressBar');
const calibrationBadge = document.getElementById('calibrationBadge');
const calibrationSlider = document.getElementById('calibrationSlider');
const cardOutline = document.getElementById('cardOutline');
const cardOrientationInstruction = document.getElementById('cardOrientationInstruction');
const calibrationReadout = document.getElementById('calibrationReadout');
const paperSlider = document.getElementById('paperSlider');
const paperValue = document.getElementById('paperValue');
const screenRuler = document.getElementById('screenRuler');
const rulerMarker = document.getElementById('rulerMarker');
const rulerScaleStatus = document.getElementById('rulerScaleStatus');
const tenMmCheck = document.getElementById('tenMmCheck');
const verificationLine = document.getElementById('verificationLine');
const paperCalibrationPrompt = document.getElementById('paperCalibrationPrompt');
const confirmPaperButton = document.getElementById('confirmPaperButton');
const ringSlider = document.getElementById('ringSlider');
const measureCircle = document.getElementById('measureCircle');
const ringDiameterValue = document.getElementById('ringDiameterValue');
const ringCircumferenceValue = document.getElementById('ringCircumferenceValue');
const ringScaleStatus = document.getElementById('ringScaleStatus');
const ringTenMmCheck = document.getElementById('ringTenMmCheck');
const ringCalibrationPrompt = document.getElementById('ringCalibrationPrompt');
const confirmRingButton = document.getElementById('confirmRingButton');
const manualForm = document.getElementById('manualForm');
const manualInput = document.getElementById('manualInput');
const manualError = document.getElementById('manualError');
const toast = document.getElementById('toast');
const rulerTicks = [];
const verificationTicks = [];
let rulerReady = false;
let verificationReady = false;

const progress = {
  method: ['পদ্ধতি বেছে নিন', 25],
  calibration: ['স্ক্রিন ক্যালিব্রেশন', 40],
  verification: ['ক্যালিব্রেশন যাচাই', 48],
  'paper-guide': ['কাগজের ফিতা · ধাপ ১ / ২', 55],
  'paper-ruler': ['কাগজের ফিতা · ধাপ ২ / ২', 82],
  ring: ['আংটি দিয়ে মাপ', 78],
  manual: ['নিজে মাপ লিখুন', 72]
};

function getDeviceOrientation() {
  const type = window.screen.orientation?.type;
  if (type?.startsWith('portrait')) return 'portrait';
  if (type?.startsWith('landscape')) return 'landscape';
  if (typeof window.orientation === 'number') {
    return Math.abs(window.orientation) === 90 ? 'landscape' : 'portrait';
  }
  return window.screen.height >= window.screen.width ? 'portrait' : 'landscape';
}

function preferredCardOrientation() {
  return getDeviceOrientation() === 'portrait' ? 'vertical' : 'horizontal';
}

function screenContext() {
  return {
    devicePixelRatio: window.devicePixelRatio,
    orientation: getDeviceOrientation(),
    visualScale: window.visualViewport?.scale || 1,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height
  };
}

function getStorage() {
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

function calibrationMatchesScreen(calibration) {
  if (!calibration) return false;
  const pxPerMm = calibration.pxPerMm || calibration.pixelsPerMM;
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) return false;
  const context = screenContext();
  return Math.abs(calibration.devicePixelRatio - context.devicePixelRatio) <= 0.01 &&
    Math.abs((calibration.visualScale || 1) - context.visualScale) <= 0.01 &&
    calibration.orientation === context.orientation &&
    calibration.screenWidth === context.screenWidth &&
    calibration.screenHeight === context.screenHeight;
}

function loadCalibration() {
  try {
    const storage = getStorage();
    let saved = null;
    if (storage) {
      const raw = storage.getItem(CALIBRATION_KEY) || storage.getItem(LEGACY_CALIBRATION_KEY);
      if (raw) saved = JSON.parse(raw);
    }
    if (!saved) {
      const sessionRaw = sessionStorage.getItem(CALIBRATION_KEY) || sessionStorage.getItem(LEGACY_CALIBRATION_KEY);
      if (sessionRaw) saved = JSON.parse(sessionRaw);
    }
    if (!saved) return null;
    const pxPerMm = saved.pxPerMm || saved.pixelsPerMM;
    if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) return null;
    saved.pxPerMm = pxPerMm;
    saved.pixelsPerMM = pxPerMm;
    saved.pixelsPerInch = pxPerMm * 25.4;
    if (calibrationMatchesScreen(saved) && saved.verified === true) {
      physicalScale.setPixelsPerMM(pxPerMm, saved.source || 'bank-card', screenContext());
      return saved;
    }
    return null;
  } catch {
    return null;
  }
}

function saveCalibration(pxPerMm, source = 'bank-card', verified = false) {
  const context = screenContext();
  const calibration = {
    pxPerMm,
    pixelsPerMM: pxPerMm,
    pixelsPerInch: pxPerMm * 25.4,
    calibrationStatus: 'calibrated',
    calibrationMethod: source,
    calibrationTimestamp: Date.now(),
    deviceViewport: {
      width: context.screenWidth,
      height: context.screenHeight,
      dpr: context.devicePixelRatio,
      visualScale: context.visualScale || 1
    },
    screenOrientation: context.orientation,
    calibrationVersion: 'v5',
    ...context,
    source,
    verified,
    calibratedAt: Date.now()
  };
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(CALIBRATION_KEY, JSON.stringify(calibration));
    } catch (e) {
      console.warn('Storage save failed:', e);
    }
  }
  try {
    sessionStorage.setItem(CALIBRATION_KEY, JSON.stringify(calibration));
  } catch {}

  physicalScale.setPixelsPerMM(pxPerMm, source, context);
  return calibration;
}

function isCalibrated() {
  return calibrationMatchesScreen(state.calibration) && state.calibration.verified === true;
}

function getActivePixelsPerMM() {
  if (isCalibrated()) {
    const calibratedPxPerMm = state.calibration.pxPerMm || state.calibration.pixelsPerMM;
    if (physicalScale.pixelsPerMM !== calibratedPxPerMm) {
      physicalScale.setPixelsPerMM(calibratedPxPerMm, state.calibration.calibrationMethod || 'bank-card', screenContext());
    }
    state.previewPxPerMm = calibratedPxPerMm;
    return calibratedPxPerMm;
  }
  return state.previewPxPerMm;
}

function invalidateCalibration(message) {
  state.calibration = null;
  state.previewPxPerMm = DEFAULT_PX_PER_MM;
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(CALIBRATION_KEY);
      storage.removeItem(LEGACY_CALIBRATION_KEY);
    } catch {}
  }
  try {
    sessionStorage.removeItem(CALIBRATION_KEY);
    sessionStorage.removeItem(LEGACY_CALIBRATION_KEY);
  } catch {}
  physicalScale.clearCalibration();
  updateCalibrationBadge();
  updatePhysicalScaleUI();
  if (message) showToast(message);
}

function formatBengaliDate(timestamp) {
  if (!timestamp) return 'আজ';
  const d = new Date(timestamp);
  try {
    const day = toBanglaInteger(d.getDate());
    const months = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
    const month = months[d.getMonth()];
    const year = toBanglaInteger(d.getFullYear());
    const hours = toBanglaInteger(d.getHours());
    const minutes = String(d.getMinutes()).padStart(2, '0').replace(/\d/g, digit => BENGALI_DIGITS[Number(digit)]);
    return `${day} ${month} ${year}, ${hours}:${minutes}`;
  } catch {
    return 'আজ';
  }
}

function toBangla(value, decimals = 2) {
  return Number(value).toFixed(decimals).replace(/\d/g, digit => BENGALI_DIGITS[Number(digit)]);
}

function toBanglaInteger(value) {
  return String(Math.round(value)).replace(/\d/g, digit => BENGALI_DIGITS[Number(digit)]);
}

function formatSize(size) {
  return Number.isInteger(size) ? String(size) : size.toFixed(1);
}

function updateCalibrationBadge() {
  calibrationBadge.textContent = isCalibrated() ? 'স্ক্রিন ক্যালিব্রেট করা' : 'স্ক্রিন ক্যালিব্রেট হয়নি';
  calibrationBadge.classList.toggle('ready', isCalibrated());
}

function setScaleStatus(element) {
  const label = element?.querySelector('b');
  if (!element || !label) return;
  element.classList.toggle('preview', !isCalibrated());
  label.textContent = isCalibrated() ? 'স্ক্রিন স্কেল ১:১' : 'ক্যালিব্রেশন প্রয়োজন';
}

function updatePhysicalScaleUI() {
  setScaleStatus(rulerScaleStatus);
  setScaleStatus(ringScaleStatus);
  const calibrated = isCalibrated();
  paperCalibrationPrompt.hidden = calibrated;
  ringCalibrationPrompt.hidden = calibrated;
  confirmPaperButton.disabled = !calibrated;
  confirmRingButton.disabled = !calibrated;
  if (measureCircle) measureCircle.classList.toggle('uncalibrated', !calibrated);

  const deviceCalCard = document.getElementById('deviceCalibrationCard');
  if (deviceCalCard) {
    deviceCalCard.hidden = !calibrated;
    if (calibrated) {
      const methodDate = document.getElementById('methodCalDateText');
      if (methodDate) {
        methodDate.textContent = formatBengaliDate(state.calibration?.calibratedAt);
      }
    }
  }

  const verStatus = document.getElementById('verificationScaleStatus');
  if (verStatus) {
    verStatus.classList.toggle('preview', !calibrated);
    const b = verStatus.querySelector('b');
    if (b) b.textContent = calibrated ? 'স্ক্রিন স্কেল ১:১' : 'যাচাই বাকি';
  }
}

function goTo(name, addToHistory = true) {
  const target = document.querySelector(`[data-screen="${name}"]`);
  if (!target) return;
  screens.forEach(screen => screen.classList.remove('active'));
  target.classList.add('active');
  state.screen = name;
  if (addToHistory && state.history.at(-1) !== name) state.history.push(name);
  topbar.hidden = name === 'welcome' || name === 'result' || name === 'calibration';
  document.body.classList.toggle('calibration-fullscreen-active', name === 'calibration');
  const currentProgress = progress[name];
  if (currentProgress) {
    stepLabel.textContent = currentProgress[0];
    progressBar.style.width = `${currentProgress[1]}%`;
  }
  updateCalibrationBadge();
  updatePhysicalScaleUI();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'calibration') prepareCalibration();
  if (name === 'verification') renderVerification();
  if (name === 'paper-ruler') renderRuler();
  if (name === 'ring') renderCircle();
}

function goBack() {
  if (state.history.length <= 1) return;
  if (state.screen === 'calibration') state.pendingDestination = null;
  state.history.pop();
  goTo(state.history.at(-1), false);
}

function requireCalibration(destination) {
  if (isCalibrated()) {
    goTo(destination);
    return;
  }
  state.pendingDestination = destination;
  showToast('সঠিক physical scale-এর জন্য আগে screen calibration করুন।');
  goTo('calibration');
}

function getCardOrientation() {
  return state.cardOrientation === 'vertical'
    ? { widthMm: ISO_CARD_HEIGHT_MM, heightMm: ISO_CARD_WIDTH_MM, vertical: true }
    : { widthMm: ISO_CARD_WIDTH_MM, heightMm: ISO_CARD_HEIGHT_MM, vertical: false };
}

function prepareCalibration() {
  const orientation = getCardOrientation();
  calibrationSlider.value = String(clamp(state.previewPxPerMm, Number(calibrationSlider.min), Number(calibrationSlider.max)));
  document.querySelectorAll('[data-action="set-card-orientation"]').forEach(button => {
    button.classList.toggle('active', button.dataset.value === state.cardOrientation);
  });
  cardOrientationInstruction.textContent = orientation.vertical
    ? 'ফোনের স্ক্রিনে কার্ডটি খাড়া করে outline-এর ওপর রাখুন।'
    : 'স্ক্রিনে কার্ডটি আড়াআড়ি করে outline-এর ওপর রাখুন।';
  updateCardOutline();
}

function updateCardOutline() {
  const orientation = getCardOrientation();
  const pendingPixelsPerMM = Number(calibrationSlider.value);
  state.previewPxPerMm = pendingPixelsPerMM;
  cardOutline.style.width = `${mmToPx(orientation.widthMm, pendingPixelsPerMM)}px`;
  cardOutline.style.height = `${mmToPx(orientation.heightMm, pendingPixelsPerMM)}px`;
  cardOutline.style.borderRadius = `${mmToPx(3.18, pendingPixelsPerMM)}px`;
  calibrationReadout.textContent = 'কার্ডের outline বাস্তব কার্ডের সঙ্গে মিলিয়ে নিন';
}

function confirmCalibration() {
  const orientation = getCardOrientation();
  const displayedReferenceLengthPx = cardOutline.getBoundingClientRect().width;
  const pxPerMm = pixelsPerMM(displayedReferenceLengthPx, orientation.widthMm);
  state.calibration = saveCalibration(pxPerMm, 'bank-card', true);
  state.previewPxPerMm = pxPerMm;
  updateCalibrationBadge();
  updatePhysicalScaleUI();
  showToast('আপনার ডিভাইসের মাপ সফলভাবে ক্যালিব্রেট হয়েছে।');
  goTo('verification');
}

function renderVerification() {
  if (!verificationReady) {
    const fragment = document.createDocumentFragment();
    for (let mm = 0; mm <= 50; mm += 10) {
      const tick = document.createElement('span');
      tick.className = 'verification-tick major';
      const label = document.createElement('em');
      label.textContent = `${mm} mm`;
      tick.append(label);
      verificationTicks.push({ node: tick, mm });
      fragment.append(tick);
    }
    verificationLine.append(fragment);
    verificationReady = true;
  }
  verificationLine.style.width = `${mmToPx(50, state.previewPxPerMm)}px`;
  verificationTicks.forEach(({ node, mm }) => {
    node.style.left = `${mmToPx(mm, state.previewPxPerMm)}px`;
  });
  const dateElem = document.getElementById('calibrationDateText');
  if (dateElem) {
    dateElem.textContent = formatBengaliDate(state.calibration?.calibratedAt || Date.now());
  }
  const statusElem = document.getElementById('calibrationStatusText');
  if (statusElem) {
    statusElem.textContent = `${toBangla(state.previewPxPerMm, 2)} px/mm (১:১ স্কেল)`;
  }
}

function confirmVerification() {
  state.calibration = saveCalibration(state.previewPxPerMm, 'bank-card-and-ruler', true);
  updateCalibrationBadge();
  updatePhysicalScaleUI();
  showToast('আপনার ডিভাইসের মাপ সফলভাবে ক্যালিব্রেট হয়েছে।');
  if (state.history.at(-1) === 'verification') state.history.pop();
  if (state.history.at(-1) === 'calibration') state.history.pop();
  const nextScreen = state.pendingDestination || 'method';
  state.pendingDestination = null;
  goTo(nextScreen, state.history.at(-1) !== nextScreen);
}

function recalibrate() {
  state.calibration = null;
  const storage = getStorage();
  if (storage) {
    try { storage.removeItem(CALIBRATION_KEY); } catch {}
  }
  try { sessionStorage.removeItem(CALIBRATION_KEY); } catch {}
  physicalScale.clearCalibration();
  updateCalibrationBadge();
  updatePhysicalScaleUI();
  if (state.history.at(-1) === 'verification') state.history.pop();
  goTo('calibration', false);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function adjustRange(input, delta) {
  const next = clamp(Number(input.value) + Number(delta), Number(input.min), Number(input.max));
  const decimals = (String(input.step).split('.')[1] || '').length;
  input.value = next.toFixed(decimals);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function renderRulerSvg(pxPerMm) {
  const rulerWidthMM = RULER_LENGTH_MM; // 139.70 mm = 5.5 inches
  const rulerWidthPx = mmToPx(rulerWidthMM, pxPerMm);
  const heightPx = 112;

  let svg = `<svg class="ruler-svg" width="${rulerWidthPx}" height="${heightPx}" viewBox="0 0 ${rulerWidthPx} ${heightPx}" preserveAspectRatio="none" style="display:block;width:${rulerWidthPx}px;height:${heightPx}px;">`;

  // Zero starting line (Full height)
  svg += `<line x1="0" y1="0" x2="0" y2="${heightPx}" stroke="#151210" stroke-width="2.5"/>`;
  svg += `<text x="0" y="44" font-size="10" font-family="'Hind Siliguri', sans-serif" font-weight="700" text-anchor="middle" fill="#151210">0</text>`;
  svg += `<text x="14" y="44" font-size="9" font-family="'Hind Siliguri', sans-serif" font-weight="700" fill="#b81224">cm</text>`;

  // Metric ticks (0 to 139.7 mm)
  for (let mm = 1; mm < 140; mm += 1) {
    if (mm > rulerWidthMM) break;
    const x = mmToPx(mm, pxPerMm);
    if (mm % 10 === 0) {
      svg += `<line x1="${x}" y1="0" x2="${x}" y2="30" stroke="#151210" stroke-width="1.5"/>`;
      svg += `<text x="${x}" y="44" font-size="10" font-family="'Hind Siliguri', sans-serif" font-weight="600" text-anchor="middle" fill="#151210">${mm / 10}</text>`;
    } else if (mm % 5 === 0) {
      svg += `<line x1="${x}" y1="0" x2="${x}" y2="20" stroke="#443e39" stroke-width="1"/>`;
    } else {
      svg += `<line x1="${x}" y1="0" x2="${x}" y2="12" stroke="#77706a" stroke-width="0.75"/>`;
    }
  }

  // End mark at 139.70 mm (5.5 inches)
  const endX = mmToPx(rulerWidthMM, pxPerMm);
  svg += `<line x1="${endX}" y1="0" x2="${endX}" y2="${heightPx}" stroke="#b81224" stroke-width="2"/>`;
  svg += `<text x="${endX - 5}" y="58" font-size="9" font-family="'Hind Siliguri', sans-serif" font-weight="700" text-anchor="end" fill="#b81224">5.5" · 139.7 mm</text>`;

  // Imperial markings (bottom edge, 0 to 5.5 inches)
  svg += `<text x="14" y="74" font-size="9" font-family="'Hind Siliguri', sans-serif" font-weight="700" fill="#b81224">inch</text>`;
  svg += `<text x="0" y="74" font-size="10" font-family="'Hind Siliguri', sans-serif" font-weight="700" text-anchor="middle" fill="#151210">0</text>`;

  // Every 1/8 inch
  for (let eighth = 1; eighth <= 44; eighth += 1) {
    const inch = eighth / 8;
    const mm = inch * 25.4;
    if (mm > rulerWidthMM) break;
    const x = mmToPx(mm, pxPerMm);

    if (eighth % 8 === 0) {
      // Full inch mark (every 1 inch)
      const inchLabel = String(eighth / 8);
      svg += `<line x1="${x}" y1="80" x2="${x}" y2="${heightPx}" stroke="#151210" stroke-width="1.5"/>`;
      svg += `<text x="${x}" y="74" font-size="10" font-family="'Hind Siliguri', sans-serif" font-weight="600" text-anchor="middle" fill="#151210">${inchLabel}</text>`;
    } else if (eighth % 4 === 0) {
      // Half-inch mark (every 0.5 inch)
      svg += `<line x1="${x}" y1="87" x2="${x}" y2="${heightPx}" stroke="#332e2b" stroke-width="1.2"/>`;
      if (eighth === 44) {
        svg += `<text x="${x}" y="74" font-size="9" font-family="'Hind Siliguri', sans-serif" font-weight="600" text-anchor="middle" fill="#332e2b">5½</text>`;
      }
    } else if (eighth % 2 === 0) {
      // Quarter-inch mark
      svg += `<line x1="${x}" y1="94" x2="${x}" y2="${heightPx}" stroke="#665f59" stroke-width="0.8"/>`;
    } else {
      // Eighth-inch mark
      svg += `<line x1="${x}" y1="99" x2="${x}" y2="${heightPx}" stroke="#8a837d" stroke-width="0.6"/>`;
    }
  }

  svg += `</svg>`;
  return svg;
}

function prepareRulerTicks() {
  if (rulerReady) return;
  rulerReady = true;
}

function renderRuler() {
  prepareRulerTicks();
  const pxPerMm = getActivePixelsPerMM();
  const rulerWidthPx = mmToPx(RULER_LENGTH_MM, pxPerMm);
  screenRuler.style.width = `${rulerWidthPx}px`;
  tenMmCheck.style.width = `${mmToPx(10, pxPerMm)}px`;

  let svgContainer = document.getElementById('rulerSvgContainer');
  if (!svgContainer) {
    svgContainer = document.createElement('div');
    svgContainer.id = 'rulerSvgContainer';
    svgContainer.style.position = 'absolute';
    svgContainer.style.inset = '0';
    svgContainer.style.pointerEvents = 'none';
    screenRuler.prepend(svgContainer);
  }
  svgContainer.innerHTML = renderRulerSvg(pxPerMm);

  updatePaperMeasurement();
  requestAnimationFrame(() => {
    const scroll = document.getElementById('rulerScroll');
    const tooWide = screenRuler.getBoundingClientRect().width > scroll.clientWidth + 1;
    document.querySelector('.fine-hint').textContent = tooWide
      ? '৫.৫ ইঞ্চি (১৩৯.৭০ mm) রুলার দেখতে স্ক্রিনটি ডানে-বামে scroll করুন। Slider ধীরে সরিয়ে সূক্ষ্মভাবে মিলাতে পারবেন।'
      : 'Slider ধীরে সরিয়ে ০.০৫ mm করে সূক্ষ্মভাবে মিলাতে পারবেন।';
  });
}

function updatePaperMeasurement() {
  state.paperLength = Number(paperSlider.value);
  const mm = state.paperLength;
  const cm = mm / 10;
  const inch = mm / 25.4;
  if (paperValue) paperValue.textContent = `${toBangla(mm)} mm`;
  const paperValueMm = document.getElementById('paperValueMm');
  if (paperValueMm) paperValueMm.textContent = `${toBangla(mm)} mm`;
  const paperValueCm = document.getElementById('paperValueCm');
  if (paperValueCm) paperValueCm.textContent = `${toBangla(cm, 2)} cm`;
  const paperValueInch = document.getElementById('paperValueInch');
  if (paperValueInch) paperValueInch.textContent = `${toBangla(inch, 2)} in`;
  if (rulerMarker) rulerMarker.style.left = `${mmToPx(state.paperLength, getActivePixelsPerMM())}px`;
}

function renderCircle() {
  updateRingMeasurement();
}

function updateRingMeasurement() {
  state.ringDiameter = Number(ringSlider.value);
  const pxPerMm = getActivePixelsPerMM();
  const circumference = diameterToCircumference(state.ringDiameter);
  const diameterPx = mmToPx(state.ringDiameter, pxPerMm);
  measureCircle.style.width = `${diameterPx}px`;
  measureCircle.style.height = `${diameterPx}px`;
  if (ringTenMmCheck) ringTenMmCheck.style.width = `${mmToPx(10, pxPerMm)}px`;
  ringDiameterValue.textContent = `${toBangla(state.ringDiameter)} mm`;
  ringCircumferenceValue.textContent = `${toBangla(circumference)} mm`;
}

function setManualType(type) {
  state.manualType = type;
  document.querySelectorAll('[data-action="set-manual-type"]').forEach(button => button.classList.toggle('active', button.dataset.value === type));
  document.getElementById('manualBadge').textContent = type === 'circumference' ? 'আঙুলের পরিধি' : 'আংটির ভেতরের ব্যাস';
  document.getElementById('manualLabel').textContent = type === 'circumference'
    ? 'আপনার আঙুলের চারপাশের মাপ লিখুন'
    : 'আপনার আংটির ভেতরের ব্যাস লিখুন';
  document.getElementById('manualInstructions').innerHTML = type === 'circumference'
    ? '<li>কাগজের ফিতা আঙুলে পেঁচিয়ে দুই দাগের মধ্যবর্তী দৈর্ঘ্য লিখুন।</li><li>মাপটি খুব টাইট বা ঢিলা করবেন না।</li>'
    : '<li>আংটির এক ভেতরের প্রান্ত থেকে বিপরীত ভেতরের প্রান্ত পর্যন্ত মাপুন।</li><li>আংটির বাইরের ব্যাস লিখবেন না।</li>';
  state.manualUnit = 'mm';
  document.querySelectorAll('[data-action="set-manual-unit"]').forEach(button => button.classList.toggle('active', button.dataset.value === 'mm'));
  updateManualInput();
}

function setManualUnit(unit) {
  state.manualUnit = unit;
  document.querySelectorAll('[data-action="set-manual-unit"]').forEach(button => button.classList.toggle('active', button.dataset.value === unit));
  updateManualInput();
}

function updateManualInput() {
  const circumference = state.manualType === 'circumference';
  const placeholders = circumference
    ? { mm: 'যেমন: ৫৪.৪', cm: 'যেমন: ৫.৪৪', inch: 'যেমন: ২.১৪' }
    : { mm: 'যেমন: ১৭.৩৫', cm: 'যেমন: ১.৭৩৫', inch: 'যেমন: ০.৬৮৩' };
  manualInput.value = '';
  manualInput.placeholder = placeholders[state.manualUnit];
  document.getElementById('manualUnitLabel').textContent = state.manualUnit;
  document.getElementById('manualHelp').textContent = circumference
    ? 'যেমন: ৫৪.৪ mm, ৫.৪৪ cm বা ২.১৪ inch'
    : 'শুধু আংটির ভেতরের ফাঁকা অংশের সরাসরি ব্যাস লিখুন।';
  manualError.hidden = true;
}

function submitManual() {
  if (!manualInput.value.trim()) {
    showManualError('অনুগ্রহ করে আপনার মাপ লিখুন।');
    return;
  }
  const result = calculateRingSize(manualInput.value, state.manualType, state.manualUnit);
  if (!result.ok) {
    showManualError(result.error === 'range'
      ? 'মাপটি গ্রহণযোগ্য সীমার বাইরে। আবার মাপ নিয়ে চেষ্টা করুন।'
      : 'সঠিক একটি মাপ লিখুন।');
    return;
  }
  manualError.hidden = true;
  showResult(result, 'manual');
}

function showManualError(message) {
  manualError.textContent = message;
  manualError.hidden = false;
  manualInput.focus();
}

function showResult(result, method) {
  if (!result?.ok) {
    showToast('আপনার দেওয়া মাপটি যাচাই করা যাচ্ছে না। অনুগ্রহ করে আবার চেষ্টা করুন।');
    return;
  }
  state.result = result;
  state.resultMethod = method;
  const size = formatSize(result.size);
  document.getElementById('resultSize').textContent = size;
  document.getElementById('resultSentence').textContent = `আপনার দেওয়া মাপ অনুযায়ী আপনার জন্য সবচেয়ে কাছের সাইজ হলো US ${size}।`;
  document.getElementById('resultCircumference').textContent = `${toBangla(result.circumference)} মিমি`;
  document.getElementById('resultDiameter').textContent = `${toBangla(result.diameter)} মিমি`;
  document.getElementById('resultRecommended').textContent = `US ${size}`;
  document.getElementById('resultMethod').textContent = `পদ্ধতি: ${METHOD_NAMES[method]}`;
  const returnBtn = document.getElementById('returnToProductBtn');
  const orderFacebookBtn = document.getElementById('orderFacebookBtn');
  if (returnBtn) {
    if (state.returnTo) {
      returnBtn.textContent = `এই সাইজ (US ${size}) প্রোডাক্টে ব্যবহার করুন`;
      returnBtn.hidden = false;
      if (orderFacebookBtn) orderFacebookBtn.hidden = true;
    } else {
      returnBtn.hidden = true;
      if (orderFacebookBtn) orderFacebookBtn.hidden = false;
    }
  }
  goTo('result');
}

function returnToProduct() {
  if (!state.result) return;
  const size = formatSize(state.result.size);
  const diameter = state.result.diameter.toFixed(2);
  const circumference = state.result.circumference.toFixed(2);
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({
        type: 'inara-ring-size-selected',
        size,
        diameterMm: Number(diameter),
        circumferenceMm: Number(circumference)
      }, window.location.origin);
    }
  } catch {}
  if (state.returnTo) {
    const url = new URL(state.returnTo, window.location.origin);
    url.searchParams.set('measuredSize', size);
    url.searchParams.set('measuredDiameter', diameter);
    url.searchParams.set('measuredCircumference', circumference);
    window.location.assign(url.pathname + url.search + url.hash);
  }
}

function resultShareText() {
  if (!state.result) return '';
  return `INARA আংটির মাপের ফলাফল\nপ্রস্তাবিত সাইজ: US ${formatSize(state.result.size)}\nআঙুলের পরিধি: ${state.result.circumference.toFixed(2)} mm\nআংটির ভেতরের ব্যাস: ${state.result.diameter.toFixed(2)} mm`;
}

async function shareResult() {
  const text = resultShareText();
  if (navigator.share) {
    try {
      await navigator.share({ title: 'আমার INARA Ring Size', text });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('ফলাফলটি কপি হয়েছে। এখন সহজেই শেয়ার করতে পারবেন।');
  } catch {
    showToast('ফলাফল শেয়ার করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }
}

function measureAgain() {
  state.result = null;
  state.history = ['method'];
  manualInput.value = '';
  manualError.hidden = true;
  goTo('method', false);
}

let toastTimer;
function showToast(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('show');
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3400);
}

document.addEventListener('click', event => {
  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const { action } = trigger.dataset;
  if (action === 'start') goTo('method');
  if (action === 'choose-paper') goTo('paper-guide');
  if (action === 'choose-ring') goTo('ring');
  if (action === 'choose-manual' || action === 'manual-fallback') {
    state.pendingDestination = null;
    goTo('manual');
  }
  if (action === 'choose-calibration') {
    state.pendingDestination = null;
    goTo('calibration');
  }
  if (action === 'open-calibration') {
    state.pendingDestination = trigger.dataset.return || 'method';
    goTo('calibration');
  }
  if (action === 'set-card-orientation') {
    state.cardOrientation = trigger.dataset.value;
    prepareCalibration();
  }
  if (action === 'exit-calibration') goBack();
  if (action === 'adjust-calibration') adjustRange(calibrationSlider, trigger.dataset.delta);
  if (action === 'confirm-calibration') confirmCalibration();
  if (action === 'confirm-verification') confirmVerification();
  if (action === 'recalibrate') recalibrate();
  if (action === 'paper-next') goTo('paper-ruler');
  if (action === 'adjust-paper') adjustRange(paperSlider, trigger.dataset.delta);
  if (action === 'confirm-paper') {
    if (!isCalibrated()) return showToast('আগে screen calibration সম্পন্ন করুন।');
    showResult(calculateRingSize(state.paperLength, 'circumference'), 'paper');
  }
  if (action === 'adjust-ring') adjustRange(ringSlider, trigger.dataset.delta);
  if (action === 'confirm-ring') {
    if (!isCalibrated()) return showToast('আগে screen calibration সম্পন্ন করুন।');
    showResult(calculateRingSize(state.ringDiameter, 'diameter'), 'ring');
  }
  if (action === 'set-manual-type') setManualType(trigger.dataset.value);
  if (action === 'set-manual-unit') setManualUnit(trigger.dataset.value);
  if (action === 'share') shareResult();
  if (action === 'return-to-product') returnToProduct();
  if (action === 'measure-again') measureAgain();
});

calibrationSlider.addEventListener('input', updateCardOutline);
paperSlider.addEventListener('input', updatePaperMeasurement);
ringSlider.addEventListener('input', updateRingMeasurement);
manualForm.addEventListener('submit', event => {
  event.preventDefault();
  submitManual();
});
backButton.addEventListener('click', goBack);

let resizeTimer;
function handleScreenChange() {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const invalidScale = state.calibration && !calibrationMatchesScreen(state.calibration);
    if (invalidScale) {
      invalidateCalibration('Zoom, orientation বা display scaling বদলেছে—আবার screen calibration করুন।');
      state.cardOrientation = preferredCardOrientation();
      if (state.screen === 'verification') {
        goTo('calibration');
        return;
      }
    }
    if (state.screen === 'calibration') prepareCalibration();
    if (state.screen === 'paper-ruler') renderRuler();
    if (state.screen === 'ring') renderCircle();
  }, 180);
}
window.addEventListener('resize', handleScreenChange);
window.addEventListener('orientationchange', handleScreenChange);
window.visualViewport?.addEventListener('resize', handleScreenChange);

updateCalibrationBadge();
updatePhysicalScaleUI();
updatePaperMeasurement();
updateRingMeasurement();
