import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const { StaticRouter } = require('react-router-dom');

/** Render the anonymous homepage using the same components as the browser. */
export async function renderPublicHome() {
  const boundaries = {
    '@/hooks/useAuth': 'export const useAuth = () => ({isAuthenticated:false,loading:false,user:null});',
    '@/hooks/useSeo': 'export const Seo = () => null;',
    '@/lib/analytics': 'export const trackEvent = () => {};',
    '@/lib/plausible': 'export const plausibleEvent = () => {};',
    '@/components/StickySignupBar': 'export default function StickySignupBar(){return null;}',
  };
  const result = await build({
    stdin: {
      contents: "export {default} from './src/pages/GrowthHome'; export {HOME_META,HOME_SCHEMA} from './src/lib/homeContent';",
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
  const { default: Home, HOME_META, HOME_SCHEMA } = bundled.exports;
  const rootHtml = renderToStaticMarkup(createElement(StaticRouter, { location: '/' }, createElement(Home)));
  return { ...HOME_META, rootHtml, schema: HOME_SCHEMA };
}
