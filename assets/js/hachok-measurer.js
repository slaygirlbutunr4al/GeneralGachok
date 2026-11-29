/**
 * Стікі-віджет майстра «Нитковимірювач» (ЛР №11)
 * Проєкт: «Генерал Гачок»
 * Реальний трекінг мишки (X+ вправо, X- вліво), коефіцієнт px/см для кожної пряжі, запис у Supabase.
 */
(function () {
  const SUPABASE_URL = 'https://aviukajqbzmgbtwjijmk.supabase.co';
  const SUPABASE_ANON_KEY =
    window.HACHOK_SUPABASE_ANON_KEY ||
    'sb_publishable_lkqx0Wf0GyBdsd4u69Sryg_BELv1YHM';

  const db =
    window.supabaseClient ||
    (window.supabase
      ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
      : null);

  const STEPS = ['splash', 'menu', 'yarn', 'stitch', 'calc', 'actual'];

  const LIMITS = {
    maxCm: 500000,
    maxSkeinLength: 5000,
    maxSkeinCount: 200,
    defaultStitchCount: 20, // 10 ПП + стібки у вибірці 10×2
  };

  // !!! Підставте свої значення, якщо коди інші (поля NOT NULL у БД, а в інтерфейсі їх немає)
  const DEFAULT_THICKNESS_CATEGORY = 3; // yarn.thickness_category
  const PROJECT_STATUS_ACTIVE = 0; // project.project_status для нового проєкту

  const HOOK_SIZES = [1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0, 3.25, 3.5, 3.75, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 8.0, 9.0, 10.0];

  const LOGO_SRC = 'assets/icons/logo.svg'; // іконка на заставці (шлях від кореня сайту)

  const MIN_CALIB_PX = 20;
  const CALIB_STORAGE_KEY = 'hachok_px_per_cm_v1';
  

  const state = {
    isOpen: false,
    step: 'splash',
    patternId: null,
    projectId: null,
    patternName: 'Обрана схема',
    mouseConnected: false,
    // --- Сенсор ---
    tracking: false,
    locked: false,
    unadjusted: null, // true — сирий рух без прискорення ОС
    defaultPxPerCm: 96 / 2.54, // стартовий коефіцієнт, доки пряжу не відкалібровано
    calibrations: {}, // { 'назва пряжі (lowercase)': px/см }
    activeYarnKey: '',
    calibrationCm: 100,
    measuredPx: 0, // X+ додає, X- віднімає
    lastDeltaX: 0,
    // --- Пряжа ---
    yarnName: '',
    skeinMeters: 100,
    skeinCount: 1,
    // --- Стібок ---
    selectedHook: '',
    selectedStitchId: '',
    selectedYarnId: '',
    stitchSampleCount: LIMITS.defaultStitchCount,
    // --- Розрахунок / факт ---
    calcYarnId: '',
    calcDone: false,
    calculatedMeters: 0,
    calculatedSkeins: 0,
    calcStatusText: '',
    usedMeters: 0,
    // --- Довідники ---
    stitches: [],
    yarns: [],
    statusMessage: '',
    statusType: 'info',
  };

  const $ = (id) => document.getElementById(id);

  function getMobileCalibWarning() {
    if (!isMobileDevice()) return '';
    return `<div class="hm-note" style="border-color:#991b1b;background:#fef2f2;color:#7f1d1d;">На телефоні трекінг мишки та калібрування сенсора не працюють — скористайтесь ПК або введіть значення вручну.</div>`;
  }

   function isMobileDevice() {
  return window.matchMedia('(max-width: 768px)').matches ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}
const MOBILE_CALIB_WARN = isMobileDevice()
  ? `<div class="hm-note" style="border-color:#991b1b;background:#fef2f2;color:#7f1d1d;">На телефоні трекінг мишки та калібрування сенсора не працюють — скористайтесь ПК або введіть значення вручну.</div>`
  : '';
  function safeNum(val, fallback = 0, min = -Infinity, max = Infinity) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function yarnKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  function skeinWord(n) {
    const a = n % 10;
    const b = n % 100;
    if (a === 1 && b !== 11) return 'моток';
    if (a >= 2 && a <= 4 && !(b >= 12 && b <= 14)) return 'мотки';
    return 'мотків';
  }

  function loadCalibrations() {
    try {
      const raw = localStorage.getItem(CALIB_STORAGE_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      if (obj && typeof obj === 'object') state.calibrations = obj;
    } catch (_) {}
  }

  function setYarnCalibration(name, pxPerCm) {
    const v = safeNum(pxPerCm, 0, 0.01, 100000);
    if (!v) return;
    state.calibrations[yarnKey(name)] = v;
    try {
      localStorage.setItem(CALIB_STORAGE_KEY, JSON.stringify(state.calibrations));
    } catch (_) {}
  }

  // коефіцієнт пряжі = (пікселі за 100 см) / 100
  function getPxPerCm() {
    const v = state.calibrations[state.activeYarnKey];
    return v > 0 ? v : state.defaultPxPerCm;
  }

  function hasCalibration(key) {
    return state.calibrations[key] > 0;
  }

  function getMeasuredCm() {
    return safeNum(state.measuredPx / getPxPerCm(), 0, 0, LIMITS.maxCm);
  }

  function formatMetersCm(totalCm) {
    const cleanCm = safeNum(totalCm, 0, 0, LIMITS.maxCm);
    const meters = Math.floor(cleanCm / 100);
    const cm = Math.floor(cleanCm % 100);
    return `${String(meters).padStart(2, '0')} m / ${String(cm).padStart(2, '0')} cm`;
  }

  function escapeText(str = '') {
    return String(str)
      .replace(/&/g, '&' + 'amp;')
      .replace(/</g, '&' + 'lt;')
      .replace(/>/g, '&' + 'gt;')
      .replace(/"/g, '&' + 'quot;')
      .replace(/'/g, '&' + '#39;');
  }

  function getCurrentUser() {
    try {
      const raw = localStorage.getItem('hachok_user') || sessionStorage.getItem('hachok_user');
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function yarnById(id) {
    return state.yarns.find((y) => String(y.id_yarn) === String(id));
  }

  function currentSkeinLength() {
    const y = state.yarns.find((yy) => yarnKey(yy.name_yarn) === state.activeYarnKey);
    return safeNum(y?.skein_length, state.skeinMeters || 100, 1, LIMITS.maxSkeinLength);
  }

  loadCalibrations();

  // ───────────────────────── ТРЕКІНГ МИШКИ ─────────────────────────

  let rafPending = false;
  function scheduleReadouts() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      updateLiveReadouts();
    });
  }

  function applySensorDeltaPx(dx) {
    const d = safeNum(dx, 0, -5000, 5000);
    if (d === 0) return;
    state.lastDeltaX = d;
    state.measuredPx = safeNum(state.measuredPx + d, 0, 0, 1e8);
    scheduleReadouts();
  }

  function applySensorDeltaCm(deltaCm) {
    const cm = safeNum(deltaCm, 0, -5000, 5000);
    if (cm === 0) return;
    applySensorDeltaPx(cm * getPxPerCm());
  }

  function resetSensor() {
    state.measuredPx = 0;
    state.lastDeltaX = 0;
    updateLiveReadouts();
  }

  document.addEventListener(
    'mousemove',
    (e) => {
      state.mouseConnected = true;
      if (state.tracking) applySensorDeltaPx(e.movementX || 0);
    },
    { passive: true }
  );

  function startTracking() {
    state.tracking = true;
    const zone = $('hm-track-zone');
    if (zone && zone.requestPointerLock) {
      const fallback = () => {
        state.unadjusted = false;
        try {
          const p2 = zone.requestPointerLock();
          if (p2 && p2.catch) p2.catch(() => {});
        } catch (_) {}
        updateTrackerUi();
      };
      try {
        // сирий рух без прискорення ОС (Chrome/Edge); інші браузери ігнорують опцію
        const p = zone.requestPointerLock({ unadjustedMovement: true });
        state.unadjusted = !!(p && p.then);
        if (p && p.catch) {
          p.catch((err) => {
            if (err && err.name === 'NotSupportedError') fallback();
          });
        }
      } catch (_) {
        fallback();
      }
    }
    updateTrackerUi();
  }

  function stopTracking() {
    state.tracking = false;
    if (document.pointerLockElement) document.exitPointerLock();
    state.locked = false;
    updateTrackerUi();
  }

  function toggleTracking() {
    state.tracking ? stopTracking() : startTracking();
  }

  document.addEventListener('pointerlockchange', () => {
    const zone = $('hm-track-zone');
    if (zone && document.pointerLockElement === zone) {
      state.locked = true;
    } else if (state.locked) {
      state.locked = false;
      state.tracking = false;
    }
    updateTrackerUi();
  });

  // Пробіл — почати/завершити вимірювання (як у макеті)
  function spaceGuard(e) {
    if (!state.isOpen || e.code !== 'Space') return false;
    if (!['yarn', 'stitch', 'actual'].includes(state.step)) return false;
    const t = e.target;
    const tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return false;
    return true;
  }
  document.addEventListener('keydown', (e) => {
    if (!spaceGuard(e)) return;
    e.preventDefault();
    if (!e.repeat) toggleTracking();
  });
  document.addEventListener('keyup', (e) => {
    if (spaceGuard(e)) e.preventDefault(); // щоб сфокусована кнопка не спрацьовувала вдруге
  });

  function trackerZoneHtml(showCoef) {
    return `
      <button type="button" id="hm-track-zone" class="hm-track-zone" aria-pressed="false">
        <div id="hm-track-title" class="hm-track-title"></div>
        <div id="hm-track-dx" class="hm-track-dx">X</div>
        <div id="hm-track-hint" class="hm-track-hint"></div>
        ${showCoef ? '<div id="hm-track-coef" class="hm-track-hint" style="font-weight:700"></div>' : ''}
      </button>
    `;
  }

  function bindTracker() {
    $('hm-track-zone')?.addEventListener('click', (e) => {
      toggleTracking();
      e.currentTarget.blur();
    });
    updateTrackerUi();
  }

  function updateTrackerUi() {
    const zone = $('hm-track-zone');
    if (!zone) return;
    zone.classList.toggle('hm-tracking', state.tracking);
    zone.setAttribute('aria-pressed', String(state.tracking));
    const title = $('hm-track-title');
    const hint = $('hm-track-hint');
    if (title) title.textContent = state.tracking ? '■ ЗАПИС ІДЕ — клік або пробіл, щоб зупинити' : '▶ КЛІК АБО ПРОБІЛ, ЩОБ ПОЧАТИ ЗАПИС';
    if (hint) {
      hint.textContent = state.tracking
        ? 'Рухайте мишку: → додає (X+), ← віднімає (X−). Esc — вихід.' +
          (state.unadjusted === false ? ' ⚠ Прискорення ОС активне: рухайтесь рівно і в одному темпі.' : '')
        : 'Мишка = датчик нитки. Рух вправо — X+, вліво — X−.';
    }
    updateLiveReadouts();
  }

  // ───────────────────────── UI ХЕЛПЕРИ ─────────────────────────

  function setFeedback(msg, type = 'info') {
    state.statusMessage = msg;
    state.statusType = type;
    const box = $('hm-feedback');
    if (!box) return;
    if (!msg) {
      box.classList.add('hidden');
      box.textContent = '';
      return;
    }
    const palette =
      type === 'error'
        ? 'bg-red-50 border-red-700 text-red-900'
        : type === 'success'
        ? 'bg-emerald-50 border-emerald-700 text-emerald-900'
        : 'bg-[#FAF4E8] border-[#343E19] text-[#343E19]';
    box.className = `text-xs font-medium p-2.5 border ${palette} mb-3`;
    box.textContent = msg;
  }

  function notifyDataUpdated() {
    window.dispatchEvent(new CustomEvent('hachok:data-updated'));
  }

  function dbError(err) {
    console.error('Помилка БД:', err);
    setFeedback(`Помилка запису в БД: ${err?.message || err}`, 'error');
  }

  async function loadReferenceData() {
    if (!db) return;
    const user = getCurrentUser();
    try {
      const stitchP = db.from('stitch').select('id_stitch, name_stitch').order('id_stitch', { ascending: true });
      const yarnQ = db.from('yarn').select('id_yarn, name_yarn, skein_length, skein_count');
      const yarnP = user?.id_user ? yarnQ.eq('id_user', Number(user.id_user)) : yarnQ.limit(20);
      const [stRes, yrRes] = await Promise.all([stitchP, yarnP]);
      if (!stRes.error && Array.isArray(stRes.data)) state.stitches = stRes.data;
      if (!yrRes.error && Array.isArray(yrRes.data)) state.yarns = yrRes.data;

      // коефіцієнти px/см з БД (локальні мають пріоритет)
      if (state.yarns.length) {
        const { data, error } = await db
          .from('calibration')
          .select('id_yarn, pixel_per_sm, last_check_date')
          .in('id_yarn', state.yarns.map((y) => y.id_yarn))
          .order('last_check_date', { ascending: false });
        if (!error && Array.isArray(data)) {
          const seen = new Set();
          data.forEach((c) => {
            if (seen.has(c.id_yarn)) return;
            seen.add(c.id_yarn);
            const k = yarnKey(yarnById(c.id_yarn)?.name_yarn);
            if (k && !hasCalibration(k) && c.pixel_per_sm > 0) state.calibrations[k] = c.pixel_per_sm;
          });
        }
      }

      if (state.projectId) {
        const { data: pr } = await db
          .from('project')
          .select('forecast_length, actual_length, id_yarn, id_pattern')
          .eq('id_project', Number(state.projectId))
          .single();
        if (pr) {
          state.usedMeters = safeNum(pr.actual_length, 0, 0);
          state.calculatedMeters = safeNum(pr.forecast_length, 0, 0);
          state.calcDone = state.calculatedMeters > 0;
          state.calcYarnId = String(pr.id_yarn);
          if (!state.patternId) state.patternId = pr.id_pattern;
        }
      }

      if (state.patternId) {
        const { data: patData } = await db
          .from('pattern')
          .select('name_pattern')
          .eq('id_pattern', Number(state.patternId))
          .single();
        if (patData?.name_pattern) state.patternName = patData.name_pattern;
      }
    } catch (err) {
      console.error('Не вдалося завантажити довідники:', err);
    }
  }

  function injectStylesAndDom() {
    if ($('hachok-measurer-root')) return;

    const style = document.createElement('style');
    style.id = 'hachok-measurer-styles';
    style.textContent = `
      #hachok-measurer-fab {
        position: fixed; right: 20px; bottom: 20px; z-index: 60;
        background: #343E19; color: #D9B868; border: 2px solid #D9B868;
        box-shadow: 0 10px 24px rgba(30, 37, 27, 0.28);
        padding: 10px 16px; font-family: 'Cormorant Garamond', serif;
        font-weight: 700; font-size: 15px; letter-spacing: 0.08em;
        text-transform: uppercase; display: inline-flex; align-items: center;
        gap: 8px; cursor: pointer; transition: transform 0.2s ease, background-color 0.2s ease;
      }
      #hachok-measurer-fab:hover { background: #1E251B; transform: translateY(-2px); }
      #hachok-measurer-drawer {
        position: fixed; right: 20px; bottom: 74px; z-index: 65;
        width: min(390px, calc(100vw - 24px)); max-height: calc(100vh - 96px);
        overflow-y: auto; background: #F2E8D5; color: #1A1A1A;
        border: 2px solid #343E19; outline: 2px solid #D9B868; outline-offset: -5px;
        box-shadow: 0 18px 40px rgba(26, 26, 26, 0.35); font-family: 'Noto Serif', serif;
      }
      #hachok-measurer-drawer.hidden { display: none; }
      .hm-ornament-title {
        display: inline-block; border: 1px solid #343E19; background: #FAF4E8;
        padding: 4px 14px; font-family: 'Cormorant Garamond', serif; font-weight: 700;
        font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; color: #343E19;
      }
      .hm-btn-dark {
        width: 100%; background: #343E19; color: #D9B868; border: 1px solid #D9B868;
        padding: 10px 14px; font-family: 'Cormorant Garamond', serif; font-weight: 700;
        font-size: 14px; letter-spacing: 0.08em; text-transform: uppercase; cursor: pointer;
        transition: background-color 0.2s ease, color 0.2s ease;
      }
      .hm-btn-dark:hover { background: #1E251B; color: #FAF4E8; }
      .hm-menu-item {
        width: 100%; background: #FAF4E8; border: 1px solid #343E19; padding: 8px 10px;
        display: flex; align-items: center; gap: 10px; text-align: left;
        font-size: 13px; font-weight: 600; color: #343E19; cursor: pointer;
        transition: background-color 0.15s ease;
      }
      .hm-menu-item:hover { background: #E8DEC7; }
      .hm-menu-num {
        width: 22px; height: 22px; border-radius: 9999px; border: 1px solid #343E19;
        display: inline-flex; align-items: center; justify-content: center;
        font-size: 11px; font-weight: 700; flex-shrink: 0;
      }
      .hm-meter-box { background: #FAF4E8; border: 1px solid #D9B868; padding: 10px 12px; text-align: center; }
      .hm-nav-arrow {
        flex: 1; background: #FAF4E8; border: 1px solid #343E19; color: #343E19;
        padding: 6px 10px; font-family: 'Cormorant Garamond', serif; font-weight: 700;
        font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; cursor: pointer;
      }
      .hm-nav-arrow:hover { background: #D9B868; }
      .hm-field {
        width: 100%; padding: 8px; font-size: 12px; background: #FAF4E8;
        border: 1px solid #343E19; color: #343E19;
      }
      .hm-note { padding: 8px; background: #FAF4E8; border: 1px solid #343E19; font-size: 11px; text-align: center; color: #343E19; }
      .hm-track-zone {
        width: 100%; min-height: 92px; background: #FAF4E8; border: 2px dashed #343E19;
        color: #343E19; padding: 10px; text-align: center; cursor: pointer;
        display: flex; flex-direction: column; justify-content: center; gap: 4px;
        user-select: none; transition: background-color 0.15s ease;
      }
      .hm-track-zone:hover { background: #E8DEC7; }
      .hm-track-zone.hm-tracking { background: #E3EDCF; border-style: solid; border-color: #2F6B2F; }
      .hm-track-title { font-family: 'Cormorant Garamond', serif; font-weight: 700; font-size: 14px; letter-spacing: 0.06em; }
      .hm-track-dx { font-family: 'Cormorant Garamond', serif; font-weight: 700; font-size: 18px; }
      .hm-track-hint { font-size: 10px; color: #6E6658; line-height: 1.3; }
    `;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = 'hachok-measurer-root';
    root.innerHTML = `
      <button type="button" id="hachok-measurer-fab" aria-expanded="false" aria-controls="hachok-measurer-drawer">
        <i class="fas fa-ruler-combined" aria-hidden="true"></i>
        <span>Нитковимірювач</span>
      </button>

      <aside id="hachok-measurer-drawer" class="hidden p-4" role="dialog" aria-label="Майстер Нитковимірювач">
        <div class="flex items-center justify-between pb-2 mb-3 border-b border-[#343E19]/30">
          <span class="text-xs font-bold uppercase tracking-wider text-[#343E19]">
            <i class="fas fa-compass-drafting mr-1 text-[#D9B868]" aria-hidden="true"></i>
            Нитковимірювач • Крок <span id="hm-step-label"></span>
          </span>
          <button type="button" id="hm-close-btn" class="text-[#343E19] hover:text-black px-1.5 py-0.5 text-base font-bold" aria-label="Закрити віджет">×</button>
        </div>

        <div id="hm-feedback" class="hidden"></div>
        <div id="hm-body"></div>

        <div id="hm-nav" class="flex items-center gap-2 mt-4 pt-3 border-t border-[#343E19]/25">
          <button type="button" id="hm-prev-btn" class="hm-nav-arrow" aria-label="Попередній крок">&lt; НАЗАД</button>
          <button type="button" id="hm-next-btn" class="hm-nav-arrow" aria-label="Наступний крок">ДАЛІ &gt;</button>
        </div>
      </aside>
    `;
    document.body.appendChild(root);

    $('hachok-measurer-fab')?.addEventListener('click', () => {
      if (state.isOpen) closeWidget();
      else openWidget({ step: state.step || 'splash' });
    });
    $('hm-close-btn')?.addEventListener('click', closeWidget);
    $('hm-prev-btn')?.addEventListener('click', () => {
      const idx = STEPS.indexOf(state.step);
      if (idx > 0) goToStep(STEPS[idx - 1]);
    });
    $('hm-next-btn')?.addEventListener('click', () => {
      const idx = STEPS.indexOf(state.step);
      if (idx < STEPS.length - 1) goToStep(STEPS[idx + 1]);
    });
  }

  function updateLiveReadouts() {
    const meterVal = $('hm-live-meter');
    if (meterVal) meterVal.textContent = formatMetersCm(getMeasuredCm());

    const pxEl = $('hm-live-px');
    if (pxEl) pxEl.textContent = `${Math.round(state.measuredPx)} px`;

    const coefEl = $('hm-track-coef');
    if (coefEl) {
      coefEl.textContent = hasCalibration(state.activeYarnKey)
        ? `Коеф.: ${getPxPerCm().toFixed(2)} px/см • пряжа «${state.activeYarnKey}»`
        : `Коеф.: ${getPxPerCm().toFixed(2)} px/см (стандартний — відкалібруйте пряжу)`;
    }

    const dxEl = $('hm-track-dx');
    if (dxEl) {
      const d = state.lastDeltaX;
      const arrow = d > 0 ? '→ X+' : d < 0 ? '← X−' : 'X';
      dxEl.textContent = `${arrow} ${d > 0 ? '+' : ''}${Math.round(d)} px • Σ ${Math.round(state.measuredPx)} px`;
    }

    const usedEl = $('hm-used-val');
    if (usedEl) {
      const used = Number((state.usedMeters + getMeasuredCm() / 100).toFixed(2));
      const rem = Math.max(0, Number((state.calculatedMeters - used).toFixed(2)));
      const perSkein = currentSkeinLength();
      const usedSk = Math.ceil(used / perSkein);
      const remSk = Math.ceil(rem / perSkein);
      usedEl.textContent = `${used} m`;
      $('hm-rem-val').textContent = `${rem} m`;
      $('hm-used-sk').textContent = `${usedSk} ${skeinWord(usedSk)}`;
      $('hm-rem-sk').textContent = `${remSk} ${skeinWord(remSk)}`;
    }
  }

  function meterBoxHtml() {
    return `
      <div class="hm-meter-box">
        <div class="text-[10px] font-bold tracking-widest uppercase text-[#6E6658]">METERAGE</div>
        <div id="hm-live-meter" class="font-heading font-bold text-xl text-[#343E19]">${formatMetersCm(getMeasuredCm())}</div>
        <div class="text-[10px] text-emerald-700 font-bold">• Live</div>
      </div>
    `;
  }

  const SPACE_NOTE = `<div class="hm-note">Зафіксуйте мишку та натисніть пробіл щоб завершити/почати вимірювання</div>`;

  // ───────────────────────── РЕНДЕР КРОКІВ ─────────────────────────

  function renderStep() {
    injectStylesAndDom();
    const body = $('hm-body');
    if (!body) return;

    const stepLabel = $('hm-step-label');
    if (stepLabel) stepLabel.textContent = `${STEPS.indexOf(state.step) + 1}/${STEPS.length}`;
    const nav = $('hm-nav');
    if (nav) nav.style.display = state.step === 'splash' ? 'none' : '';
    const next = $('hm-next-btn');
    if (next) next.style.display = state.step === STEPS[STEPS.length - 1] ? 'none' : '';

    setFeedback(state.statusMessage, state.statusType);

    if (state.step === 'splash') {
      body.innerHTML = `
        <div class="text-center space-y-3 py-2">
          <div class="w-24 h-24 mx-auto rounded-full border-2 border-[#343E19] bg-[#FAF4E8] flex items-center justify-center overflow-hidden shadow-sm">
            <img src="${LOGO_SRC}" alt="Генерал Гачок" class="w-16 h-16 object-contain">
          </div>
          <h3 class="font-heading font-bold text-2xl tracking-widest uppercase text-[#343E19]">НИТКОВИМІРЮВАЧ</h3>
          <button type="button" id="hm-how-fix-btn" class="px-3 py-1 bg-[#FAF4E8] border border-[#343E19] text-[11px] font-bold uppercase text-[#343E19]">
            &lt; ЯК ЗАФІКСУВАТИ МИШКУ?
          </button>
          <div class="pt-2"><button type="button" id="hm-start-cal-btn" class="hm-btn-dark">ПОЧАТИ КАЛІБРУВАННЯ</button></div>
        </div>
      `;
      $('hm-how-fix-btn')?.addEventListener('click', () => {
        setFeedback('Закріпіть мишку нерухомо так, щоб нитка проходила повз її датчик. Рух нитки — це рух мишки: вправо X+, вліво X−. Пробіл — почати/завершити вимірювання.', 'info');
      });
      $('hm-start-cal-btn')?.addEventListener('click', () => goToStep('menu'));
      return;
    }

    if (state.step === 'menu') {
      body.innerHTML = `
        <div class="space-y-3">
          <div class="text-center"><span class="hm-ornament-title">НИТКОВИМІРЮВАЧ</span></div>
          <p class="text-xs text-center font-semibold text-[#343E19]">Оберіть, що ви хочете зробити</p>
          <div class="space-y-2">
            <button type="button" data-menu-jump="check" class="hm-menu-item"><span class="hm-menu-num">1</span><span>Перевірити підключення мишки</span></button>
            ${getMobileCalibWarning()}
            <button type="button" data-menu-jump="yarn" class="hm-menu-item"><span class="hm-menu-num">2</span><span>Калібрування пряжі</span></button>
              ${getMobileCalibWarning()}
            <button type="button" data-menu-jump="stitch" class="hm-menu-item"><span class="hm-menu-num">3</span><span>Калібрування стібка (10×2)</span></button>
              ${getMobileCalibWarning()}
            <button type="button" data-menu-jump="calc" class="hm-menu-item"><span class="hm-menu-num">4</span><span>Розрахунок пряжі</span></button>
            
            <button type="button" data-menu-jump="actual" class="hm-menu-item"><span class="hm-menu-num">5</span><span>Відслідковування фактичної довжини</span></button>
            ${getMobileCalibWarning()}
            </div>
          <button type="button" id="hm-create-proj-btn" class="hm-btn-dark mt-1">СТВОРИТИ ПРОЄКТ</button>
        </div>
      `;
      body.querySelectorAll('[data-menu-jump]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.dataset.menuJump;
          if (target === 'check') {
            setFeedback(
              state.mouseConnected
                ? 'Мишку виявлено: події руху надходять. Перейдіть до калібрування.'
                : 'Рух мишки ще не виявлено — порухайте мишкою і натисніть ще раз.',
              state.mouseConnected ? 'success' : 'error'
            );
            return;
          }
          goToStep(target);
        });
      });
      $('hm-create-proj-btn')?.addEventListener('click', () => goToStep('calc'));
      return;
    }

    if (state.step === 'yarn') {
      body.innerHTML = `
        <div class="space-y-3">
          <div class="text-center"><span class="hm-ornament-title">КАЛІБРУВАННЯ ПРЯЖІ</span></div>
          <p class="text-xs text-center text-[#343E19] leading-relaxed">Відміряйте 100 см пряжі та проведіть цей відрізок через вимірювач</p>
         ${getMobileCalibWarning()}
          <div class="grid grid-cols-2 gap-2">
            <input id="hm-yarn-name" type="text" list="hm-yarn-names" value="${escapeText(state.yarnName)}" placeholder="додати назву пряжі..." class="hm-field">
            <datalist id="hm-yarn-names">${state.yarns.map((y) => `<option value="${escapeText(y.name_yarn)}"></option>`).join('')}</datalist>
            <input id="hm-skein-len" type="number" min="1" max="${LIMITS.maxSkeinLength}" value="${state.skeinMeters}" placeholder="Кількість метрів у мотку" class="hm-field">
          </div>
          <input id="hm-skein-count" type="number" min="1" max="${LIMITS.maxSkeinCount}" step="1" value="${state.skeinCount}" placeholder="Кількість моткiв" class="hm-field" style="display:block;width:55%;margin:0 auto">
          <div class="hm-meter-box">
            <div class="text-[10px] font-bold tracking-widest uppercase text-[#6E6658]">РУХ СЕНСОРА</div>
            <div id="hm-live-px" class="font-heading font-bold text-xl text-[#343E19]">${Math.round(state.measuredPx)} px</div>
            <div class="text-[10px] text-emerald-700 font-bold">• Live</div>
          </div>
          ${trackerZoneHtml(false)}
          ${SPACE_NOTE}
          <button type="button" id="hm-save-yarn-btn" class="hm-btn-dark">ЗБЕРЕГТИ ПРЯЖУ</button>
        </div>
      `;
      bindTracker();
      $('hm-save-yarn-btn')?.addEventListener('click', saveYarn);
      return;
    }

    if (state.step === 'stitch') {
      if (!state.selectedYarnId && state.activeYarnKey) {
        const y = state.yarns.find((yy) => yarnKey(yy.name_yarn) === state.activeYarnKey);
        if (y) state.selectedYarnId = String(y.id_yarn);
      }
      const opt = (val, label, sel) => `<option value="${val}" ${sel ? 'selected' : ''}>${label}</option>`;
      const hookOptions =
        `<option value="" disabled ${state.selectedHook ? '' : 'selected'}>Оберіть гачок</option>` +
        HOOK_SIZES.map((h) => opt(h, `${h} мм`, String(h) === String(state.selectedHook))).join('');
      const yarnOptions =
        `<option value="" disabled ${state.selectedYarnId ? '' : 'selected'}>Оберіть пряжу</option>` +
        state.yarns.map((y) => opt(y.id_yarn, escapeText(y.name_yarn), String(y.id_yarn) === String(state.selectedYarnId))).join('');
      const stitchOptions =
        `<option value="" disabled ${state.selectedStitchId ? '' : 'selected'}>Оберіть стібок</option>` +
        state.stitches.map((s) => opt(s.id_stitch, escapeText(s.name_stitch), String(s.id_stitch) === String(state.selectedStitchId))).join('');

      body.innerHTML = `
        <div class="space-y-3">
          <div class="text-center"><span class="hm-ornament-title">КАЛІБРУВАННЯ СТІБКА</span></div>
          <p class="text-xs text-center text-[#343E19] leading-relaxed">Встановивши нитку у вимірювач, зв'яжіть 1 ряд з 10 повітряних петель, 2 ряди «Стібка»</p>
          ${getMobileCalibWarning()}
          <div class="grid grid-cols-2 gap-2">
            <select id="hm-hook-select" class="hm-field">${hookOptions}</select>
            <select id="hm-stitch-yarn-select" class="hm-field">${yarnOptions}</select>
          </div>
          <select id="hm-stitch-select" class="hm-field">${stitchOptions}</select>
          ${meterBoxHtml()}
          ${trackerZoneHtml(true)}
          ${SPACE_NOTE}
          <button type="button" id="hm-reset-stitch-cm" class="w-full py-1.5 px-2.5 text-xs font-bold bg-[#FAF4E8] border border-[#343E19] text-[#343E19]">Скинути (0)</button>
          <button type="button" id="hm-save-stitch-btn" class="hm-btn-dark">ЗБЕРЕГТИ СТІБОК</button>
        </div>
      `;

      const syncStitchYarn = () => {
        const y = yarnById($('hm-stitch-yarn-select')?.value);
        if (y) {
          state.selectedYarnId = String(y.id_yarn);
          state.activeYarnKey = yarnKey(y.name_yarn);
        }
      };
      syncStitchYarn();
      bindTracker();
      $('hm-stitch-yarn-select')?.addEventListener('change', () => { syncStitchYarn(); resetSensor(); });
      $('hm-hook-select')?.addEventListener('change', (e) => { state.selectedHook = e.target.value; });
      $('hm-stitch-select')?.addEventListener('change', (e) => { state.selectedStitchId = e.target.value; });
      $('hm-reset-stitch-cm')?.addEventListener('click', resetSensor);
      $('hm-save-stitch-btn')?.addEventListener('click', saveStitchCalibration);
      return;
    }

    if (state.step === 'calc') {
      const yarnOptions =
        `<option value="" disabled ${state.calcYarnId ? '' : 'selected'}>Оберіть пряжу</option>` +
        state.yarns
          .map((y) => `<option value="${y.id_yarn}" ${String(y.id_yarn) === String(state.calcYarnId) ? 'selected' : ''}>${escapeText(y.name_yarn)} (${y.skein_length} м)</option>`)
          .join('');

      body.innerHTML = `
        <div class="space-y-3">
          <div class="text-center"><span class="hm-ornament-title">РОЗРАХУНОК ПРЯЖІ</span></div>
          <p class="text-xs text-center text-[#343E19] leading-relaxed">Вимірювач зараз порахує скільки потрібно буде пряжі на проєкт «${escapeText(state.patternName)}»</p>
          <select id="hm-calc-yarn-select" class="hm-field">${yarnOptions}</select>
          <button type="button" id="hm-calc-run-btn" class="hm-btn-dark">РОЗРАХУВАТИ ПРЯЖУ ДЛЯ «СХЕМИ»</button>
          <div class="hm-meter-box">
            <div class="text-[10px] font-bold tracking-widest uppercase text-[#6E6658]">ПРЯЖІ ПОТРІБНО</div>
            <div id="hm-calc-result" class="font-heading font-bold text-2xl text-[#343E19]">${state.calculatedMeters} m / ${state.calculatedSkeins} ${skeinWord(state.calculatedSkeins)}</div>
            <div id="hm-calc-status" class="text-xs font-bold text-emerald-700">${escapeText(state.calcStatusText)}</div>
          </div>
          <button type="button" id="hm-save-calc-btn" class="hm-btn-dark">ЗБЕРЕГТИ РОЗРАХУНОК У ПРОЄКТ</button>
        </div>
      `;
      $('hm-calc-run-btn')?.addEventListener('click', runCalculation);
      $('hm-save-calc-btn')?.addEventListener('click', saveCalculation);
      return;
    }

    if (state.step === 'actual') {
      const py = yarnById(state.calcYarnId);
      if (py) state.activeYarnKey = yarnKey(py.name_yarn);

      body.innerHTML = `
        <div class="space-y-3">
          <div class="text-center"><span class="hm-ornament-title">ФАКТИЧНА ВИТРАТА ПРЯЖІ</span></div>
          <p class="text-xs text-center text-[#343E19] leading-relaxed">Вимірювач може помилятися, тому тут ми показуємо фактичну витрату пряжі</p>
          ${meterBoxHtml()}
          ${trackerZoneHtml(true)}
          ${SPACE_NOTE}
          <div class="grid grid-cols-2 gap-2 text-center">
            <div class="bg-[#FAF4E8] border border-[#D9B868] p-2">
              <div class="text-[10px] font-bold uppercase text-[#6E6658]">ВИКОРИСТАНО</div>
              <div id="hm-used-val" class="font-heading font-bold text-lg text-[#343E19]"></div>
              <div id="hm-used-sk" class="text-[11px] font-bold text-[#343E19]"></div>
            </div>
            <div class="bg-[#FAF4E8] border border-[#D9B868] p-2">
              <div class="text-[10px] font-bold uppercase text-[#6E6658]">ЗАЛИШОК</div>
              <div id="hm-rem-val" class="font-heading font-bold text-lg text-[#343E19]"></div>
              <div id="hm-rem-sk" class="text-[11px] font-bold text-[#343E19]"></div>
            </div>
          </div>
          <button type="button" id="hm-save-actual-btn" class="hm-btn-dark">ЗБЕРЕГТИ ВИТРАТУ У «ПРОЄКТ»</button>
        </div>
      `;
      bindTracker();
      $('hm-save-actual-btn')?.addEventListener('click', saveActual);
    }
  }

  // ───────────────────────── ДІЇ (БД) ─────────────────────────

  async function saveYarn() {
    const name = ($('hm-yarn-name')?.value || '').trim();
    const len = Number($('hm-skein-len')?.value);
    const count = Number($('hm-skein-count')?.value);

    if (!name) return setFeedback('Додайте назву пряжі.', 'error');
    if (!Number.isFinite(len) || len <= 0 || len > LIMITS.maxSkeinLength)
      return setFeedback(`Вкажіть коректну кількість метрів у мотку (1–${LIMITS.maxSkeinLength}).`, 'error');
    if (!Number.isInteger(count) || count < 1 || count > LIMITS.maxSkeinCount)
      return setFeedback(`Вкажіть кількість моткiв (ціле число 1–${LIMITS.maxSkeinCount}).`, 'error');

    stopTracking();
    if (state.measuredPx < MIN_CALIB_PX)
      return setFeedback('Замало руху: почніть вимірювання (пробіл), проведіть 100 см нитки та зупиніть вимірювання.', 'error');

    // коефіцієнт = (виміряні пікселі) / 100 — користувач сам відміряв 100 см
    const pxPerCm = state.measuredPx / state.calibrationCm;
    state.yarnName = name;
    state.skeinMeters = len;
    state.skeinCount = count;
    setYarnCalibration(name, pxPerCm);
    state.activeYarnKey = yarnKey(name);
    resetSensor();

    const user = getCurrentUser();
    if (!db || !user?.id_user) {
      renderStep();
      return setFeedback(`Коефіцієнт ${pxPerCm.toFixed(2)} px/см збережено локально. Увійдіть в акаунт, щоб записати пряжу в БД.`, 'info');
    }

    const existing = state.yarns.find((y) => yarnKey(y.name_yarn) === yarnKey(name));
    const lenInt = Math.round(len); // skein_length в БД — integer
    let res;
    if (existing) {
      res = await db.from('yarn').update({ skein_length: lenInt, skein_count: count }).eq('id_yarn', existing.id_yarn).select('id_yarn');
    } else {
      res = await db
        .from('yarn')
        .insert([{ name_yarn: name, skein_length: lenInt, skein_count: count, thickness_category: DEFAULT_THICKNESS_CATEGORY, id_user: Number(user.id_user) }])
        .select('id_yarn');
    }
    if (res.error) return dbError(res.error);
    // RLS без потрібної політики часто не дає помилки, а просто не змінює жодного рядка
    if (!res.data || !res.data.length)
      return setFeedback('БД не записала пряжу (0 рядків): перевірте RLS-політики таблиці yarn (insert/update/select).', 'error');

    notifyDataUpdated();
    await loadReferenceData();
    renderStep();
    setFeedback(`Пряжу «${name}» ${existing ? 'оновлено' : 'додано'}. Коефіцієнт: ${pxPerCm.toFixed(2)} px/см.`, 'success');
  }

  async function saveStitchCalibration() {
    stopTracking();
    const hook = Number($('hm-hook-select')?.value);
    const yarnId = Number($('hm-stitch-yarn-select')?.value);
    const stitchId = Number($('hm-stitch-select')?.value);

    if (!hook) return setFeedback('Оберіть гачок.', 'error');
    if (!yarnId) return setFeedback('Оберіть пряжу.', 'error');
    if (!stitchId) return setFeedback('Оберіть стібок.', 'error');

    const yarn = yarnById(yarnId);
    if (!hasCalibration(yarnKey(yarn?.name_yarn)))
      return setFeedback('Для цієї пряжі ще немає коефіцієнта: спершу пройдіть «Калібрування пряжі».', 'error');

    const sampleCm = getMeasuredCm();
    if (sampleCm <= 0) return setFeedback('Спочатку виміряйте зразок: пробіл, рух мишки вправо, пробіл.', 'error');

    const smPerStitch = Number((sampleCm / state.stitchSampleCount).toFixed(4));
    const pixelPerSm = Number(getPxPerCm().toFixed(4));

    if (!db) return setFeedback(`Збережено локально (~${smPerStitch} см/стібок): немає зʼєднання з БД.`, 'info');

    const { data: found, error: e1 } = await db
      .from('calibration')
      .select('id_calibration')
      .eq('id_yarn', yarnId)
      .eq('id_stitch', stitchId)
      .eq('hook_size', hook)
      .maybeSingle();
    if (e1) return dbError(e1);

    const row = { hook_size: hook, pixel_per_sm: pixelPerSm, sm_per_stitch: smPerStitch, id_yarn: yarnId, id_stitch: stitchId, last_check_date: new Date().toISOString().slice(0, 10) };
    const { error } = found
      ? await db.from('calibration').update(row).eq('id_calibration', found.id_calibration)
      : await db.from('calibration').insert([row]);
    if (error) return dbError(error);

    notifyDataUpdated();
    setFeedback(`Калібрування записано в БД: ${smPerStitch} см/стібок, ${pixelPerSm} px/см, гачок ${hook} мм.`, 'success');
  }

 async function runCalculation() {
    const yarn = yarnById($('hm-calc-yarn-select')?.value);
    if (!yarn) return setFeedback('Оберіть пряжу.', 'error');
    state.calcYarnId = String(yarn.id_yarn);
    state.activeYarnKey = yarnKey(yarn.name_yarn);
    if (!db) return setFeedback('Немає зʼєднання з БД.', 'error');
    if (!state.patternId) return setFeedback('Схему не обрано: відкрийте віджет зі сторінки схеми.', 'error');

    try {
      const { data: secs, error: e1 } = await db.from('section').select('id_section').eq('id_pattern', Number(state.patternId));
      if (e1) throw e1;
      const secIds = (secs || []).map((s) => s.id_section);
      if (!secIds.length) return setFeedback('У цієї схеми немає секцій для розрахунку.', 'error');

      const { data: ss, error: e2 } = await db.from('section_stitch').select('id_stitch, stitch_count').in('id_section', secIds);
      if (e2) throw e2;
      const counts = {};
      (ss || []).forEach((r) => { counts[r.id_stitch] = (counts[r.id_stitch] || 0) + safeNum(r.stitch_count, 0, 0, 1e7); });
      const stitchIds = Object.keys(counts).map(Number);
      if (!stitchIds.length) return setFeedback('У схемі не вказано кількість стібків.', 'error');

      const { data: cals, error: e3 } = await db
        .from('calibration')
        .select('id_stitch, sm_per_stitch, last_check_date')
        .eq('id_yarn', yarn.id_yarn)
        .in('id_stitch', stitchIds)
        .order('last_check_date', { ascending: false });
      if (e3) throw e3;
      const smPer = {};
      (cals || []).forEach((c) => { if (!(c.id_stitch in smPer)) smPer[c.id_stitch] = c.sm_per_stitch; });
      if (!Object.keys(smPer).length) return setFeedback('Для цієї пряжі немає калібрування стібків схеми (крок 3).', 'error');

      let totalCm = 0;
      const missing = [];

      stitchIds.forEach((id) => {
        const rate = Number(smPer[id]);
        if (Number.isFinite(rate) && rate > 0) {
          totalCm += counts[id] * rate;
        } else {
          const stitchLabel =
            state.stitches.find((s) => Number(s.id_stitch) === Number(id))?.name_stitch || `#${id}`;
          missing.push(stitchLabel);
        }
      });

      if (missing.length > 0) {
        state.calcDone = false;
        state.calculatedMeters = 0;
        state.calculatedSkeins = 0;
        state.calcStatusText = '';
        $('hm-calc-result').textContent = `0 m / 0 ${skeinWord(0)}`;
        $('hm-calc-status').textContent = '';
        return setFeedback(
          `Розрахунок заблоковано: для пряжі «${yarn.name_yarn}» не вистачає калібрування (крок 3) для стібків: ${missing.join(', ')}.`,
          'error'
        );
      }

      const perSkein = safeNum(yarn.skein_length, 100, 1, LIMITS.maxSkeinLength);
      const available = perSkein * safeNum(yarn.skein_count, 0);
      const needed = Number((totalCm / 100).toFixed(1));
      state.calculatedMeters = needed;
      state.calculatedSkeins = Math.max(1, Math.ceil(needed / perSkein));
      state.calcDone = true;
      state.calcStatusText = available >= needed ? 'Вам вистачає!' : `Не вистачає ~${Math.ceil(needed - available)} м`;

      $('hm-calc-result').textContent = `${needed} m / ${state.calculatedSkeins} ${skeinWord(state.calculatedSkeins)}`;
      $('hm-calc-status').textContent = state.calcStatusText;
      setFeedback('', 'info');
    } catch (err) {
      dbError(err);
    }
  }

  async function saveCalculation() {
    const yarnId = Number(state.calcYarnId);
    if (!state.calcDone || state.calculatedMeters <= 0) return setFeedback('Спочатку розрахуйте пряжу.', 'error');
    if (!db || !yarnId || !state.patternId) return setFeedback('Потрібні підключення до БД, схема та пряжа.', 'error');

    if (state.projectId) {
      const { error } = await db.from('project').update({ forecast_length: state.calculatedMeters, id_yarn: yarnId }).eq('id_project', Number(state.projectId));
      if (error) return dbError(error);
    } else {
      const { data, error } = await db
        .from('project')
        .insert([{ current_section_number: 1, current_row: 1, forecast_length: state.calculatedMeters, project_status: PROJECT_STATUS_ACTIVE, id_yarn: yarnId, id_pattern: Number(state.patternId) }])
        .select('id_project')
        .single();
      if (error) return dbError(error);
      state.projectId = data.id_project;
    }
    notifyDataUpdated();
    setFeedback(`Розрахунок (${state.calculatedMeters} м) збережено у проєкті.`, 'success');
  }

  async function saveActual() {
    stopTracking();
    if (!db || !state.projectId) return setFeedback('Спочатку збережіть розрахунок у проєкт (крок 4).', 'error');
    const total = Number((state.usedMeters + getMeasuredCm() / 100).toFixed(2));
    const { error } = await db.from('project').update({ actual_length: total }).eq('id_project', Number(state.projectId));
    if (error) return dbError(error);
    state.usedMeters = total;
    resetSensor();
    notifyDataUpdated();
    setFeedback(`Фактичну витрату (${total} м) записано у проєкт.`, 'success');
  }

  // ───────────────────────── КЕРУВАННЯ ВІДЖЕТОМ ─────────────────────────

  function goToStep(stepName) {
    if (!STEPS.includes(stepName)) return;
    stopTracking();
    state.step = stepName;
    state.statusMessage = '';
    renderStep();
  }

  async function openWidget(options = {}) {
    if (options.patternId) state.patternId = Number(options.patternId);
    if (options.projectId) state.projectId = Number(options.projectId);
    // псевдоніми кроків, якими користується profile.js
    const STEP_ALIASES = { project: 'calc', tracking: 'actual', 'mouse-check': 'menu' };
    const wanted = STEP_ALIASES[options.step] || options.step;
    if (wanted && STEPS.includes(wanted)) state.step = wanted;

    injectStylesAndDom();
    state.isOpen = true;
    $('hachok-measurer-drawer')?.classList.remove('hidden');
    $('hachok-measurer-fab')?.setAttribute('aria-expanded', 'true');

    renderStep();
    await loadReferenceData();
    renderStep();
  }

  function closeWidget() {
    stopTracking();
    state.isOpen = false;
    $('hachok-measurer-drawer')?.classList.add('hidden');
    $('hachok-measurer-fab')?.setAttribute('aria-expanded', 'false');
  }
 

  window.addEventListener('hachok:open-measurer', (e) => openWidget(e.detail || {}));

  window.HachokMeasurerWidget = {
    open: openWidget,
    close: closeWidget,
    goToStep,
    simulatePulse: applySensorDeltaCm,
    startTracking,
    stopTracking,
    reset: resetSensor,
    setPxPerCm(v, yarnName) {
      setYarnCalibration(yarnName, v);
      if (yarnName) state.activeYarnKey = yarnKey(yarnName);
      updateLiveReadouts();
    },
    getCalibrations: () => ({ ...state.calibrations }),
  };

  document.addEventListener('DOMContentLoaded', injectStylesAndDom);
})();