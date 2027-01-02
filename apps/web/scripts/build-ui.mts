// Monta as telas do chat (formulário do 8.26 e calculadora do 8.38): cada ui/<tela>/index.html vira um HTML único e é
// embutido em src/server/mcp/ui/generated.ts (fora do git). Falha acima de FORMULARIO_HTML_MAX_BYTES (regras.ts).
// Roda antes de dev, build, typecheck e dos testes (package.json).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "vite";
import { FORMULARIO_HTML_MAX_BYTES } from "@m2-real/ingestao/regras";

/** Tela (pasta em ui/) → constante em generated.ts. */
const TELAS = { formulario: "FORMULARIO_HTML", calculadora: "CALCULADORA_HTML" } as const;

const linhas = ["// GERADO por scripts/build-ui.mts a partir de ui/. Não edite."];
for (const [tela, constante] of Object.entries(TELAS)) {
  process.env.UI_TELA = tela; // lido por vite.config.mts
  await build({ configFile: "vite.config.mts", logLevel: "warn" });
  const html = readFileSync(`ui/dist/${tela}/index.html`, "utf8");
  const bytes = Buffer.byteLength(html);
  if (bytes > FORMULARIO_HTML_MAX_BYTES) {
    console.error(`ui/${tela}: ${bytes} bytes, acima do limite de ${FORMULARIO_HTML_MAX_BYTES}.`);
    process.exit(1);
  }
  console.log(`ui/${tela}: ${(bytes / 1024).toFixed(1)} KB`);
  linhas.push(`export const ${constante}: string = ${JSON.stringify(html)};`);
}
mkdirSync("src/server/mcp/ui", { recursive: true });
writeFileSync("src/server/mcp/ui/generated.ts", `${linhas.join("\n")}\n`);
