import { defineConfig } from 'vite';
import { resolve, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export default defineConfig({
  define: { 'import.meta.env.VITE_SUNNY_DEMO': JSON.stringify(process.env.NETLIFY === 'true' && process.env.BRANCH === 'develop' && ['branch-deploy','deploy-preview'].includes(process.env.CONTEXT) ? 'true' : 'false') },
  root: 'public',
  publicDir: 'static',
  plugins: [
    {
      name: 'sunny-shop-offline',
      apply: 'build',
      closeBundle() {
        const dist = resolve('dist'),
          worker = join(dist, 'sw.js');
        const html = readFileSync(join(dist, 'index.html'), 'utf8');
        const assets = [...new Set(html.match(/\/assets\/[^"\s]+/g) || [])].sort();
        const version = createHash('sha256')
          .update(JSON.stringify(assets))
          .update(readFileSync(worker))
          .update(readFileSync(join(dist, 'index.html')))
          .digest('hex')
          .slice(0, 16);
        const source = readFileSync(worker, 'utf8')
          .replace('sunny-shop-v1', 'sunny-shop-' + version)
          .replace('/* PRECACHE */', ',' + assets.map((asset) => JSON.stringify(asset)).join(','));
        writeFileSync(worker, source);
        const ownerWorker = join(dist, 'owner', 'sw.js');
        const ownerHtml = readFileSync(join(dist, 'owner', 'index.html'));
        // Only the HTML entry and module-preload dependencies are needed offline.
        // Charts and Firebase SDKs are loaded online on demand, not precached.
        const ownerAssets = [...new Set(ownerHtml.toString('utf8').match(/\/assets\/[^"\s]+/g) || [])].sort();
        const ownerSource = readFileSync(ownerWorker, 'utf8');
        const ownerVersion = createHash('sha256').update(ownerSource).update(ownerHtml)
          .update(readFileSync(join(dist, 'owner', 'manifest.webmanifest')))
          .update(JSON.stringify(ownerAssets)).digest('hex').slice(0, 16);
        writeFileSync(ownerWorker, ownerSource.replace('sunny-owner-v1', 'sunny-owner-' + ownerVersion)
          .replace('/* PRECACHE */', ',' + ownerAssets.map(asset => JSON.stringify(asset)).join(',')));
      },
    },
  ],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        shop: resolve('public/index.html'),
        owner: resolve('public/owner/index.html'),
      },
    },
  },
});
