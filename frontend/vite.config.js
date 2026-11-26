import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

function copyOfficialBrandingPlugin() {
  return {
    name: 'copy-official-branding',
    closeBundle() {
      const srcDir = path.resolve(__dirname, '..', 'assets', 'branding');
      const outDir = path.resolve(__dirname, '..', 'public', 'branding');
      if (!fs.existsSync(srcDir)) return;
      const files = fs.readdirSync(srcDir).filter((f) => /\.(svg|png|ico|webp)$/i.test(f));
      if (files.length === 0) return;
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of files) {
        fs.copyFileSync(path.join(srcDir, file), path.join(outDir, file));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), copyOfficialBrandingPlugin()],
  build: {
    outDir: '../public',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
});
