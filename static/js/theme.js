try {
  if (localStorage.getItem('lancaster-theme') === 'light') document.documentElement.dataset.theme = 'light';
} catch {
  // The default theme works when storage is unavailable.
}
