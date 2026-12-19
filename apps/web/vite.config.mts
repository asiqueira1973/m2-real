// Build do formulário do chat (épico 8.26; MCP Apps), no padrão do Reuna: HTML, CSS e JS num arquivo só
// (vite-plugin-singlefile), que o servidor embute como string. Saída em ui/dist/formulario/;
// scripts/build-ui.mts gera src/server/mcp/ui/generated.ts a partir dela.
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  root: "ui/formulario",
  plugins: [viteSingleFile()],
  build: {
    outDir: "../dist/formulario",
    emptyOutDir: true,
    rollupOptions: { input: resolve(import.meta.dirname, "ui", "formulario", "index.html") },
  },
  logLevel: "warn",
});
