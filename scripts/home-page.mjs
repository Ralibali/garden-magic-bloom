import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const { StaticRouter } = require('react-router-dom');

/** Render anonymous public pages using the same components as the browser. */
async function renderPublicPage(contents, route, metaExport, schemaExport) {
  const boundaries = {
    '@/hooks/useAuth': 'export const useAuth = () => ({isAuthenticated:false,loading:false,user:null});',
    '@/hooks/useSeo': 'export const Seo = () => null;',
    '@/lib/analytics': 'export const trackEvent = () => {};',
    '@/lib/plausible': 'export const plausibleEvent = () => {};',
    '@/components/StickySignupBar': 'export default function StickySignupBar(){return null;}',
  };
  const result = await build({
    stdin: {
      contents,
      resolveDir: root,
    },
    bundle: true, jsx: 'automatic', write: false, format: 'cjs', platform: 'node',
    packages: 'external', target: 'node22', loader: { '.css': 'empty' },
    alias: { '@': join(root, 'src') }, define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'public-home-browser-boundaries', setup(builder) {
      builder.onResolve({ filter: /^@\// }, args => Object.hasOwn(boundaries, args.path) ? { path: args.path, namespace: 'public-home' } : undefined);
      builder.onLoad({ filter: /.*/, namespace: 'public-home' }, args => ({ contents: boundaries[args.path], loader: 'js' }));
    } }],
  });
  const bundled = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, bundled, bundled.exports);
  const { default: Page } = bundled.exports;
  const rootHtml = renderToStaticMarkup(createElement(StaticRouter, { location: route }, createElement(Page)));
  return { ...bundled.exports[metaExport], rootHtml, schema: bundled.exports[schemaExport] };
}

export function renderPublicHome() {
  return renderPublicPage("export {default} from './src/pages/GrowthHome'; export {HOME_META,HOME_SCHEMA} from './src/lib/homeContent';", '/', 'HOME_META', 'HOME_SCHEMA');
}

export function renderPublicPricing() {
  return renderPublicPage("export {default} from './src/pages/Priser'; export {PRICING_META,PRICING_SCHEMA} from './src/lib/publicPricing';", '/priser', 'PRICING_META', 'PRICING_SCHEMA');
}
