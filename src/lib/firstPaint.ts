/** HTML som bygget skrev i sidan. main.tsx sparar den innan React tar över. */
let markup = '';
let path = '';

export function keepFirstPaint(root: HTMLElement | null) {
  markup = root?.querySelector('#main-content') ? root.innerHTML : '';
  path = window.location.pathname;
}

/** Bara den sida besökaren landade på. Efter ett sidbyte passar texten inte längre. */
export const firstPaint = () => window.location.pathname === path ? markup : '';

/**
 * Startar appen när den färdiga texten har visats en gång. Annars ritar React om sidan före
 * första visningen, och besökaren får vänta på koden i onödan. Webbläsaren säger till när
 * texten syns. Dolda flikar ritas inte, och äldre webbläsare saknar signalen: då startar appen ändå.
 */
export function afterFirstPaint(root: HTMLElement, start: () => void) {
  const supported = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('paint');
  if (!supported || document.hidden || !root.querySelector('#main-content')) return start();
  let started = false;
  const once = () => {
    if (started) return;
    started = true;
    observer.disconnect();
    start();
  };
  const observer = new PerformanceObserver(list => {
    if (list.getEntriesByName('first-contentful-paint').length) setTimeout(once);
  });
  observer.observe({ type: 'paint', buffered: true });
  setTimeout(once, 1500);
}
