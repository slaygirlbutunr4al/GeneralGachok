/**
 * Перемикач теми та візуальні правки інтерфейсу — «Генерал Гачок»
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'hachok_theme_mode_v1'; // 'light' | 'dark'
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function getSavedTheme() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === 'dark' || v === 'light' ? v : 'light';
    } catch (_) {
      return 'light';
    }
  }

  function saveTheme(mode) {
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch (_) {}
  }

  function injectThemeStyles() {
    if ($('#hachok-theme-styles')) return;

    const style = document.createElement('style');
    style.id = 'hachok-theme-styles';
    style.textContent = `
      :root {
        --hm-bg-page: #FAF4E8;
        --hm-bg-card: #F2E8D5;
        --hm-bg-surface: #FFFFFF;
        --hm-bg-dark: #343E19;
        --hm-bg-dark-deep: #1E251B;
        --hm-text-main: #1A1A1A;
        --hm-text-dark: #343E19;
        --hm-text-muted: #524C41;
        --hm-text-light: #FAF4E8;
        --hm-text-cream: #F2E8D5;
        --hm-gold: #D9B868;
        --hm-border-dark: #343E19;
      }

      html[data-theme="dark"] {
        --hm-bg-page: #141810;
        --hm-bg-card: #1C2216;
        --hm-bg-surface: #22291B;
        --hm-bg-dark: #0F130C;
        --hm-bg-dark-deep: #090C07;
        --hm-text-main: #F2E8D5;
        --hm-text-dark: #FAF4E8;
        --hm-text-muted: #D8CEB8;
        --hm-text-light: #FAF4E8;
        --hm-text-cream: #F2E8D5;
        --hm-gold: #D9B868;
        --hm-border-dark: #D9B868;
      }

      /* Плавний перехід кольорів для всіх елементів */
      body, header, footer, section, article, aside, nav,
      div, button, a, input, textarea, select, h1, h2, h3, h4, p, span, label {
        transition: background-color 0.25s ease, color 0.25s ease, border-color 0.25s ease, transform 0.25s ease, box-shadow 0.25s ease;
      }

      /* Анімація 2 карток у блоці #calculator (як у 4 картках вище) */
      #calculator .grid > div {
        transition: transform 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease, background-color 0.25s ease;
      }
      #calculator .grid > div:hover {
        transform: translateY(-6px);
        border-color: var(--hm-gold);
        box-shadow: 0 14px 28px rgba(0, 0, 0, 0.22);
      }

      /* Глобальний обмін фонів та тексту у темній темі (золото лишається) */
      html[data-theme="dark"] body {
        background-color: var(--hm-bg-page) !important;
        color: var(--hm-text-light) !important;
      }

      html[data-theme="dark"] .bg-parchment-bg,
      html[data-theme="dark"] .bg-\\[\\#FAF4E8\\],
      html[data-theme="dark"] .bg-\\[\\#E8DEC8\\],
      html[data-theme="dark"] .bg-\\[\\#EFE4CF\\] {
        background-color: var(--hm-bg-page) !important;
        color: var(--hm-text-light) !important;
      }

      html[data-theme="dark"] .bg-parchment-card,
      html[data-theme="dark"] .bg-\\[\\#F2E8D5\\] {
        background-color: var(--hm-bg-card) !important;
        color: var(--hm-text-light) !important;
      }

      html[data-theme="dark"] .bg-white {
        background-color: var(--hm-bg-surface) !important;
        color: var(--hm-text-light) !important;
      }

      html[data-theme="dark"] header,
      html[data-theme="dark"] footer,
      html[data-theme="dark"] #mobile-menu,
      html[data-theme="dark"] .bg-hachok-dark {
        background-color: var(--hm-bg-dark) !important;
        color: var(--hm-text-light) !important;
      }

      html[data-theme="dark"] .bg-hachok-dark-hover:hover {
        background-color: var(--hm-bg-dark-deep) !important;
      }

      /* Світлий молочний текст на темних картках, схемах та відгуках */
      html[data-theme="dark"] .text-hachok-dark,
      html[data-theme="dark"] .text-hachok-text,
      html[data-theme="dark"] .text-hachok-muted,
      html[data-theme="dark"] .text-stone-300,
      html[data-theme="dark"] .text-stone-400,
      html[data-theme="dark"] .text-stone-500,
      html[data-theme="dark"] .text-stone-600,
      html[data-theme="dark"] .text-stone-700,
      html[data-theme="dark"] h1,
      html[data-theme="dark"] h2,
      html[data-theme="dark"] h3,
      html[data-theme="dark"] h4,
      html[data-theme="dark"] p,
      html[data-theme="dark"] li,
      html[data-theme="dark"] label {
        color: var(--hm-text-light) !important;
      }

      /* Картки та елементи секції відгуків у темній темі */
      html[data-theme="dark"] [id*="review"] article,
      html[data-theme="dark"] [id*="review"] .bg-white,
      html[data-theme="dark"] [id*="review"] .bg-parchment-card,
      html[data-theme="dark"] [id*="review"] .bg-parchment-bg,
      html[data-theme="dark"] [class*="review"] article,
      html[data-theme="dark"] [class*="review"] .bg-white,
      html[data-theme="dark"] [class*="review"] .bg-parchment-card,
      html[data-theme="dark"] [class*="review"] .bg-parchment-bg {
        background-color: var(--hm-bg-card) !important;
        color: var(--hm-text-light) !important;
        border-color: var(--hm-gold) !important;
      }

      html[data-theme="dark"] .border-hachok-dark {
        border-color: var(--hm-gold) !important;
      }

      /* Поля пошуку та вводу: молочно-білий текст і placeholder */
      html[data-theme="dark"] input,
      html[data-theme="dark"] textarea,
      html[data-theme="dark"] select {
        background-color: var(--hm-bg-surface) !important;
        color: var(--hm-text-light) !important;
        border-color: var(--hm-gold) !important;
      }
      html[data-theme="dark"] input::placeholder,
      html[data-theme="dark"] textarea::placeholder {
        color: var(--hm-text-cream) !important;
        opacity: 0.85;
      }

 html[data-theme="dark"] .cartouche-header {
        background-image: url('../assets/icons/green_decor (1).svg') !important;
        background-repeat: no-repeat !important;
        background-position: center !important;
        background-size: contain !important;
        background-color: transparent !important;
      }

      html[data-theme="dark"] .cartouche-header h2,
      html[data-theme="dark"] .cartouche-header .cartouche-title,
      html[data-theme="dark"] .cartouche-header span,
      html[data-theme="dark"] .cartouche-header a {
        background: transparent !important;
        color: var(--hm-text-light) !important;
        border: none !important;
        box-shadow: none !important;
        outline: none !important;
      }

      /* Золоті кнопки: темний текст для чіткого контрасту */
      html[data-theme="dark"] .bg-hachok-gold,
      html[data-theme="dark"] .bg-hachok-gold *,
      html[data-theme="dark"] .bg-hachok-gold-hover,
      html[data-theme="dark"] .bg-hachok-gold-hover * {
        color: var(--hm-bg-page) !important;
      }

      /* Віджет Нитковимірювача: темний фон та світлий молочний текст */
      html[data-theme="dark"] #hachok-measurer-drawer,
      html[data-theme="dark"] #hachok-measurer-drawer * {
        color: var(--hm-text-light) !important;
      }

      html[data-theme="dark"] #hachok-measurer-drawer {
        background-color: var(--hm-bg-card) !important;
        border-color: var(--hm-gold) !important;
      }

      html[data-theme="dark"] .hm-menu-item,
      html[data-theme="dark"] .hm-meter-box,
      html[data-theme="dark"] .hm-nav-arrow,
      html[data-theme="dark"] .hm-note,
      html[data-theme="dark"] .hm-track-zone,
      html[data-theme="dark"] .hm-field {
        background-color: var(--hm-bg-surface) !important;
        border-color: var(--hm-gold) !important;
      }

      html[data-theme="dark"] .hm-ornament-title,
      html[data-theme="dark"] .hm-ornament-title * {
        background-color: var(--hm-bg-dark) !important;
        border-color: var(--hm-gold) !important;
      }

      html[data-theme="dark"] .hm-btn-dark,
      html[data-theme="dark"] .hm-btn-dark * {
        background-color: var(--hm-gold) !important;
        color: var(--hm-bg-page) !important;
        border-color: var(--hm-gold) !important;
      }

      /* Світла кнопка "< ЯК ЗАФІКСУВАТИ МИШКУ?" лишається з темним текстом */
      html[data-theme="dark"] #hm-how-fix-btn,
      html[data-theme="dark"] #hm-how-fix-btn * {
        background-color: var(--hm-text-light) !important;
        color: var(--hm-bg-page) !important;
        border-color: var(--hm-gold) !important;
      }

      /* Кнопка перемикання теми */
      #hachok-theme-toggle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        border-radius: 9999px;
        border: 1px solid #D9B868;
        background: transparent;
        color: #D9B868;
        cursor: pointer;
        font-size: 15px;
      }
      #hachok-theme-toggle:hover {
        background: rgba(217, 184, 104, 0.18);
        transform: scale(1.06);
      }
    `;
    document.head.appendChild(style);
  }

  // Підміна gold_decor / green_decor на версію з " (1)" у темній темі та назад у світлій
  function swapDecorImages(isDark) {
    const imgs = $$('img[src*="gold_decor"], img[src*="green_decor"]');
    imgs.forEach((img) => {
      if (!img.dataset.origSrc) {
        img.dataset.origSrc = img.getAttribute('src') || '';
      }
      const orig = img.dataset.origSrc;
      if (!orig) return;

      if (isDark) {
        const variant1 = orig.replace(
          /(gold_decor|green_decor)(?:\s*\(1\)|%20\(1\))?(\.svg)$/i,
          '$1 (1)$2'
        );
        if (img.getAttribute('src') !== variant1) {
          img.setAttribute('src', variant1);
        }
      } else if (img.getAttribute('src') !== orig) {
        img.setAttribute('src', orig);
      }
    });
  }

  function applyTheme(mode) {
    const clean = mode === 'dark' ? 'dark' : 'light';
    const isDark = clean === 'dark';

    document.documentElement.setAttribute('data-theme', clean);
    saveTheme(clean);
    swapDecorImages(isDark);

    const btn = $('#hachok-theme-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', isDark ? 'Увімкнути світлу тему' : 'Увімкнути темну тему');
      btn.setAttribute('title', isDark ? 'Світла тема' : 'Темна тема');
      btn.innerHTML = isDark
        ? '<i class="fas fa-sun" aria-hidden="true"></i>'
        : '<i class="fas fa-moon" aria-hidden="true"></i>';
    }
  }

  function toggleTheme(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const current = document.documentElement.getAttribute('data-theme') || getSavedTheme();
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  function injectHeaderButton() {
    if ($('#hachok-theme-toggle')) return;
    const headerRight = $('header .flex.items-center.gap-3');
    if (!headerRight) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'hachok-theme-toggle';
    btn.addEventListener('click', toggleTheme);
    headerRight.prepend(btn);
  }

  // Перенесення іконок соцмереж у футері ближче до навігації
  function moveFooterSocials() {
    const footer = $('footer');
    if (!footer) return;
    const nav = $('nav', footer);
    if (!nav) return;

    const socialLink = $('a[href*="instagram.com"], a[href*="twitter.com"]', footer);
    const socialGroup = socialLink?.parentElement;
    if (!socialGroup || socialGroup.tagName === 'NAV') return;

    socialGroup.classList.remove('gap-4');
    socialGroup.classList.add('gap-3', 'md:mr-auto');
    nav.insertAdjacentElement('afterend', socialGroup);
  }

  function init() {
    injectThemeStyles();
    injectHeaderButton();
    moveFooterSocials();
    applyTheme(getSavedTheme());
  }

  window.HachokTheme = {
    setTheme: applyTheme,
    toggle: toggleTheme,
    getTheme: () => document.documentElement.getAttribute('data-theme') || 'light',
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();