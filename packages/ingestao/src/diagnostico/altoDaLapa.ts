/**
 * Diagnóstico temporário (só leitura): simula a nova configuração do Alto da Lapa (regra 11.2,
 * padrões de nome + passo 5 por quadras) antes de gravar. Compara, prédio a prédio e guia a guia,
 * a atribuição com a configuração atual do banco e com a nova. Não grava nada. Será apagado.
 */
import { readFileSync } from "node:fs";
import { createServiceClient } from "@m2-real/db/server";
import { rawStoreFromEnv } from "../shared/brutos.js";
import { loadNeighborhoods } from "../iptu/rotina.js";
import { openIptuFile, readIptuRows } from "../iptu/leitor.js";
import { assembleBuildings, type Neighborhood } from "../iptu/montagem.js";
import { readItbiWorkbook } from "../itbi/leitor.js";
import { assignNeighborhoods } from "../itbi/bairro.js";

const db = createServiceClient();
const armazem = rawStoreFromEnv(db);
const out: string[] = [];
const p = (s: string) => out.push(s);

const lidos = await loadNeighborhoods(db).catch(async () => {
  // Antes da migration a coluna quadras não existe: lê sem ela.
  const { data, error } = await db.from("m2_bairros").select("id, slug, prefixos_cep, padroes_nome").eq("ativo", true);
  if (error) throw error;
  return data.map((b) => ({ id: b.id, slug: b.slug, prefixosCep: b.prefixos_cep, padroesNome: b.padroes_nome }));
});
const antigos: Neighborhood[] = lidos.map((b) => ({ ...b, quadras: [] }));
const proposta = JSON.parse(readFileSync(new URL("./proposta.json", import.meta.url), "utf8")) as { padroesNome: string[]; quadras: string[] };
const novos: Neighborhood[] = antigos.map((b) => (b.slug === "alto-da-lapa" ? { ...b, padroesNome: proposta.padroesNome, quadras: proposta.quadras } : b));
const slug = new Map(antigos.map((b) => [b.id, b.slug]));
const nome = (id: number | undefined) => (id === undefined ? "fora" : slug.get(id) ?? String(id));

// IPTU: montagem com as duas configurações.
const prefixos = [...new Set(antigos.flatMap((b) => b.prefixosCep))];
const iptuBuf = await armazem.ler("iptu/2026.zip");
if (!iptuBuf) throw new Error("iptu/2026.zip não encontrado");
const { rows } = await readIptuRows(await openIptuFile(iptuBuf, "IPTU_2026.zip"), prefixos);
const montar = (bs: Neighborhood[]) => {
  const { buildings } = assembleBuildings(rows, bs);
  const porChave = new Map(buildings.map((b) => [b.chavePredio, b]));
  const porSql = new Map<string, number>();
  for (const b of buildings) for (const u of b.units) porSql.set(u.sql, b.bairroId);
  return { porChave, porSql };
};
const A = montar(antigos), N = montar(novos);

// Banco: bairro atual de cada prédio.
const banco = new Map<string, number>();
for (let de = 0; ; de += 1000) {
  const { data, error } = await db.from("m2_predios").select("chave_predio, bairro_id").order("chave_predio").range(de, de + 999);
  if (error) throw error;
  for (const r of data) banco.set(r.chave_predio, r.bairro_id);
  if (data.length < 1000) break;
}
const conta = (m: Map<string, number>) => {
  const c = new Map<string, number>();
  for (const v of m.values()) c.set(nome(v), (c.get(nome(v)) ?? 0) + 1);
  return [...c.entries()].sort().map(([k, v]) => `${k}:${v}`).join(" ");
};
const ids = (m: Map<string, { bairroId: number }>) => new Map([...m].map(([k, b]) => [k, b.bairroId]));
p(`## PREDIOS banco: ${conta(banco)}`);
p(`## PREDIOS montagem atual: ${conta(ids(A.porChave))}`);
p(`## PREDIOS montagem nova: ${conta(ids(N.porChave))}`);
let trocados = 0;
for (const [k, b] of N.porChave) {
  const antes = banco.get(k) ?? A.porChave.get(k)?.bairroId;
  if (antes !== undefined && antes !== b.bairroId) { trocados++; p(`TROCA ${k} ${b.logradouro} ${b.numero} ${nome(antes)} -> ${nome(b.bairroId)}`); }
}
for (const [k, b] of A.porChave) if (!N.porChave.has(k)) p(`SAI ${k} ${b.logradouro} ${b.numero} ${nome(b.bairroId)}`);
const novosPredios = [...N.porChave.values()].filter((b) => !banco.has(b.chavePredio) && !A.porChave.has(b.chavePredio));
p(`## TROCAS: ${trocados}; NOVOS: ${novosPredios.length} (${conta(ids(new Map(novosPredios.map((b) => [b.chavePredio, b]))))})`);
for (const b of novosPredios) p(`NOVO ${b.chavePredio} ${b.logradouro} ${b.numero} ${b.anoConstrucao ?? ""} ${nome(b.bairroId)} origem=${b.origemBairro} unidades=${b.units.length}`);
p(`## montagem atual difere do banco em ${[...A.porChave].filter(([k, b]) => banco.has(k) && banco.get(k) !== b.bairroId).length} prédios (referência)`);

// ITBI: guias por bairro com as duas configurações (SQL → bairro do prédio de cada montagem).
const tot = { antes: new Map<string, number>(), depois: new Map<string, number>() };
let guiasTrocadas = 0;
for (let ano = 2021; ano <= 2026; ano++) {
  const buf = await armazem.ler(`itbi/${ano}.xlsx`);
  if (!buf) continue;
  const { guias } = await readItbiWorkbook(buf);
  const a = assignNeighborhoods(guias, antigos, A.porSql).atribuidas;
  const n = assignNeighborhoods(guias, novos, N.porSql).atribuidas;
  const am = new Map(a.map((x) => [x.guia.hashLinha, x.bairroId]));
  for (const x of a) tot.antes.set(nome(x.bairroId), (tot.antes.get(nome(x.bairroId)) ?? 0) + 1);
  for (const x of n) {
    tot.depois.set(nome(x.bairroId), (tot.depois.get(nome(x.bairroId)) ?? 0) + 1);
    const ant = am.get(x.guia.hashLinha);
    if (ant !== undefined && ant !== x.bairroId) { guiasTrocadas++; if (guiasTrocadas <= 40) p(`GUIA-TROCA ${x.guia.sql} ${x.guia.logradouro} ${x.guia.numero} campo=${x.guia.bairroCampo} ${nome(ant)} -> ${nome(x.bairroId)}`); }
  }
  p(`ITBI ${ano}: antes ${a.length}, depois ${n.length}`);
}
const fmt = (m: Map<string, number>) => [...m.entries()].sort().map(([k, v]) => `${k}:${v}`).join(" ");
p(`## GUIAS antes: ${fmt(tot.antes)}`);
p(`## GUIAS depois: ${fmt(tot.depois)}`);
p(`## GUIAS com bairro trocado: ${guiasTrocadas}`);
console.log(out.join("\n"));
