// Build das telas do chat (formulário do 8.26 e calculadora do 8.38; MCP Apps), no padrão do Reuna: HTML, CSS e JS num arquivo só
// (vite-plugin-singlefile), que o servidor embute como string. A tela vem em UI_TELA; saída em ui/dist/<tela>/;
// scripts/build-ui.mts gera src/server/mcp/ui/generated.ts a partir dela.
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const tela = process.env.UI_TELA ?? "formulario";

export default defineConfig({
  root: `ui/${tela}`,
  plugins: [viteSingleFile()],
  build: {
    outDir: `../dist/${tela}`,
    emptyOutDir: true,
    rollupOptions: { input: resolve(import.meta.dirname, "ui", tela, "index.html") },
  },
  logLevel: "warn",
});
