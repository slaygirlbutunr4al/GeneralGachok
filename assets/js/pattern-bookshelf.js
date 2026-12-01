(function () {
  'use strict';

  const SUPABASE_URL = 'https://aviukajqbzmgbtwjijmk.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_lkqx0Wf0GyBdsd4u69Sryg_BELv1YHM';

  const FALLBACK_PATTERNS = [
    {
      id_pattern: 1,
      name_pattern: 'Сніжинка Ґренні',
      image_url: 'assets/images/lib_img.png',
    },
    {
      id_pattern: 2,
      name_pattern: 'Ажурна Серветка',
      image_url: 'assets/images/vym.png',
    },
    {
      id_pattern: 3,
      name_pattern: 'Затишний Плед',
      image_url: 'assets/images/image-row.png',
    },
    {
      id_pattern: 4,
      name_pattern: 'Візерунок Коса',
      image_url: 'assets/images/imageVidl.png',
    },
  ];

  function injectBookshelfStyles() {
    if (document.getElementById('hachok-bookshelf-styles')) return;

    const style = document.createElement('style');
    style.id = 'hachok-bookshelf-styles';
    style.textContent = `
      /* Світла тема: зелені книжки з золотими буквами */
      :root {
        --book-spine-bg: #343E19;
        --book-spine-border: #D9B868;
        --book-spine-text: #D9B868;
        --book-cover-bg: #FAF4E8;
      }

      /* Темна тема: золоті книжки з зеленими буквами */
      html[data-theme="dark"] {
        --book-spine-bg: #D9B868;
        --book-spine-border: #343E19;
        --book-spine-text: #1E251B;
        --book-cover-bg: #141810;
      }

      .bookshelf-shelf {
        display: flex;
        align-items: stretch;
        justify-content: center;
        gap: 12px;
        overflow-x: auto;
        padding: 12px 4px 18px;
        min-height: 360px;
      }

      .bookshelf-status {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        font-family: 'Cormorant Garamond', serif;
        font-size: 1.5rem;
        font-weight: 700;
        color: var(--hm-text-dark, #343E19);
      }

      .pattern-book {
        display: flex;
        height: 350px;
        flex: 0 0 auto;
        border: 2px solid var(--book-spine-border);
        box-shadow: 0 8px 18px rgba(0, 0, 0, 0.18);
        transition: transform 0.3s ease, box-shadow 0.3s ease, border-color 0.25s ease;
        background-color: var(--book-spine-bg);
      }

      .pattern-book:hover,
      .pattern-book:focus-within {
        transform: translateY(-6px);
        box-shadow: 0 14px 26px rgba(0, 0, 0, 0.28);
      }

      /* Корінець книжки: суворо обмежений прямокутник */
      .pattern-book__spine {
        width: 66px;
        min-width: 66px;
        max-width: 66px;
        height: 100%;
        background-color: var(--book-spine-bg) !important;
        color: var(--book-spine-text) !important;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 12px 6px;
        overflow: hidden;
        box-sizing: border-box;
        user-select: none;
        border-right: 1px solid var(--book-spine-border);
        transition: background-color 0.25s ease, color 0.25s ease;
      }

      .pattern-book__spine-label {
        display: block;
        writing-mode: vertical-rl;
        text-orientation: mixed;
        font-family: 'Cormorant Garamond', serif;
        font-weight: 700;
        letter-spacing: 0.05em;
        line-height: 1.05;
        text-transform: uppercase;
        text-align: center;
        max-width: 100%;
        max-height: 100%;
        overflow: hidden;
        word-break: break-word;
        overflow-wrap: anywhere;
      }

      /* Висувна/розкривна панель з фото схеми при наведенні */
      .pattern-book__cover {
        width: 0;
        opacity: 0;
        overflow: hidden;
        height: 100%;
        background-color: var(--book-cover-bg);
        transition: width 0.38s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease;
        display: block;
        position: relative;
      }

      .pattern-book:hover .pattern-book__cover,
      .pattern-book:focus-within .pattern-book__cover,
      .pattern-book.is-open .pattern-book__cover {
        width: 270px;
        opacity: 1;
      }

      .pattern-book__cover img {
        width: 270px;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .pattern-book__placeholder {
        width: 270px;
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 16px;
        text-align: center;
        font-size: 0.875rem;
        font-weight: 700;
        color: var(--hm-text-dark, #343E19);
      }

      @media (max-width: 640px) {
        .bookshelf-shelf {
          justify-content: flex-start;
        }
        .pattern-book {
          height: 290px;
        }
        .pattern-book__spine {
          width: 54px;
          min-width: 54px;
          max-width: 54px;
          padding: 10px 4px;
        }
        .pattern-book:hover .pattern-book__cover,
        .pattern-book:focus-within .pattern-book__cover,
        .pattern-book.is-open .pattern-book__cover {
          width: 210px;
        }
        .pattern-book__cover img,
        .pattern-book__placeholder {
          width: 210px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"');
  }

  /**
   * Динамічно підбирає розмір шрифту, щоб текст у writing-mode: vertical-rl
   * поміщався і по висоті корінця, і по його ширині (за кількістю рядків).
   */
  function fitAllSpines() {
    const spines = document.querySelectorAll('#bookshelfGrid .pattern-book__spine');
    spines.forEach((spine) => {
      const label = spine.querySelector('.pattern-book__spine-label');
      if (!label) return;

      const styles = window.getComputedStyle(spine);
      const padTop = parseFloat(styles.paddingTop) || 0;
      const padBottom = parseFloat(styles.paddingBottom) || 0;
      const padLeft = parseFloat(styles.paddingLeft) || 0;
      const padRight = parseFloat(styles.paddingRight) || 0;

      const availHeight = Math.max(40, spine.clientHeight - padTop - padBottom);
      const availWidth = Math.max(20, spine.clientWidth - padLeft - padRight);

      const maxFontSize = window.innerWidth <= 640 ? 15 : 18;
      const minFontSize = 9;

      let chosenSize = minFontSize;

      for (let size = maxFontSize; size >= minFontSize; size -= 0.5) {
        label.style.fontSize = `${size}px`;
        // При vertical-rl висота тексту уздовж осі вертикального читання — це scrollHeight,
        // а товщина стовпців тексту — це scrollWidth.
        const fitsHeight = label.scrollHeight <= availHeight + 1;
        const fitsWidth = label.scrollWidth <= availWidth + 1;

        if (fitsHeight && fitsWidth) {
          chosenSize = size;
          break;
        }
      }

      label.style.fontSize = `${chosenSize}px`;
    });
  }

  function renderBooks(patterns) {
    const grid = document.getElementById('bookshelfGrid');
    if (!grid) return;

    if (!Array.isArray(patterns) || patterns.length === 0) {
      grid.innerHTML = '<div class="bookshelf-status">Схем у галереї поки немає</div>';
      return;
    }

    grid.innerHTML = patterns
      .map((item, idx) => {
        const title = escapeHtml(item.name_pattern || `Схема #${item.id_pattern || idx + 1}`);
        const imgUrl = item.image_url ? escapeHtml(item.image_url) : '';
        const patternLink = item.id_pattern ? `pattern.html?id=${encodeURIComponent(item.id_pattern)}` : 'catalog.html';

        const coverContent = imgUrl
          ? `<img src="${imgUrl}" alt="Схема ${title}" loading="lazy" decoding="async">`
          : `<div class="pattern-book__placeholder">
               <i class="fas fa-scroll text-2xl" aria-hidden="true"></i>
               <span>${title}</span>
             </div>`;

        return `
          <div class="pattern-book" role="listitem">
            <div class="pattern-book__spine" title="${title}">
              <span class="pattern-book__spine-label">${title}</span>
            </div>
            <a
              class="pattern-book__cover"
              href="${imgUrl || 'assets/images/lib_img.png'}"
              data-fancybox="pattern-bookshelf"
              data-caption="${title} — <a href='${patternLink}' style='color:#D9B868;text-decoration:underline;'>Відкрити схему</a>"
              aria-label="Переглянути фото схеми ${title}"
            >
              ${coverContent}
            </a>
          </div>
        `;
      })
      .join('');

    requestAnimationFrame(() => {
      fitAllSpines();
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(fitAllSpines);
      }
    });

    grid.querySelectorAll('.pattern-book').forEach((book) => {
      const link = book.querySelector('.pattern-book__cover');
      link?.addEventListener('click', (e) => {
        const isTouchLike = window.matchMedia('(hover: none)').matches;
        if (isTouchLike && !book.classList.contains('is-open')) {
          e.preventDefault();
          grid.querySelectorAll('.pattern-book.is-open').forEach((other) => {
            if (other !== book) other.classList.remove('is-open');
          });
          book.classList.add('is-open');
        }
      });
    });

    if (window.Fancybox && typeof window.Fancybox.bind === 'function') {
      window.Fancybox.destroy();
      window.Fancybox.bind('[data-fancybox="pattern-bookshelf"]', {
        Thumbs: { autoStart: false },
      });
    }
  }

  async function loadPatternsFromDb() {
    try {
      if (window.supabase && typeof window.supabase.createClient === 'function' && !SUPABASE_ANON_KEY.includes('ВСТАВТЕ_СЮДИ')) {
        const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        const { data, error } = await client
          .from('pattern')
          .select('id_pattern, name_pattern, image_url')
          .order('id_pattern', { ascending: false })
          .limit(10);

        if (!error && Array.isArray(data) && data.length > 0) {
          renderBooks(data);
          return;
        }
      }
    } catch (err) {
      console.warn('Не вдалося завантажити схеми з БД, використано резервний список:', err);
    }

    renderBooks(FALLBACK_PATTERNS);
  }

  function init() {
    injectBookshelfStyles();
    loadPatternsFromDb();
    window.addEventListener('resize', fitAllSpines);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();