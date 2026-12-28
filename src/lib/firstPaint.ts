/** HTML som bygget skrev i sidan. main.tsx sparar den innan React tar över. */
let markup = '';
let path = '';

export function keepFirstPaint(root: HTMLElement | null) {
  markup = root?.querySelector('#main-content') ? root.innerHTML : '';
  path = window.location.pathname;
}

/** Bara den sida besökaren landade på. Efter ett sidbyte passar texten inte längre. */
export const firstPaint = () => window.location.pathname === path ? markup : '';
