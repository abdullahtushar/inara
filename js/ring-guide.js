import { escapeHtml, renderShell } from './common.js';
import {
  SIZE_TABLE,
  calculateRingSize,
  toMillimetres
} from '../ring-sizer/ring-engine.js';

async function initRingGuide() {
  await renderShell('ring-guide');

  let measureType = 'circumference';
  let unit = 'mm';

  const inputEl = document.getElementById('rgInput');
  const resultBox = document.getElementById('rgResultBox');
  const tbody = document.querySelector('#rgSizeTable tbody');

  function renderTable(activeSize = null) {
    tbody.innerHTML = SIZE_TABLE.map((row) => {
      const isActive = activeSize !== null && Number(row.size) === Number(activeSize);
      return `
        <tr class="${isActive ? 'active-size-row' : ''}">
          <td><strong>US ${row.size}</strong>${isActive ? ' (Your Match)' : ''}</td>
          <td>${row.diameter.toFixed(2)} mm</td>
          <td>${row.circumference.toFixed(2)} mm</td>
          <td>${(row.circumference / 10).toFixed(2)} cm</td>
          <td>${(row.circumference / 25.4).toFixed(3)} in</td>
        </tr>`;
    }).join('');
  }

  function evaluate() {
    const res = calculateRingSize(inputEl.value, measureType, unit);
    if (!res.ok) {
      resultBox.innerHTML = `
        <span style="font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#fca5a5;">Please check your number</span>
        <div style="font-size:18px;font-weight:700;color:#ffffff;">${escapeHtml(res.message)}</div>
        <div style="font-size:12.5px;color:#bbb;">Typical finger length: 41&ndash;78 mm &middot; Typical ring inside width: 13&ndash;25 mm</div>`;
      renderTable(null);
      return;
    }

    const inputMm = toMillimetres(res.rawInput, unit);
    const exactMatch = SIZE_TABLE.find((s) => Number(s.size) === Number(res.size));

    resultBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div>
          <span style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.1em;color:#aaa;">Your Recommended Ring Size</span>
          <div class="engine-us-badge">US ${res.size}</div>
        </div>
        <span style="padding:4px 10px;border-radius:999px;background:rgba(240,0,32,0.2);color:#ff8a98;font-size:11.5px;font-weight:600;">
          ${res.isEdge ? 'Standard US 3–13 Range' : 'Comfort Fit Match'}
        </span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px;border-radius:10px;background:rgba(255,255,255,0.06);font-size:13px;">
        <div><span style="color:#aaa;display:block;font-size:11px;">Your Entry</span><strong>${inputMm.toFixed(2)} mm</strong></div>
        <div><span style="color:#aaa;display:block;font-size:11px;">Inside Ring Width</span><strong>${res.diameter.toFixed(2)} mm</strong></div>
        <div><span style="color:#aaa;display:block;font-size:11px;">Around Finger</span><strong>${res.circumference.toFixed(2)} mm</strong></div>
        <div><span style="color:#aaa;display:block;font-size:11px;">US ${res.size} Inside Width</span><strong>${exactMatch ? `${exactMatch.diameter.toFixed(2)} mm` : '—'}</strong></div>
      </div>

      <div style="font-size:12.5px;color:#ccc;">
        Between sizes? We round slightly up so your ring slides on comfortably.
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a href="/shop.html" class="btn btn-primary btn-sm">Shop US ${res.size} Rings</a>
        <a href="/ring-sizer/index.html" class="btn btn-outline btn-sm" style="background:transparent;color:#fff;border-color:rgba(255,255,255,0.3);">Try Screen Ring Sizer</a>
      </div>`;
    renderTable(res.size);
  }

  function setTypeAndScroll(type) {
    measureType = type;
    document.querySelectorAll('#rgTypeChips .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.type === type));
    if (type === 'diameter' && (inputEl.value.trim() === '54.4' || inputEl.value.trim() === '৫৪.৪')) {
      inputEl.value = '17.35';
      unit = 'mm';
      document.querySelectorAll('#rgUnitChips .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.unit === 'mm'));
    } else if (type === 'circumference' && inputEl.value.trim() === '17.35') {
      inputEl.value = '54.4';
      unit = 'mm';
      document.querySelectorAll('#rgUnitChips .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.unit === 'mm'));
    }
    evaluate();
    document.getElementById('size-calculator')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    inputEl.focus({ preventScroll: true });
  }

  document.getElementById('jumpToPaperCalc')?.addEventListener('click', () => setTypeAndScroll('circumference'));
  document.getElementById('jumpToRingCalc')?.addEventListener('click', () => setTypeAndScroll('diameter'));

  document.getElementById('rgTypeChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-type]');
    if (!btn) return;
    measureType = btn.dataset.type;
    document.querySelectorAll('#rgTypeChips .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
    evaluate();
  });

  document.getElementById('rgUnitChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-unit]');
    if (!btn) return;
    unit = btn.dataset.unit;
    document.querySelectorAll('#rgUnitChips .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
    evaluate();
  });

  document.getElementById('rgPresets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const [t, u, val] = btn.dataset.preset.split('|');
    measureType = t;
    unit = u;
    inputEl.value = val;
    document.querySelectorAll('#rgTypeChips .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.type === t));
    document.querySelectorAll('#rgUnitChips .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.unit === u));
    evaluate();
  });

  inputEl.addEventListener('input', evaluate);
  evaluate();
}

initRingGuide();
