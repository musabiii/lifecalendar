{
  const storageKey = 'pinarik-theme';
  const themes = new Set(['light', 'dark', 'forest']);
  const root = document.documentElement;
  root.dataset.theme = 'light';
  try {
    const saved = localStorage.getItem(storageKey);
    if (themes.has(saved)) root.dataset.theme = saved;
  } catch {
    // The light theme is available even when browser storage is blocked.
  }

  document.addEventListener('DOMContentLoaded', () => {
    const menu = document.getElementById('theme-menu');
    const trigger = menu.querySelector('summary');
    const choices = menu.querySelectorAll('[data-theme-choice]');
    const error = document.getElementById('theme-error');
    function updateSelection() {
      for (const choice of choices) {
        choice.setAttribute('aria-pressed', String(choice.dataset.themeChoice === root.dataset.theme));
      }
    }
    updateSelection();

    for (const choice of choices) {
      choice.addEventListener('click', () => {
        const theme = choice.dataset.themeChoice;
        root.dataset.theme = theme;
        updateSelection();
        menu.open = false;
        trigger.focus();
        try {
          localStorage.setItem(storageKey, theme);
          error.textContent = '';
        } catch {
          error.textContent = 'Браузер не сохранил тему. Она действует до перезагрузки страницы.';
        }
      });
    }
    menu.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !menu.open) return;
      event.preventDefault();
      menu.open = false;
      trigger.focus();
    });
    document.addEventListener('click', event => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener('focusout', event => {
      if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
  });
}
