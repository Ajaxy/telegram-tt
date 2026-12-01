import { applyTheme } from './neogram';

applyTheme((() => {
  try {
    const theme = window.localStorage.getItem('neogram.theme');
    return theme === 'dark' || theme === 'light' ? theme : 'neon';
  } catch (err) {
    return 'neon';
  }
})());
