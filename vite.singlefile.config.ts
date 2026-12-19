import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

function strictLocalCspSinglePlugin(): Plugin {
  return {
    name: 'strict-local-csp-single',
    apply: 'build',
    transformIndexHtml(html) {
      const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; worker-src blob:; connect-src 'none'; object-src 'none'; form-action 'none';" />`;
      return html.replace('<!--PROD_CSP-->', cspMeta);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), strictLocalCspSinglePlugin(), viteSingleFile()],
  build: {
    outDir: 'dist-offline',
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
  },
});
