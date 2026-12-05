import { escapeHtml } from './prerender-lib.mjs';

const base = '/odlingskalender';

/** Supply the public default (zone 3) before the visitor selects another zone. */
export function monthCalendarPage(lib, page, date = new Date()) {
  const year = lib.guideSeasonYear(date);
  if (page.route === base) {
    const months = lib.MONTH_NAMES_SV.map((slug, i) =>
      `<li><a href="${base}/${slug}">${lib.MONTH_NAMES_TITLE[i]}</a></li>`).join('');
    const currentMonth = lib.MONTH_NAMES_SV[date.getMonth()];
    const currentYear = date.getFullYear();
    const currentHref = `${base}/${currentMonth}${currentYear === year ? '' : `?ar=${currentYear}#sasong-${currentYear}`}`;
    return {
      ...page,
      title: `Odlingskalender ${year} – månad för månad i din zon`,
      heading: `Odlingskalender ${year}`,
      contentHtml: `<p>${escapeHtml(page.description)}</p><p><a href="${currentHref}">Aktuell månad – ${currentMonth} ${currentYear}</a></p><nav aria-label="Årets månader"><ul>${months}</ul></nav><p><a href="/sakalender">Såkalender per gröda</a></p>`,
    };
  }

  const monthName = page.route.slice(base.length + 1);
  const monthIndex = lib.MONTH_NAMES_SV.indexOf(monthName);
  if (monthIndex === -1) return page;
  const zone = lib.REFERENCE_ZONE;
  const currentYear = date.getFullYear();
  const current = year !== currentYear && monthIndex === date.getMonth()
    ? `<section id="sasong-${currentYear}"><h2>Aktuell månad – ${monthName} ${currentYear}</h2>${monthActivitiesHtml(lib, monthIndex, currentYear)}</section>`
    : '';
  return {
    ...page,
    heading: `Odlingskalender för ${monthName} ${year}`,
    title: `Odlingskalender ${monthName} ${year} – så, plantera och skörda i zon ${zone}`,
    afterContentHtml: `<p>Veckor för ${monthName} ${year} i zon ${zone}.</p>${monthActivitiesHtml(lib, monthIndex, year)}${current}<p><a href="${base}">Hela odlingskalendern</a></p>`,
  };
}

function monthActivitiesHtml(lib, monthIndex, year) {
  const monthName = lib.MONTH_NAMES_SV[monthIndex];
  const zone = lib.REFERENCE_ZONE;
  const activities = lib.getMonthActivities(monthIndex + 1, zone, year);
  const sections = lib.CALENDAR_SECTIONS.flatMap(({ key, heading }) => {
    if (!activities[key].length) return [];
    const rows = activities[key].map(crop => {
      const link = `${lib.SATIDER_PATH}/${lib.cropSlug(crop.name)}`;
      return `<li><a href="${link}">${escapeHtml(crop.name)}</a> · ${escapeHtml(crop.weekLabel)}${crop.note ? ' · ' + escapeHtml(crop.note) : ''}</li>`;
    });
    return `<section><h2>${escapeHtml(heading(monthName))}</h2><ul>${rows.join('')}</ul></section>`;
  });
  if (activities.other.length) {
    const tasks = activities.other.map(task => `<li><strong>${escapeHtml(task.title)}</strong> · ${escapeHtml(task.description)}</li>`);
    sections.push(`<section><h2>Övrigt i ${monthName}</h2><ul>${tasks.join('')}</ul></section>`);
  }
  return sections.join('');
}
