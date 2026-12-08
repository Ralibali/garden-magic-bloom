import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));

// Render the same components used on the public routes, with no browser or CMS session.
export async function loadSeasonContent() {
  const { outputFiles } = await build({
    stdin: { contents: [
      "export * from './src/components/GrowingGuideBody';",
      "export * from './src/components/ZoneGuideBody';",
      "export * from './src/lib/zoneProfiles';",
      "export * from './src/lib/growingGuides';",
      "export * from './src/components/SoilExplanation';",
      "export * from './src/lib/soilCalculator';",
      "export * from './src/components/RotationExplanation';",
      "export * from './src/lib/rotationCheck';",
      "export * from './src/lib/seasonArticles';",
      "export * from './supabase/functions/_shared/publicSeoRoutes';",
    ].join('\n'), resolveDir: root },
    bundle: true, jsx: 'automatic', write: false, format: 'esm', platform: 'browser', target: 'es2022',
    alias: { '@': join(root, 'src') }, define: { 'process.env.NODE_ENV': '"production"' },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

export function seasonPages(lib) {
  const render = (component, props) => renderToStaticMarkup(createElement(component, props));
  const pages = [
    { route: lib.SOIL_PATH, title: lib.SOIL_TITLE + ' – liter, säckar och vikt', heading: lib.SOIL_TITLE, description: lib.SOIL_DESCRIPTION,
      modifiedTime: '2026-12-05T00:00:00.000Z', contentHtml: render(lib.SoilExplanation) },
    { route: lib.ROTATION_PATH, title: lib.ROTATION_TITLE, heading: lib.ROTATION_TITLE, description: lib.ROTATION_DESCRIPTION,
      modifiedTime: '2026-12-08T00:00:00.000Z', contentHtml: render(lib.RotationExplanation) },
    { route: lib.ZONE_PATH, title: lib.ZONE_HEADING + ' Sveriges odlingszoner 1–8', heading: lib.ZONE_HEADING,
      description: lib.ZONE_DESCRIPTION, contentHtml: render(lib.ZoneOverviewBody), schemaType: 'CollectionPage' },
    ...lib.zoneProfiles.map(profile => {
      const heading = `Odla i zon ${profile.zone} – ${profile.region}`;
      return { route: `${lib.ZONE_PATH}/${profile.zone}`, title: heading, heading, description: profile.description,
        contentHtml: render(lib.ZoneGuideBody, { profile }) };
    }),
    ...lib.growingGuides.map(guide => ({
      route: `/vaxter/${guide.slug}`, title: guide.title + ' | Odlingsdagboken', heading: guide.title,
      description: guide.description, plantName: guide.name, image: guide.image || undefined, imageAlt: guide.name,
      type: 'article', figureHtml: render(lib.GrowingGuidePhoto, { guide }), schema: lib.growingGuideSchema(guide), contentHtml: render(lib.GrowingGuideBody, { guide }),
    })),
  ];
  return pages.map(page => ({ modifiedTime: '2026-11-30T00:00:00.000Z', ...page }));
}
