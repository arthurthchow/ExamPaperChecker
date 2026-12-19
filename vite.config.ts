import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function strictLocalCspPlugin(): Plugin {
  return {
    name: 'strict-local-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'none'; object-src 'none'; form-action 'none';" />`;
      return html.replace('<!--PROD_CSP-->', cspMeta);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), strictLocalCspPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
