import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');

function pdfjsAssetsPlugin(): Plugin {
  const dirs = ['cmaps', 'standard_fonts'] as const;

  return {
    name: 'pdfjs-static-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const reqPath = (req.url ?? '').split('?')[0].replace(/^\/+/, '');
        const fullPath = path.resolve(pdfjsRoot, reqPath);
        if (!fullPath.startsWith(pdfjsRoot) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/octet-stream');
        fs.createReadStream(fullPath).pipe(res);
      });
    },
    closeBundle() {
      const distPdfjs = path.resolve(__dirname, 'dist/pdfjs');
      for (const dir of dirs) {
        const src = path.join(pdfjsRoot, dir);
        const dest = path.join(distPdfjs, dir);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssetsPlugin()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
});
