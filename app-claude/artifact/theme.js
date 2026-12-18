(() => {
  let theme = window.aios?.initialTheme;
  if (!theme) { try { theme = localStorage.getItem('aios-theme'); } catch {} }
  const colors = () => theme === 'light' ? { background: '#f9fbf7', foreground: '#23302c', cursor: '#46632a', selectionBackground: '#c4d6b5', black: '#23302c', white: '#62706b', brightWhite: '#24342d' } : { background: '#101419', foreground: '#e4e8eb', cursor: '#c1d990', selectionBackground: '#40503d' };
  function apply(value) {
    theme = value === 'light' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme;
    window.dispatchEvent(new CustomEvent('aios-theme-changed', { detail: theme }));
  }
  apply(theme);
  window.aiosTheme = Object.freeze({
    current: () => theme,
    terminalColors: colors,
    set: async value => {
      if (!['light', 'dark'].includes(value)) throw Error('Thème non reconnu.');
      if (window.aios?.saveTheme) { const result = await window.aios.saveTheme(value); if (!result.ok) throw Error(result.error); }
      else localStorage.setItem('aios-theme', value);
      apply(value);
    }
  });
})();
