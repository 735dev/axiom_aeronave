import { createHash } from 'crypto';
import { readdirSync, readFileSync, writeFileSync } from 'fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

/** Escribe en `sw.js` la lista de todo lo publicado, para que el teléfono lo guarde completo. */
function offlineFiles(): Plugin {
  let outDir = '';
  return {
    name: 'offline-files',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name))
        .filter((file) => !/(sw\.js|index\.html|\.map|\.woff)$/.test(file))
        .sort();
      const hash = createHash('sha256').update(readFileSync(path.join(outDir, 'index.html')));
      files.forEach((file) => hash.update(file.slice(outDir.length)).update(readFileSync(file)));
      const urls = files.map((file) => file.slice(outDir.length).split(path.sep).join('/'));

      const worker = path.join(outDir, 'sw.js');
      const source = readFileSync(worker, 'utf8')
        .replace("const VERSION = 'dev';", `const VERSION = '${hash.digest('hex').slice(0, 12)}';`)
        .replace('const FILES = [];', `const FILES = ${JSON.stringify(urls)};`);
      if (/VERSION = 'dev'|FILES = \[\];/.test(source)) {
        throw new Error('sw.js ya no tiene VERSION o FILES: la app no abriría sin señal');
      }
      writeFileSync(worker, source);
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineFiles()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: { port: 3000, open: true },
  build: { target: 'esnext', outDir: 'build' },
});
