/**
 * Робочий простір проєкту — «Генерал Гачок»
 * Відкривається як: <сторінка>.html?project=ID
 * Рядки/секції з БД, лічильник, live-метраж з мишки, нотатки, прогрес у project, відео по стібках.
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://aviukajqbzmgbtwjijmk.supabase.co';
  const SUPABASE_ANON_KEY =
    window.HACHOK_SUPABASE_ANON_KEY ||
    'sb_publishable_lkqx0Wf0GyBdsd4u69Sryg_BELv1YHM';
  const db =
    window.supabaseClient ||
    (window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null);

  const DIFFICULTY_LABELS = { 1: 'ЛЕГКА', 2: 'СЕРЕДНЯ', 3: 'СКЛАДНА' };
  const STATUS_LABELS = { 3: 'ЗАВЕРШЕНО' };
  const STATUS_DONE = 3;

  const CALIB_STORAGE_KEY = 'hachok_px_per_cm_v1';
  const DEFAULT_PX_PER_CM = 96 / 2.54;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const yarnKey = (n) => String(n || '').trim().toLowerCase();

  function isTouchOrMobile() {
    return (
      window.matchMedia('(max-width: 1024px)').matches ||
      (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
      /Android|iPhone|iPad|iPod|Tablet|Mobile/i.test(navigator.userAgent)
    );
  }

  const S = {
    projectId: null,
    project: null,
    pattern: null,
    yarn: null,
    sections: [],
    rows: {},     // id_section -> section_row[]
    stitches: {}, // id_section -> [{stitch_count, stitch}]
    secIdx: 0,
    row: 1,
    baseUsed: 0,
    livePx: 0,
    lastDx: 0,
    pxPerCm: DEFAULT_PX_PER_CM,
    calibrated: false,
    tracking: false,
    locked: false,
    unadjusted: null,
    approxPerRowMeters: 0,
    notes: {},
    notesDb: true,
  };
  let ui = null;

  // ───────────── допоміжне ─────────────

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  let toastTimer;
  function toast(msg, type = 'info') {
    let box = $('#hw-toast');
    if (!box) {
      box = el('div', '');
      box.id = 'hw-toast';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    const tone =
      type === 'error' ? 'bg-red-50 border-red-700 text-red-900'
      : type === 'success' ? 'bg-emerald-50 border-emerald-700 text-emerald-900'
      : 'bg-parchment-bg border-hachok-dark text-hachok-dark';
    box.className = `fixed left-4 bottom-4 z-[80] max-w-sm border-2 px-4 py-3 text-sm font-semibold shadow-lg ${tone}`;
    box.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.add('hidden'), 4500);
  }

  function getCurrentUser() {
    try {
      const raw = localStorage.getItem('hachok_user') || sessionStorage.getItem('hachok_user');
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  const curSection = () => S.sections[S.secIdx] || null;
  const totalRows = () => Math.max(1, Number(curSection()?.row_count_) || 1);
  const liveMeters = () => S.livePx / S.pxPerCm / 100;
  const usedMeters = () => S.baseUsed + liveMeters();

  function getApproxUsedMeters() {
    if (!isTouchOrMobile()) return usedMeters();
    const rowsDoneInCurSec = Math.max(0, S.row - 1);
    const approxFromRows = rowsDoneInCurSec * (S.approxPerRowMeters || 0);
    return Math.max(S.baseUsed, Number((S.baseUsed + approxFromRows).toFixed(2)));
  }

  // ───────────── відео стібків та модальне вікно ─────────────

  function getActiveRowObject() {
    const sec = curSection();
    return (S.rows[sec?.id_section] || []).find((x) => x.row_start <= S.row && S.row <= x.row_end) || null;
  }

  /**
   * Повертає стібки з відео для поточного рядка/секції.
   * Якщо у тексті поточного рядка згадано конкретні стібки зі списку секції — повертає саме їх (може бути 1, 2 і більше).
   * Якщо ж збігів у тексті немає — повертає стібки з відео поточної секції.
   */
  function getRowStitchesWithVideo() {
    const sec = curSection();
    if (!sec) return [];

    const rawList = S.stitches[sec.id_section] || [];
    const seen = new Set();
    const allWithVideo = [];

    [...rawList]
      .sort((a, b) => (Number(b.stitch_count) || 0) - (Number(a.stitch_count) || 0))
      .forEach((item) => {
        const st = item?.stitch;
        if (!st || !st.name_stitch || !st.video_url) return;
        const key = st.id_stitch != null ? `id:${st.id_stitch}` : `name:${st.name_stitch.toLowerCase()}`;
        if (seen.has(key)) return;
        seen.add(key);
        allWithVideo.push(st);
      });

    if (!allWithVideo.length) return [];

    const rowObj = getActiveRowObject();
    const text = String(rowObj?.instruction_text || '').toLowerCase();
    if (!text) return allWithVideo;

    const matched = allWithVideo.filter((st) => {
      const fullName = String(st.name_stitch || '').toLowerCase().trim();
      if (fullName && text.includes(fullName)) return true;

      // Перевіряємо абревіатуру в дужках, наприклад "Стовпчик без накиду (СБН)" -> "сбн"
      const abbrMatch = fullName.match(/\(([^)]+)\)/);
      if (abbrMatch && abbrMatch[1]) {
        const abbr = abbrMatch[1].trim();
        if (abbr && new RegExp(`(^|[^а-яіїєґa-z0-9])${abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^а-яіїєґa-z0-9]|$)`, 'i').test(text)) {
          return true;
        }
      }
      return false;
    });

    return matched.length ? matched : allWithVideo;
  }

  function toEmbedUrl(rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(url)) return null;

    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./, '').toLowerCase();

      // YouTube watch / shorts / youtu.be
      if (host === 'youtu.be') {
        const id = u.pathname.split('/').filter(Boolean)[0];
        return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
      }
      if (host.includes('youtube.com')) {
        if (u.pathname.startsWith('/embed/')) return url;
        if (u.pathname.startsWith('/shorts/')) {
          const id = u.pathname.split('/shorts/')[1]?.split('/')[0];
          return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
        }
        const v = u.searchParams.get('v');
        if (v) return `https://www.youtube.com/embed/${encodeURIComponent(v)}`;
      }

      // Vimeo
      if (host.includes('vimeo.com')) {
        const id = u.pathname.split('/').filter(Boolean).pop();
        if (id && /^\d+$/.test(id)) {
          return `https://player.vimeo.com/video/${encodeURIComponent(id)}`;
        }
      }

      // Пряме відеофайл посилання
      if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(u.pathname)) {
        return { directVideo: url };
      }

      return url;
    } catch (_) {
      return null;
    }
  }

  let videoModalEl = null;
  function ensureVideoModal() {
    if (videoModalEl) return videoModalEl;

    const backdrop = el(
      'div',
      'fixed inset-0 z-[90] hidden items-center justify-center bg-black/75 p-4'
    );
    backdrop.id = 'hw-stitch-video-modal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'hw-video-modal-title');

    const card = el(
      'div',
      'w-full max-w-2xl bg-parchment-card border-2 border-hachok-dark shadow-2xl overflow-hidden'
    );

    const header = el(
      'div',
      'bg-hachok-dark text-parchment-bg px-4 sm:px-6 py-3.5 border-b border-hachok-gold/50 flex items-center justify-between gap-4'
    );
    const title = el(
      'h3',
      'font-heading font-bold text-lg sm:text-xl text-hachok-gold uppercase tracking-wider',
      'ВІДЕОУРОК СТІБКА'
    );
    title.id = 'hw-video-modal-title';

    const closeBtn = el(
      'button',
      'w-9 h-9 flex items-center justify-center text-parchment-bg hover:text-hachok-gold border border-hachok-gold/40 transition-colors',
      ''
    );
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Закрити вікно відео');
    const closeIcon = el('i', 'fas fa-times');
    closeIcon.setAttribute('aria-hidden', 'true');
    closeBtn.appendChild(closeIcon);

    header.append(title, closeBtn);

    const body = el('div', 'p-4 sm:p-6 space-y-4 bg-parchment-bg');
    const playerWrap = el(
      'div',
      'w-full aspect-video bg-black border-2 border-hachok-dark overflow-hidden flex items-center justify-center'
    );
    playerWrap.id = 'hw-video-player-wrap';

    const footer = el('div', 'flex flex-wrap items-center justify-between gap-3 pt-1');
    const externalLink = el(
      'a',
      'text-xs sm:text-sm font-bold text-hachok-dark underline hover:text-hachok-gold-hover inline-flex items-center gap-1.5',
      'Відкрити відео в новій вкладці'
    );
    externalLink.target = '_blank';
    externalLink.rel = 'noopener noreferrer';

    const doneBtn = el(
      'button',
      'px-4 py-2 bg-hachok-dark text-hachok-gold font-heading font-bold text-xs sm:text-sm uppercase tracking-wider border border-hachok-gold hover:bg-hachok-dark-hover transition-colors',
      'ЗАКРИТИ'
    );
    doneBtn.type = 'button';

    footer.append(externalLink, doneBtn);
    body.append(playerWrap, footer);
    card.append(header, body);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    function closeModal() {
      playerWrap.replaceChildren();
      backdrop.classList.add('hidden');
      backdrop.classList.remove('flex');
    }

    closeBtn.addEventListener('click', closeModal);
    doneBtn.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !backdrop.classList.contains('hidden')) {
        closeModal();
      }
    });

    videoModalEl = { backdrop, title, playerWrap, externalLink, closeModal };
    return videoModalEl;
  }

  function openStitchVideoModal(stitch) {
    if (!stitch || !stitch.video_url) {
      return toast('Відео для цього стібка недоступне.', 'error');
    }
    const modal = ensureVideoModal();
    modal.title.textContent = `ЯК В'ЯЗАТИ: ${stitch.name_stitch} (ВІДЕО)`;
    modal.externalLink.href = stitch.video_url;
    modal.playerWrap.replaceChildren();

    const embedded = toEmbedUrl(stitch.video_url);
    if (embedded && typeof embedded === 'object' && embedded.directVideo) {
      const video = document.createElement('video');
      video.src = embedded.directVideo;
      video.controls = true;
      video.autoplay = true;
      video.className = 'w-full h-full object-contain bg-black';
      modal.playerWrap.appendChild(video);
    } else if (typeof embedded === 'string') {
      const iframe = document.createElement('iframe');
      iframe.src = embedded;
      iframe.title = `Відео: ${stitch.name_stitch}`;
      iframe.className = 'w-full h-full border-0';
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      modal.playerWrap.appendChild(iframe);
    } else {
      const msg = el(
        'div',
        'p-6 text-center text-parchment-bg space-y-3',
        'Не вдалося вбудувати плеєр для цього посилання.'
      );
      const a = el(
        'a',
        'inline-block px-4 py-2 bg-hachok-gold text-hachok-dark font-heading font-bold text-xs uppercase tracking-wider',
        'ПЕРЕЙТИ ДО ВІДЕО'
      );
      a.href = stitch.video_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      msg.append(document.createElement('br'), a);
      modal.playerWrap.appendChild(msg);
    }

    modal.backdrop.classList.remove('hidden');
    modal.backdrop.classList.add('flex');
  }

  function renderStitchVideoButtons() {
    if (!ui?.videoContainer) return;
    const stitches = getRowStitchesWithVideo();
    ui.videoContainer.replaceChildren();

    if (!stitches.length) {
      const emptyBtn = el(
        'button',
        'w-full py-3 px-4 bg-white text-hachok-dark font-heading font-bold text-sm border border-hachok-dark opacity-50 flex items-center justify-center gap-2 uppercase tracking-wider cursor-not-allowed',
        " ЯК В'ЯЗАТИ ЦЕЙ СТІБОК (ВІДЕО)"
      );
      emptyBtn.type = 'button';
      emptyBtn.disabled = true;
      const icon = el('i', 'fas fa-play-circle text-base');
      icon.setAttribute('aria-hidden', 'true');
      emptyBtn.prepend(icon);
      ui.videoContainer.appendChild(emptyBtn);
      return;
    }

    stitches.forEach((st) => {
      const btn = el(
        'button',
        'w-full py-3 px-4 bg-white text-hachok-dark font-heading font-bold text-sm border border-hachok-dark hover:bg-parchment-bg transition-colors flex items-center justify-center gap-2 uppercase tracking-wider shadow-sm'
      );
      btn.type = 'button';

      const icon = el('i', 'fas fa-play-circle text-base');
      icon.setAttribute('aria-hidden', 'true');

      btn.append(icon, document.createTextNode(` ЯК В'ЯЗАТИ ${st.name_stitch} (ВІДЕО)`));
      btn.addEventListener('click', () => openStitchVideoModal(st));
      ui.videoContainer.appendChild(btn);
    });
  }

  // ───────────── DOM-посилання ─────────────

  function bindUi() {
    const overview = $('main > section:nth-of-type(1)');
    const controls = $('section[aria-label="Панель управління трекінгом"]');
    const left = $('main > div > section:nth-of-type(1)');
    const right = $('main > div > section:nth-of-type(2)');
    if (!overview || !controls || !left || !right) return false;

    const btns = $$('button', controls);
    const after = (root, text) =>
      $$('h3', root).find((h) => h.textContent.includes(text))?.nextElementSibling || null;
    const counter = overview.lastElementChild;
    const rowTitle = $('h3', left);
    const bar = $('.rounded-full > div', left);
    const rem = $('.border-y', right);
    const diagramBox = $('#tab-content-diagram > div', left);

    const singleVideoBtn = $$('button', left).find((b) => b.textContent.includes('ВІДЕО'));
    let videoContainer = $('#hw-stitch-video-buttons', left);
    if (!videoContainer && singleVideoBtn) {
      videoContainer = el('div', 'space-y-2.5');
      videoContainer.id = 'hw-stitch-video-buttons';
      singleVideoBtn.replaceWith(videoContainer);
    }

    ui = {
      title: $('h1', overview),
      badges: $$('h1 ~ div span', overview),
      thumb: $('img', overview),
      stitchList: after(overview, 'ОСНОВНІ СТІБКИ'),
      materialList: after(overview, 'ІНСТРУМЕНТИ'),
      counterValue: $('.font-heading', counter),
      counterUsed: counter.lastElementChild,
      btnTrack: btns[0], btnNext: btns[1], btnSave: btns[2], btnConnect: btns[3],
      collapseBtn: $('button[aria-label="Згорнути панель"]', left),
      leftBody: left.children[1],
      sectionLabel: rowTitle?.previousElementSibling,
      rowTitle,
      bar,
      percent: bar?.parentElement?.nextElementSibling,
      quote: $('.border-l-4 p', left),
      videoContainer,
      diagramBox,
      sensorStatus: $('span.inline-flex', right),
      meterBox: $('.shadow-inner', right),
      remSection: rem,
      remValue: rem && $('strong', rem),
      remBadge: rem && $(':scope > span', rem),
      note: $('#section-note'),
    };
    return true;
  }

  function applyDeviceControls() {
    const mobile = isTouchOrMobile();

    if (ui.btnNext) {
      ui.btnNext.replaceChildren();
      const icon = el('i', 'fas fa-plus text-xs');
      icon.setAttribute('aria-hidden', 'true');
      const label = mobile ? ' НАСТУПНИЙ РЯДОК' : ' НАСТУПНИЙ РЯДОК (ПРОБІЛ)';
      ui.btnNext.append(icon, document.createTextNode(label));
    }

    [ui.btnTrack, ui.btnConnect].forEach((btn) => {
      if (!btn) return;
      btn.disabled = mobile;
      btn.classList.toggle('opacity-50', mobile);
      btn.classList.toggle('cursor-not-allowed', mobile);
      if (mobile) {
        btn.setAttribute('title', 'Недоступно на телефоні та планшеті');
      } else {
        btn.removeAttribute('title');
      }
    });

    if (mobile && ui.remSection && !$('#hw-mobile-approx-note')) {
      const noteBox = el(
        'div',
        'text-xs font-medium p-2.5 border border-amber-700 bg-amber-50 text-amber-950 rounded',
        'Відслідковування залишку неможливе — програма порахує приблизний залишок за пройденими рядками.'
      );
      noteBox.id = 'hw-mobile-approx-note';
      ui.remSection.insertAdjacentElement('afterend', noteBox);
    }
  }

  // ───────────── завантаження даних ─────────────

  async function loadProject(id) {
    const { data: pr, error } = await db
      .from('project')
      .select('id_project, current_section_number, current_row, forecast_length, actual_length, project_status, id_yarn, id_pattern, pattern(*), yarn(*)')
      .eq('id_project', id)
      .single();
    if (error || !pr) throw error || new Error('Проєкт не знайдено');

    S.project = pr;
    S.pattern = pr.pattern;
    S.yarn = pr.yarn;
    S.baseUsed = Number(pr.actual_length) || 0;

    const { data: secs, error: e1 } = await db
      .from('section').select('*').eq('id_pattern', pr.id_pattern).order('section_order', { ascending: true });
    if (e1) throw e1;
    S.sections = secs || [];
    const ids = S.sections.map((s) => s.id_section);

    if (ids.length) {
      const [rowsRes, stRes] = await Promise.all([
        db.from('section_row').select('*').in('id_section', ids).order('row_start', { ascending: true }),
        db.from('section_stitch')
          .select('id_section, stitch_count, stitch(id_stitch, name_stitch, video_url, video_language)')
          .in('id_section', ids),
      ]);
      (rowsRes.data || []).forEach((r) => (S.rows[r.id_section] ||= []).push(r));
      (stRes.data || []).forEach((r) => (S.stitches[r.id_section] ||= []).push(r));
    }

    const idx = S.sections.findIndex((s) => s.section_order === pr.current_section_number);
    S.secIdx = idx >= 0 ? idx : 0;
    S.row = Math.min(Math.max(1, Number(pr.current_row) || 1), totalRows());

    const { data: nr, error: ne } = await db.from('project').select('notes').eq('id_project', id).single();
    S.notesDb = !ne;
    S.notes = !ne && nr && nr.notes && typeof nr.notes === 'object' ? nr.notes : {};

    await refreshCoefficient();
    await refreshApproxRowMeters();
  }

  async function refreshCoefficient() {
    let v = 0;
    try {
      v = Number(JSON.parse(localStorage.getItem(CALIB_STORAGE_KEY) || '{}')[yarnKey(S.yarn?.name_yarn)]);
    } catch (_) {}
    if (!(v > 0) && db && S.project?.id_yarn) {
      const { data } = await db
        .from('calibration')
        .select('pixel_per_sm, last_check_date')
        .eq('id_yarn', S.project.id_yarn)
        .order('last_check_date', { ascending: false })
        .limit(1);
      v = Number(data?.[0]?.pixel_per_sm);
    }
    S.calibrated = v > 0;
    S.pxPerCm = S.calibrated ? v : DEFAULT_PX_PER_CM;
    renderLive();
  }

  async function refreshApproxRowMeters() {
    const sec = curSection();
    if (!sec || !db || !S.project?.id_yarn) {
      S.approxPerRowMeters = 0;
      return;
    }

    const secStitches = S.stitches[sec.id_section] || [];
    const stitchIds = secStitches.map((r) => r.stitch?.id_stitch).filter(Boolean);
    const rowsCnt = Math.max(1, Number(sec.row_count_) || 1);

    if (stitchIds.length) {
      const { data: cals } = await db
        .from('calibration')
        .select('id_stitch, sm_per_stitch, last_check_date')
        .eq('id_yarn', S.project.id_yarn)
        .in('id_stitch', stitchIds)
        .order('last_check_date', { ascending: false });

      const smMap = {};
      (cals || []).forEach((c) => {
        if (!(c.id_stitch in smMap) && Number(c.sm_per_stitch) > 0) {
          smMap[c.id_stitch] = Number(c.sm_per_stitch);
        }
      });

      const totalSecCm = secStitches.reduce((sum, item) => {
        const sid = item.stitch?.id_stitch;
        const cnt = Number(item.stitch_count) || 0;
        const rate = smMap[sid] || 0;
        return sum + cnt * rate;
      }, 0);

      if (totalSecCm > 0) {
        S.approxPerRowMeters = totalSecCm / 100 / rowsCnt;
        return;
      }
    }

    const forecast = Number(S.project?.forecast_length) || 0;
    const allRows = S.sections.reduce((sum, s) => sum + Math.max(1, Number(s.row_count_) || 1), 0);
    S.approxPerRowMeters = forecast > 0 && allRows > 0 ? forecast / allRows : 0;
  }

  // ───────────── рендер ─────────────

  function renderOverview() {
    const p = S.pattern || {};
    const name = p.name_pattern || 'Проєкт';
    document.title = `Робочий простір: ${name} — Генерал Гачок`;
    if (ui.title) ui.title.textContent = `Проєкт: ${name}`;
    if (ui.badges[0]) ui.badges[0].textContent = DIFFICULTY_LABELS[p.difficulty] || `РІВЕНЬ ${p.difficulty ?? '—'}`;
    if (ui.badges[1]) ui.badges[1].textContent = STATUS_LABELS[S.project?.project_status] || 'В ПРОЦЕСІ';

    if (ui.thumb && p.image_url) {
      ui.thumb.style.display = '';
      ui.thumb.alt = `Прев’ю проєкту ${name}`;
      ui.thumb.src = p.image_url;
    }

    if (ui.stitchList) {
      const totals = new Map();
      Object.values(S.stitches).flat().forEach((r) => {
        const n = r.stitch?.name_stitch;
        if (n) totals.set(n, (totals.get(n) || 0) + (Number(r.stitch_count) || 0));
      });
      ui.stitchList.replaceChildren();
      [...totals.entries()].sort((a, b) => b[1] - a[1]).forEach(([n]) => {
        const li = el('li', 'flex items-center gap-2');
        const i = el('i', 'fas fa-check text-hachok-dark text-xs');
        i.setAttribute('aria-hidden', 'true');
        li.append(i, document.createTextNode(' ' + n));
        ui.stitchList.appendChild(li);
      });
      if (!totals.size) ui.stitchList.appendChild(el('li', '', 'Немає даних'));
    }
  }

  function renderMaterials() {
    if (!ui.materialList) return;
    const sec = curSection();
    const rows = [
      ['Пряжа', S.yarn?.name_yarn || '—'],
      ['Гачок', sec?.rec_hook_size ? `${sec.rec_hook_size} mm` : '—'],
      ['Метраж', S.project?.forecast_length ? `${S.project.forecast_length} m (Total)` : '—'],
    ];
    ui.materialList.replaceChildren();
    rows.forEach(([k, v]) => {
      const li = el('li', '', `${k}: `);
      li.appendChild(el('strong', 'font-bold', v));
      ui.materialList.appendChild(li);
    });
  }

  function currentInstruction() {
    const sec = curSection();
    const r = getActiveRowObject();
    if (!r) return `Рядок ${S.row}: інструкції для цього рядка немає.`;
    const head = r.row_start === r.row_end ? `Рядок ${S.row}` : `Рядки ${r.row_start}–${r.row_end} (зараз ${S.row})`;
    return `${head}: ${r.instruction_text}`;
  }

  function getNextStepPreview() {
    const sec = curSection();
    if (!sec) {
      return {
        badge: 'НАСТУПНИЙ РЯДОК',
        text: 'Немає даних про наступний крок.',
        isEndOfPattern: false,
      };
    }

    if (S.row < totalRows()) {
      const nextRowNum = S.row + 1;
      const found = (S.rows[sec.id_section] || []).find(
        (x) => x.row_start <= nextRowNum && nextRowNum <= x.row_end
      );
      return {
        badge: `НАСТУПНИЙ РЯДОК (${nextRowNum})`,
        text: found ? found.instruction_text : `Рядок ${nextRowNum}: інструкція ще не додана.`,
        isEndOfPattern: false,
      };
    }

    if (S.secIdx < S.sections.length - 1) {
      const nextSec = S.sections[S.secIdx + 1];
      const firstRow = (S.rows[nextSec.id_section] || [])[0];
      return {
        badge: `НАСТУПНА СЕКЦІЯ • ${nextSec.name_section}`,
        text: firstRow
          ? `Початок (рядок ${firstRow.row_start}): ${firstRow.instruction_text}`
          : `Перехід до секції ${nextSec.section_order}: ${nextSec.name_section}.`,
        isEndOfPattern: false,
      };
    }

    return {
      badge: 'НАСТУПНА СХЕМА',
      text: 'Ви дійшли до кінця поточної схеми — можна обрати наступну схему в каталозі.',
      isEndOfPattern: true,
    };
  }

  function renderNextStepBox() {
    if (!ui.diagramBox) return;
    const preview = getNextStepPreview();
    ui.diagramBox.replaceChildren();

    const badge = el('span', 'text-xs font-bold tracking-widest uppercase text-hachok-dark', preview.badge);
    const p = el('p', 'text-xs sm:text-sm text-hachok-dark max-w-md font-serifText leading-relaxed', preview.text);
    ui.diagramBox.append(badge, p);

    if (preview.isEndOfPattern) {
      const link = el(
        'a',
        'mt-2 inline-block px-3 py-1.5 bg-hachok-dark text-hachok-gold font-heading font-bold text-xs uppercase tracking-wider hover:bg-hachok-dark-hover transition-colors',
        'ПЕРЕЙТИ ДО НАСТУПНОЇ СХЕМИ'
      );
      link.href = 'catalog.html';
      ui.diagramBox.appendChild(link);
    }
  }

  function renderProgress() {
    const sec = curSection();
    const total = totalRows();
    const pct = Math.round((S.row / total) * 100);
    if (ui.sectionLabel) ui.sectionLabel.textContent = sec ? `СЕКЦІЯ ${sec.section_order} • ${sec.name_section}` : 'СЕКЦІЯ —';
    if (ui.rowTitle) ui.rowTitle.textContent = `РЯДОК ${S.row} з ${total}`;
    if (ui.bar) ui.bar.style.width = `${pct}%`;
    if (ui.percent) ui.percent.textContent = `${pct}% ВИКОНАНО`;
    if (ui.counterValue) ui.counterValue.textContent = `${S.row}/${total}`;
    if (ui.quote) ui.quote.textContent = `“${currentInstruction()}”`;
    renderStitchVideoButtons();
    renderNextStepBox();
    renderMaterials();
  }

  function renderLive() {
    if (!ui) return;
    const mobile = isTouchOrMobile();
    const used = getApproxUsedMeters();
    const d = S.lastDx;

    if (ui.meterBox) {
      const [, val, info] = ui.meterBox.children;
      if (val) {
        val.textContent = mobile
          ? `${Math.max(0, used - S.baseUsed).toFixed(2)} m`
          : `${liveMeters().toFixed(2)} m`;
      }
      if (info) {
        if (mobile) {
          info.textContent = `ПРИБЛИЗНО ЗА РЯДКАМИ (~${(S.approxPerRowMeters || 0).toFixed(2)} м/рядок)`;
        } else {
          const arrow = d > 0 ? '→ +' : d < 0 ? '← ' : '';
          info.textContent = `X: ${arrow}${Math.round(d)} px | КОЕФ.: ${S.pxPerCm.toFixed(2)} px/см${S.calibrated ? '' : ' (станд.)'}`;
        }
      }
    }
    if (ui.counterUsed) {
      ui.counterUsed.textContent = mobile
        ? `~${used.toFixed(2)}m used (прибл.)`
        : `${used.toFixed(2)}m used`;
    }

    if (ui.remValue) {
      const y = S.yarn;
      if (!y) {
        ui.remValue.textContent = '—';
      } else {
        const available = (Number(y.skein_length) || 0) * (Number(y.skein_count) || 0);
        const remaining = Math.max(0, available - used);
        const need = Math.max(0, (Number(S.project.forecast_length) || 0) - used);
        ui.remValue.textContent = `${mobile ? '~' : ''}${Math.round(remaining * 10) / 10} м`;
        if (ui.remBadge) {
          ui.remBadge.textContent = remaining >= need ? 'Вам вистачає' : `Не вистачає ~${Math.ceil(need - remaining)} м`;
        }
      }
    }

    if (ui.sensorStatus) {
      if (mobile) {
        const dot = el('span', 'w-2.5 h-2.5 rounded-full bg-amber-500');
        ui.sensorStatus.replaceChildren(dot, document.createTextNode(' ПРИБЛИЗНИЙ РОЗРАХУНОК'));
      } else {
        const dot = el('span', `w-2.5 h-2.5 rounded-full ${S.tracking ? 'bg-emerald-600 animate-pulse' : 'bg-stone-400'}`);
        ui.sensorStatus.replaceChildren(dot, document.createTextNode(S.tracking ? ' СЕНСОР: АКТИВНИЙ' : ' СЕНСОР: ПАУЗА'));
      }
    }
    if (ui.btnTrack && !mobile) {
      ui.btnTrack.replaceChildren();
      const i = el('i', `fas ${S.tracking ? 'fa-pause' : 'fa-play'} text-xs`);
      i.setAttribute('aria-hidden', 'true');
      ui.btnTrack.append(i, document.createTextNode(S.tracking ? ' ПАУЗА' : ' ПОЧАТИ ТРЕКІНГ'));
    }
  }

  // ───────────── нотатки ─────────────

  const noteId = () => String(curSection()?.id_section);
  const noteLocalKey = () => `hachok_note_${S.projectId}_${curSection()?.id_section}`;
  let notesTimer;

  function loadNote() {
    if (!ui.note || !curSection()) return;
    let v = S.notes[noteId()];
    if (v == null) {
      try { v = localStorage.getItem(noteLocalKey()) || ''; } catch (_) { v = ''; }
      if (v) {
        S.notes[noteId()] = v;
        clearTimeout(notesTimer);
        notesTimer = setTimeout(persistNotes, 800);
      }
    }
    ui.note.value = v || '';
  }

  function saveNote() {
    if (!ui.note || !curSection()) return;
    const v = ui.note.value;
    if ((S.notes[noteId()] || '') === v) return;
    S.notes[noteId()] = v;
    try { localStorage.setItem(noteLocalKey(), v); } catch (_) {}
    clearTimeout(notesTimer);
    notesTimer = setTimeout(persistNotes, 800);
  }

  async function persistNotes() {
    if (!db || !S.projectId || !S.notesDb) return;
    const { data, error } = await db.from('project').update({ notes: S.notes }).eq('id_project', S.projectId).select('id_project');
    if (error) return toast(`Не вдалося зберегти нотатку: ${error.message}`, 'error');
    if (!data || !data.length) toast('БД не записала нотатку (0 рядків): перевірте RLS-політики project.', 'error');
  }

  // ───────────── рядки та збереження ─────────────

  let autosaveTimer;
  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => persistProgress(true), 700);
  }

  async function persistProgress(silent) {
    const sec = curSection();
    if (!db || !sec) return;
    const finalMeters = isTouchOrMobile() ? getApproxUsedMeters() : usedMeters();
    const payload = {
      current_section_number: sec.section_order,
      current_row: S.row,
      actual_length: Number(finalMeters.toFixed(2)),
    };
    if (S.notesDb) payload.notes = S.notes;
    if (S.project && S.project.project_status != null) payload.project_status = S.project.project_status;
    const { data, error } = await db.from('project').update(payload).eq('id_project', S.projectId).select('id_project');
    if (error) return toast(`Помилка збереження: ${error.message}`, 'error');
    if (!data || !data.length) return toast('БД не записала прогрес (0 рядків): перевірте RLS-політики project.', 'error');
    if (!silent) toast('Прогрес збережено.', 'success');
  }

  async function goRow(delta) {
    if (!curSection()) return;
    if (delta > 0) {
      if (!isTouchOrMobile()) {
        S.baseUsed += liveMeters();
        S.livePx = 0;
      }
      if (S.row < totalRows()) {
        S.row++;
      } else if (S.secIdx < S.sections.length - 1) {
        saveNote();
        S.secIdx++;
        S.row = 1;
        loadNote();
        await refreshApproxRowMeters();
        toast(`Нова секція: ${curSection().name_section}`, 'success');
      } else {
        toast('Усі рядки схеми виконано!', 'success');
        if (STATUS_DONE !== null) S.project.project_status = STATUS_DONE;
      }
    } else if (S.row > 1) {
      S.row--;
    } else if (S.secIdx > 0) {
      saveNote();
      S.secIdx--;
      S.row = totalRows();
      loadNote();
      await refreshApproxRowMeters();
    }
    renderProgress();
    renderLive();
    scheduleAutosave();
  }

  // ───────────── трекінг мишки ─────────────

  let rafPending = false;
  function onMove(e) {
    if (!S.tracking || isTouchOrMobile()) return;
    const dx = e.movementX || 0;
    if (!dx) return;
    S.lastDx = dx;
    S.livePx = Math.max(0, S.livePx + dx);
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame(() => { rafPending = false; renderLive(); });
    }
  }

  function startTracking() {
    if (isTouchOrMobile()) {
      return toast('Трекінг мишки недоступний на телефоні та планшеті.', 'info');
    }
    refreshCoefficient();
    S.tracking = true;
    const target = ui.meterBox;
    if (target && target.requestPointerLock) {
      const plain = () => {
        S.unadjusted = false;
        try { const p2 = target.requestPointerLock(); if (p2 && p2.catch) p2.catch(() => {}); } catch (_) {}
      };
      try {
        const p = target.requestPointerLock({ unadjustedMovement: true });
        S.unadjusted = !!(p && p.then);
        if (p && p.catch) p.catch((err) => { if (err && err.name === 'NotSupportedError') plain(); });
      } catch (_) { plain(); }
    }
    if (!S.calibrated) toast('Пряжу не відкалібровано — діє стандартний коефіцієнт. Відкрийте «Підключити нитковимірювач».', 'info');
    else toast('Трекінг запущено. Пробіл — наступний рядок, Esc — пауза.', 'info');
    renderLive();
  }

  function stopTracking() {
    S.tracking = false;
    if (document.pointerLockElement) document.exitPointerLock();
    S.locked = false;
    renderLive();
  }

  document.addEventListener('mousemove', onMove, { passive: true });
  document.addEventListener('pointerlockchange', () => {
    if (ui && document.pointerLockElement === ui.meterBox) {
      S.locked = true;
    } else if (S.locked) {
      S.locked = false;
      S.tracking = false;
      renderLive();
    }
  });

  // ───────────── клавіатура ─────────────

  function spaceOk(e) {
    if (isTouchOrMobile()) return false;
    if (!S.project || e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return false;
    const t = e.target;
    const tag = t && t.tagName;
    return !(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable));
  }
  document.addEventListener('keydown', (e) => {
    if (!spaceOk(e)) return;
    e.preventDefault();
    if (!e.repeat) goRow(e.shiftKey ? -1 : 1);
  });
  document.addEventListener('keyup', (e) => { if (spaceOk(e)) e.preventDefault(); });

  // ───────────── події кнопок ─────────────

  function bindEvents() {
    ui.btnTrack?.addEventListener('click', () => {
      if (isTouchOrMobile()) return toast('Трекінг мишки недоступний на телефоні та планшеті.', 'info');
      S.tracking ? stopTracking() : startTracking();
    });
    ui.btnNext?.addEventListener('click', (e) => { goRow(1); e.currentTarget.blur(); });
    ui.btnSave?.addEventListener('click', () => { saveNote(); persistProgress(false); });
    ui.btnConnect?.addEventListener('click', () => {
      if (isTouchOrMobile()) return toast('Нитковимірювач недоступний на телефоні та планшеті.', 'info');
      const detail = { step: 'menu', patternId: S.project?.id_pattern, projectId: S.projectId };
      if (window.HachokMeasurerWidget) window.HachokMeasurerWidget.open(detail);
      else window.dispatchEvent(new CustomEvent('hachok:open-measurer', { detail }));
    });
    ui.collapseBtn?.addEventListener('click', () => {
      const hidden = ui.leftBody.classList.toggle('hidden');
      ui.collapseBtn.setAttribute('aria-expanded', String(!hidden));
      const i = $('i', ui.collapseBtn);
      if (i) i.className = `fas ${hidden ? 'fa-arrow-down' : 'fa-arrow-left'} text-sm`;
    });
    let noteTimer;
    ui.note?.addEventListener('input', () => { clearTimeout(noteTimer); noteTimer = setTimeout(saveNote, 400); });
    window.addEventListener('beforeunload', saveNote);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { saveNote(); clearTimeout(notesTimer); persistNotes(); }
    });
    window.addEventListener('focus', () => { if (S.project) refreshCoefficient(); });
  }

  // ───────────── старт ─────────────

  async function resolveProjectId() {
    const q = new URLSearchParams(location.search);
    let id = Number(q.get('project') || q.get('id'));
    if (!id) id = Number(localStorage.getItem('hachok_last_project'));
    if (id) return id;
    const user = getCurrentUser();
    if (user?.id_user && db) {
      const { data } = await db
        .from('project')
        .select('id_project, yarn!inner(id_user)')
        .eq('yarn.id_user', Number(user.id_user))
        .order('id_project', { ascending: false })
        .limit(1);
      if (data?.[0]) return data[0].id_project;
    }
    return 0;
  }

  async function init() {
    if (!bindUi()) return console.error('Робочий простір: не знайдено потрібні блоки сторінки.');
    applyDeviceControls();
    bindEvents();
    if (!db) return toast('Supabase не підключено: додайте supabase-js перед цим скриптом.', 'error');

    try {
      S.projectId = await resolveProjectId();
      if (!S.projectId) return toast('Проєкт не обрано. Відкрийте сторінку як …html?project=ID.', 'error');
      await loadProject(S.projectId);
      if (!S.notesDb) toast('У таблиці project ще немає колонки notes — нотатки зберігаються лише в браузері.', 'info');
      if (isTouchOrMobile()) {
        toast('Відслідковування залишку неможливе — програма порахує приблизний залишок за пройденими рядками.', 'info');
      }
      try { localStorage.setItem('hachok_last_project', String(S.projectId)); } catch (_) {}
      renderOverview();
      renderProgress();
      renderLive();
      loadNote();
    } catch (err) {
      console.error(err);
      toast(`Не вдалося завантажити проєкт: ${err?.message || err}`, 'error');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();