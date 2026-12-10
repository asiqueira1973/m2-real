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

// ITBI.
interface Agg { guias: number; compra: number; predios: Set<string>; semIptu: number; setores: Map<string, number>; quadras: Map<string, number>; bd: Map<string, number>; enderecos: Map<string, number>; anos: Map<string, number> }
const porNome = new Map<string, Agg>();
for (let ano = 2021; ano <= 2026; ano++) {
  const buf = await armazem.ler(`itbi/${ano}.xlsx`);
  if (!buf) { p(`ITBI ${ano}: sem bruto`); continue; }
  const { guias } = await readItbiWorkbook(buf);
  for (const g of guias) {
    if (!g.cep || !PREFIXOS.some((x) => g.cep!.startsWith(x))) continue;
    const nome = normalizeText(g.bairroCampo) || "(vazio)";
    const a = porNome.get(nome) ?? { guias: 0, compra: 0, predios: new Set(), semIptu: 0, setores: new Map(), quadras: new Map(), bd: new Map(), enderecos: new Map(), anos: new Map() };
    a.guias++;
    if (g.ehCompraVenda) a.compra++;
    a.anos.set(String(ano), (a.anos.get(String(ano)) ?? 0) + 1);
    const chave = chaveDoSql.get(g.sql);
    if (chave) a.predios.add(chave); else a.semIptu++;
    const setor = g.sql.slice(0, 3), quadra = `${setor}-${g.sql.slice(3, 6)}`;
    a.setores.set(setor, (a.setores.get(setor) ?? 0) + 1);
    a.quadras.set(quadra, (a.quadras.get(quadra) ?? 0) + 1);
    const bd = (chave && predioBairro.get(chave)) || "fora";
    a.bd.set(bd, (a.bd.get(bd) ?? 0) + 1);
    const end = `${g.logradouro} ${g.numero ?? ""}`;
    a.enderecos.set(end, (a.enderecos.get(end) ?? 0) + 1);
    porNome.set(nome, a);
  }
}

const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k}:${v}`).join(",");
p("## ITBI nome|guias|compra|predios_iptu|guias_sem_iptu|anos|setores|bairro_no_banco|enderecos");
for (const [nome, a] of [...porNome.entries()].sort((x, y) => y[1].guias - x[1].guias)) {
  if (a.guias < 15) continue;
  p(`${nome}|${a.guias}|${a.compra}|${a.predios.size}|${a.semIptu}|${top(a.anos, 6)}|${top(a.setores, 5)}|${top(a.bd, 5)}|${top(a.enderecos, 3)}`);
}
p("## IPTU nome|linhas|aptos|predios_apto|setores");
for (const [nome, e] of [...iptuPorNome.entries()].sort((x, y) => y[1].linhas - x[1].linhas)) {
  if (e.linhas < 30) continue;
  p(`${nome}|${e.linhas}|${e.aptos}|${e.predios.size}|${top(e.setores, 5)}`);
}
// Quadras dos nomes candidatos: para decidir nomes ambíguos por setor/quadra.
const CANDIDATOS = /IPOJUCA|ALIANCA|CITY|HAMBURG|LAPA|JAGUARE|ANASTACIO|LEOPOLDINA|ROMANA|BRASILANDIA|SAO DOMINGOS|PIQUERI|PERDIZES|POMPEIA|NOSSA SENHORA|IGNEZ|INES|PARQUE|JARDIM|JD|VL|VILA/;
p("## QUADRAS nome|quadra:guias(bairros_no_banco_da_quadra)");
for (const [nome, a] of porNome) {
  if (a.guias < 15 || !CANDIDATOS.test(nome)) continue;
  const qs = [...a.quadras.entries()].sort((x, y) => y[1] - x[1]).slice(0, 40)
    .map(([q, n]) => `${q}:${n}${quadraBairros.has(q) ? `(${top(quadraBairros.get(q)!, 2)})` : ""}`).join(",");
  p(`${nome}|${qs}`);
}
// Edifício 360º (Rua Camburiú, 1150).
p("## CAMBURIU");
for (const r of iptu.rows.filter((r) => /CAMBUR/.test(normalizeText(r.logradouro))).slice(0, 400)) {
  if (r.numero !== 1150 && r.numero !== 465) continue;
  p(`IPTU ${r.sql.slice(0, 6)} cond=${r.numeroCondominio} ${r.logradouro} ${r.numero} cep=${r.cep} bairro=${r.bairro ?? ""} uso=${r.uso} ano=${r.anoConstrucao}`);
  break;
}
const vistos = new Set<string>();
for (const r of iptu.rows) {
  if (!/CAMBUR/.test(normalizeText(r.logradouro))) continue;
  const k = `${r.numero}|${r.sql.slice(0, 6)}|${r.numeroCondominio}`;
  if (vistos.has(k)) continue;
  vistos.add(k);
  p(`IPTU-CAMBURIU ${r.logradouro} ${r.numero} quadra=${r.sql.slice(0, 6)} cond=${r.numeroCondominio} cep=${r.cep} bairro=${r.bairro ?? ""} ano=${r.anoConstrucao} uso=${r.uso}`);
}
for (const [nome, a] of porNome) {
  for (const [end, n] of a.enderecos) if (/CAMBUR/.test(normalizeText(end))) p(`ITBI-CAMBURIU ${end} n=${n} bairro_campo=${nome}`);
}
console.log(out.join("\n"));
