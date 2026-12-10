/**
 * Diagnóstico temporário (só leitura) para a revisão dos limites do Alto da Lapa (regra 11.2).
 * Lê os brutos do ITBI (2021+) e do IPTU no armazém de brutos e o banco, e imprime, por nome de
 * bairro dos CEPs 050xx/054xx: guias, prédios, setores, bairro atual no banco e exemplos de endereço.
 * Recebe: variáveis do armazém (R2) e do Supabase. Devolve: texto em stdout. Não grava nada.
 * Será apagado depois da revisão.
 */
import { createServiceClient } from "@m2-real/db/server";
import { rawStoreFromEnv } from "../shared/brutos.js";
import { normalizeText } from "../shared/endereco.js";
import { openIptuFile, readIptuRows } from "../iptu/leitor.js";
import { unitType } from "../iptu/montagem.js";
import { readItbiWorkbook } from "../itbi/leitor.js";

const PREFIXOS = ["050", "054"];
const db = createServiceClient();
const armazem = rawStoreFromEnv(db);
const out: string[] = [];
const p = (s: string) => out.push(s);

// IPTU: SQL → chave do prédio e nome do bairro; nomes do IPTU por prédio de apartamentos.
const iptuBuf = await armazem.ler("iptu/2026.zip");
if (!iptuBuf) throw new Error("iptu/2026.zip não encontrado");
const iptu = await readIptuRows(await openIptuFile(iptuBuf, "IPTU_2026.zip"), PREFIXOS);
const chaveDoSql = new Map<string, string>();
const iptuPorNome = new Map<string, { linhas: number; aptos: number; predios: Set<string>; setores: Map<string, number> }>();
const chaveEndereco = new Map<string, string>();
for (const r of iptu.rows) {
  const chave = r.numeroCondominio ? `${r.sql.slice(0, 3)}-${r.sql.slice(3, 6)}-${r.numeroCondominio}` : `${r.sql.slice(0, 3)}-${r.sql.slice(3, 6)}-L${r.sql.slice(6, 10)}`;
  chaveDoSql.set(r.sql, chave);
  if (!chaveEndereco.has(chave)) chaveEndereco.set(chave, `${r.logradouro} ${r.numero ?? ""} (${r.cep})`);
  const nome = normalizeText(r.bairro) || "(vazio)";
  const e = iptuPorNome.get(nome) ?? { linhas: 0, aptos: 0, predios: new Set(), setores: new Map() };
  e.linhas++;
  if (unitType(r.uso) === "apartamento") {
    e.aptos++;
    if (r.numeroCondominio) e.predios.add(chave);
  }
  e.setores.set(r.sql.slice(0, 3), (e.setores.get(r.sql.slice(0, 3)) ?? 0) + 1);
  iptuPorNome.set(nome, e);
}

// Banco: bairro atual por prédio (chave) e por quadra.
const bairroNome = new Map<number, string>();
for (const b of (await db.from("m2_bairros").select("id, slug")).data ?? []) bairroNome.set(b.id, b.slug);
const predioBairro = new Map<string, string>();
const quadraBairros = new Map<string, Map<string, number>>();
for (let de = 0; ; de += 1000) {
  const { data, error } = await db.from("m2_predios").select("chave_predio, setor, quadra, bairro_id").order("chave_predio").range(de, de + 999);
  if (error) throw error;
  for (const r of data) {
    const slug = bairroNome.get(r.bairro_id) ?? String(r.bairro_id);
    predioBairro.set(r.chave_predio, slug);
    const q = `${r.setor}-${r.quadra}`;
    const m = quadraBairros.get(q) ?? new Map();
    m.set(slug, (m.get(slug) ?? 0) + 1);
    quadraBairros.set(q, m);
  }
  if (data.length < 1000) break;
}

const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k}:${v}`).join(",");
// Segunda rodada: por quadra dos setores ao redor do Alto da Lapa.
const SETORES = new Set(["023", "024", "080", "097", "098"]);
interface Pred { chave: string; end: string; ano: number | null; aptos: number; guias: number; compra: number }
const quadra = new Map<string, { nomes: Map<string, number>; predios: Map<string, Pred>; guias: number; guiasSemPredio: number; ceps: Map<string, number> }>();
const q = (k: string) => { let e = quadra.get(k); if (!e) { e = { nomes: new Map(), predios: new Map(), guias: 0, guiasSemPredio: 0, ceps: new Map() }; quadra.set(k, e); } return e; };
for (const r of iptu.rows) {
  if (!SETORES.has(r.sql.slice(0, 3))) continue;
  const e = q(`${r.sql.slice(0, 3)}-${r.sql.slice(3, 6)}`);
  const nome = normalizeText(r.bairro);
  if (nome) e.nomes.set(nome, (e.nomes.get(nome) ?? 0) + 1);
  e.ceps.set(r.cep.slice(0, 5), (e.ceps.get(r.cep.slice(0, 5)) ?? 0) + 1);
  if (!r.numeroCondominio || unitType(r.uso) !== "apartamento") continue;
  const chave = chaveDoSql.get(r.sql)!;
  const pr = e.predios.get(chave) ?? { chave, end: `${r.logradouro.trim()} ${r.numero ?? ""}`, ano: r.anoConstrucao, aptos: 0, guias: 0, compra: 0 };
  pr.aptos++;
  e.predios.set(chave, pr);
}
for (let ano = 2021; ano <= 2026; ano++) {
  const buf = await armazem.ler(`itbi/${ano}.xlsx`);
  if (!buf) continue;
  for (const g of (await readItbiWorkbook(buf)).guias) {
    if (!SETORES.has(g.sql.slice(0, 3))) continue;
    const e = q(`${g.sql.slice(0, 3)}-${g.sql.slice(3, 6)}`);
    e.guias++;
    const pr = e.predios.get(chaveDoSql.get(g.sql) ?? "");
    if (pr) { pr.guias++; if (g.ehCompraVenda) pr.compra++; } else e.guiasSemPredio++;
  }
}
p("## Q quadra|nomes_iptu|ceps|predios_apto|no_banco|guias|guias_fora_de_predio_apto");
const fora: string[] = [];
for (const [k, e] of [...quadra.entries()].sort()) {
  const banco = new Map<string, number>();
  for (const pr of e.predios.values()) { const b = predioBairro.get(pr.chave) ?? "fora"; banco.set(b, (banco.get(b) ?? 0) + 1); if (b === "fora" && pr.guias > 0) fora.push(`${k}|${pr.chave}|${pr.end}|${pr.ano}|${pr.aptos}|${pr.guias}|${pr.compra}`); }
  if (!e.predios.size && e.guias < 5) continue;
  p(`${k}|${top(e.nomes, 3)}|${top(e.ceps, 2)}|${e.predios.size}|${top(banco, 3)}|${e.guias}|${e.guiasSemPredio}`);
}
p("## F quadra|chave|endereco|ano|aptos|guias|compra (prédios de apartamentos fora da base, com guia desde 2021)");
for (const l of fora) p(l);
console.log(out.join("\n"));
