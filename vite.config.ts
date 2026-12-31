import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Fails the build if the API address is missing or, for production, not https. */
const apiOrigin = (mode: string) => {
  const raw = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL ?? '';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`VITE_API_URL is missing or not a URL (got "${raw}"). Set it in .env.${mode}.`);
  }
  if (mode === 'production' && url.protocol !== 'https:') throw new Error('VITE_API_URL must be https:// for production builds.');
  if (url.pathname !== '/' || url.search) throw new Error('VITE_API_URL is the API origin only, e.g. https://api.caffido.pk');
  return url.origin;
};

/**
 * Production builds get a strict Content-Security-Policy as a <meta> tag as a second lock. The page may talk only to
 * itself and the API. Caddy sends the main policy (plus frame-ancestors, which a meta tag cannot set) as a header.
 */
const cspMeta = (api: string): Plugin => ({
  name: 'caffido-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${[
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        `img-src 'self' data: ${api} https://tile.openstreetmap.org`,
        "font-src 'self'",
        `connect-src ${api}`,
        // Email previews are pages served by the API, sandboxed.
        `frame-src ${api}`,
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
      ].join('; ')}" />`,
    ),
});

export default defineConfig(({ mode }) => {
  const api = apiOrigin(mode);
  return {
    plugins: [react(), tailwind(), cspMeta(api)],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { port: 5173, strictPort: true },
    preview: { port: 5173, strictPort: true },
    build: {
      sourcemap: false,
      target: 'es2022',
      assetsInlineLimit: 0,
      // Charts and the framework change less often than our pages, so they get their own cacheable files.
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'charts', test: /node_modules[\\/](recharts|d3-|victory-vendor|decimal\.js|es-toolkit)/ },
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|@tanstack)[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
