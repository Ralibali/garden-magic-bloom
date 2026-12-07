/** Keyboard and touch users can scroll a wide table without moving the page. */
export function wrapTablesForMobile(html) {
  return html.replace(/<table(?:\s[^>]*)?>[\s\S]*?<\/table>/gi, table => {
    const calendar = table.includes('<caption id="calendar-table-caption">');
    const attributes = calendar
      ? 'class="calendar-table-scroll" aria-labelledby="calendar-table-caption"'
      : 'class="table-wrapper table-scroll" aria-label="Tabell – scrolla i sidled"';
    return `<div ${attributes} tabindex="0" role="region">${table}</div>`;
  });
}
