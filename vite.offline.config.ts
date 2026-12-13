import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/**
 * Puts everything into one HTML file that opens from disk. Browsers refuse to load
 * module scripts and workers from file addresses, so both are carried inside the page.
 */
const singleFile = (): Plugin => ({
  name: 'single-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    if (page?.type !== 'asset') return this.error('index.html was not built');
    let html = String(page.source);
    const scripts: string[] = [];
    const styles: string[] = [];
    const put = (pattern: RegExp, tag: string) => {
      if (!pattern.test(html)) this.error(`nothing to replace for ${pattern}`);
      html = html.replace(pattern, () => tag);
    };

    const theme = readFileSync(path('public/theme.js'), 'utf8');
    scripts.push(theme);
    put(/<script src="[^"]*theme\.js"><\/script>/, `<script>${theme}</script>`);
    const icon = readFileSync(path('public/favicon.svg')).toString('base64');
    put(/href="[^"]*favicon\.svg"/, `href="data:image/svg+xml;base64,${icon}"`);

    for (const [name, file] of Object.entries(bundle)) {
      if (name === 'index.html') continue;
      if (file.type === 'chunk') {
        const code = file.code.replaceAll('</script', '<\\/script');
        scripts.push(code);
        put(/<script type="module"[^>]*src="[^"]+"><\/script>/, `<script type="module">${code}</script>`);
      } else if (name.endsWith('.css')) {
        const css = String(file.source);
        styles.push(css);
        put(/<link rel="stylesheet"[^>]*>/, `<style>${css}</style>`);
      } else this.error(`${name} has no place in a single file`);
      delete bundle[name];
    }

    const policy = [
      "default-src 'none'",
      `script-src ${scripts.map(hash).join(' ')}`,
      'worker-src blob:',
      `style-src ${styles.map(hash).join(' ')}`,
      'img-src data:',
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; ');
    put(/<head>/, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    page.source = html;
    page.fileName = 'sweepeq-offline.html';
  },
});

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), singleFile()],
  resolve: { alias: [{ find: /^\.\/workers$/, replacement: path('src/dsp/workers.inline.ts') }] },
  worker: { format: 'iife' },
  build: { outDir: 'dist-offline', modulePreload: { polyfill: false } },
});
