/**
 * Relatório do imóvel em PDF (regra 11.29; épico 8.26): o mesmo conteúdo da página /r/<código>, montado no servidor
 * em A4. Existe porque o navegador embutido dos assistentes (Muse, apps de chat) não imprime: o "Baixar PDF" da
 * página aponta para cá e abre o arquivo pronto. Fonte Geist embutida no PDF (a mesma
 * dos títulos do site; arquivos em ./fontes, licença OFL).
 * Recebe: a linha gravada e o link do relatório. Devolve: o PDF em bytes.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Circle, Document, Font, Image, Line, Link, Page, Rect, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { ALTURA, LARGURA, graficoDoRelatorio, type Grafico } from "./grafico";
import { paginaRelatorio, type LinhaRelatorio } from "./modelo";

/**
 * Pasta das fontes: relativa à raiz do app (apps/web), que é o diretório de trabalho do Next (local e Vercel; o
 * next.config inclui os .ttf nas rotas do PDF) e, nos testes rodados da raiz do monorepo, apps/web/.
 */
const NO_APP = join(process.cwd(), "src", "features", "relatorio", "fontes");
const NA_RAIZ = join(process.cwd(), "apps", "web", "src", "features", "relatorio", "fontes");
const FONTES = existsSync(NO_APP) ? NO_APP : NA_RAIZ;
Font.register({ family: "Geist", fonts: [{ src: join(FONTES, "Geist-Regular.ttf"), fontWeight: 400 }, { src: join(FONTES, "Geist-SemiBold.ttf"), fontWeight: 600 }] });
// Sem hifenização: palavras do português não são quebradas com hífen no meio.
Font.registerHyphenationCallback((palavra) => [palavra]);

const TINTA = "#0a0a0a";
const CINZA = "#5c5c5c";
const LINHA = "#dcdcdc";

const s = StyleSheet.create({
  pagina: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 44, fontFamily: "Geist", fontSize: 10, color: TINTA, lineHeight: 1.45 },
  marca: { fontWeight: 600, fontSize: 11, marginBottom: 18 },
  kicker: { fontSize: 8, color: CINZA, letterSpacing: 1, textTransform: "uppercase", marginBottom: 4 },
  titulo: { fontWeight: 600, fontSize: 22, lineHeight: 1.25, marginBottom: 4 },
  endereco: { fontSize: 12, lineHeight: 1.4, marginBottom: 2 },
  meta: { fontSize: 9, color: CINZA },
  regua: { borderBottomWidth: 1.5, borderBottomColor: TINTA, marginTop: 10, marginBottom: 12 },
  corretor: { backgroundColor: "#f2f1ee", padding: 12, marginBottom: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  whats: { backgroundColor: "#1f8a4c", color: "#ffffff", paddingVertical: 6, paddingHorizontal: 10, fontSize: 9.5, fontWeight: 600, textDecoration: "none" },
  rotulo: { fontSize: 8, color: CINZA, letterSpacing: 1, textTransform: "uppercase", marginBottom: 3 },
  corretorNome: { fontWeight: 600, fontSize: 13, lineHeight: 1.3, marginBottom: 2 },
  bloco: { marginBottom: 14 },
  h2: { fontWeight: 600, fontSize: 13, lineHeight: 1.3, marginBottom: 6 },
  h3: { fontWeight: 600, fontSize: 10, marginBottom: 3 },
  valor: { fontWeight: 600, fontSize: 24, lineHeight: 1.25, marginBottom: 4 },
  valorMenor: { fontWeight: 600, fontSize: 15, lineHeight: 1.3, marginBottom: 2 },
  compara: { borderTopWidth: 0.75, borderTopColor: LINHA, borderTopStyle: "dashed", paddingTop: 8, marginTop: 8 },
  paragrafo: { marginBottom: 4 },
  tabela: { borderTopWidth: 1, borderTopColor: TINTA, marginTop: 6 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINHA, paddingVertical: 3, fontWeight: 400 },
  cab: { fontSize: 8, color: CINZA },
  destaque: { fontWeight: 600 },
  rodape: { borderTopWidth: 0.75, borderTopColor: LINHA, paddingTop: 10, marginTop: 6, flexDirection: "row", gap: 16 },
  fontes: { flex: 1 },
  qr: { width: 132, alignItems: "center" },
  aviso: { fontSize: 8.5, color: CINZA, marginTop: 4 },
  cartao: { backgroundColor: "#f2f1ee", padding: 10 },
  ponto: { width: 5, height: 5, borderRadius: 3, backgroundColor: TINTA, marginTop: 5, marginRight: 7 },
  grupo: { flex: 1, borderWidth: 0.75, borderColor: LINHA, padding: 6 },
  numero: { position: "absolute", bottom: 24, left: 44, right: 44, fontSize: 8, color: CINZA },
});

/** Colunas da tabela de vendas (proporção da largura). */
const COL = { data: 0.15, unidade: 0.2, valor: 0.19, area: 0.14, m2: 0.16, selo: 0.16 } as const;
const celula = (k: keyof typeof COL, direita = false) => ({ flex: COL[k], textAlign: direita ? ("right" as const) : ("left" as const), paddingRight: 4 });

/**
 * Gráfico das vendas do prédio contra a faixa provável (geometria em grafico.ts). Recebe: a geometria. Devolve: o SVG.
 */
function GraficoPdf({ g }: { g: Grafico }) {
  const { x0, x1, y0, y1 } = g.area;
  const rotulo = (y: number, abaixo: boolean | undefined) => (abaixo ? y + 8 : y - 3);
  return (
    <View style={{ marginTop: 10 }} wrap={false}>
      <Svg width="100%" viewBox={`0 0 ${LARGURA} ${ALTURA}`} style={{ width: "100%", height: undefined }}>
        <Rect x={x0} y={g.faixa.yAlto} width={x1 - x0} height={g.faixa.yBaixo - g.faixa.yAlto} fill="#eeece8" />
        {g.eixoY.map((e) => (
          <Line key={e.rotulo} x1={x0} x2={x1} y1={e.y} y2={e.y} stroke={LINHA} strokeWidth={0.5} />
        ))}
        {g.eixoY.map((e) => (
          <Text key={`t${e.rotulo}`} x={x0 - 6} y={e.y + 2.5} textAnchor="end" style={{ fontSize: 7, fontFamily: "Geist" }} fill={CINZA}>{e.rotulo}</Text>
        ))}
        {g.eixoX.map((e) => (
          <Text key={e.rotulo} x={e.x + 2} y={y1 + 13} style={{ fontSize: 7, fontFamily: "Geist" }} fill={CINZA}>{e.rotulo}</Text>
        ))}
        {g.eixoX.map((e) => (
          <Line key={`l${e.rotulo}`} x1={e.x} x2={e.x} y1={y1} y2={y1 + 5} stroke={CINZA} strokeWidth={0.5} />
        ))}
        <Line x1={x0} x2={x1} y1={y1} y2={y1} stroke={CINZA} strokeWidth={0.6} />
        <Text x={x0 + 4} y={g.faixa.yAlto + 8} style={{ fontSize: 7, fontFamily: "Geist" }} fill={CINZA}>{g.faixa.rotulo}</Text>
        <Line x1={x0} x2={x1} y1={g.provavel.y} y2={g.provavel.y} stroke={TINTA} strokeWidth={1} />
        {g.pedido ? <Line x1={x0} x2={x1} y1={g.pedido.y} y2={g.pedido.y} stroke={TINTA} strokeWidth={1} strokeDasharray="4 3" /> : null}
        {g.pontos.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={3.2} fill={p.cheio ? TINTA : "#ffffff"} stroke={p.cheio ? "#ffffff" : TINTA} strokeWidth={p.cheio ? 0.8 : 1} />
        ))}
        <Text x={x1 - 2} y={rotulo(g.provavel.y, false)} textAnchor="end" style={{ fontSize: 7.5, fontFamily: "Geist", fontWeight: 600 }} fill={TINTA}>{g.provavel.rotulo}</Text>
        {g.pedido ? <Text x={x1 - 2} y={rotulo(g.pedido.y, g.pedido.abaixo)} textAnchor="end" style={{ fontSize: 7.5, fontFamily: "Geist", fontWeight: 600 }} fill={TINTA}>{g.pedido.rotulo}</Text> : null}
      </Svg>
      <Text style={s.aviso}>{g.legenda}</Text>
    </View>
  );
}

type Pagina = ReturnType<typeof paginaRelatorio>;

/** Item de lista com marcador. Recebe: o texto e se é pequeno. Devolve: a linha. */
function Item({ texto, pequeno = false }: { texto: string; pequeno?: boolean }) {
  return (
    <View style={{ flexDirection: "row", marginTop: 2 }}>
      <Text style={{ width: 8, fontSize: pequeno ? 8 : 9.5, color: CINZA, lineHeight: pequeno ? 1.3 : 1.45 }}>•</Text>
      <Text style={{ flex: 1, fontSize: pequeno ? 8 : 9.5, lineHeight: pequeno ? 1.3 : 1.45, color: pequeno ? TINTA : CINZA }}>{texto}</Text>
    </View>
  );
}

/**
 * Cartão de quem assina, no topo e no fim, com o link do WhatsApp (regra 11.29). Recebe: a página e se é o do fim.
 * Devolve: nada sem quem assina e, no fim, quando não é corretor com telefone.
 */
function CorretorPdf({ p, fim = false }: { p: Pagina; fim?: boolean }) {
  const c = p.corretor;
  if (!c || (fim && !c.contatoNoFim)) return null;
  return (
    <View style={[s.corretor, fim ? { marginTop: 4 } : {}]} wrap={false}>
      <View>
        <Text style={s.rotulo}>{fim ? "Quer visitar ou fazer uma proposta?" : c.rotulo}</Text>
        <Text style={s.corretorNome}>{c.nome}</Text>
        {c.meta ? <Text style={s.meta}>{c.meta}</Text> : null}
      </View>
      {c.whatsapp ? <Link src={c.whatsapp} style={s.whats}>Falar no WhatsApp</Link> : null}
    </View>
  );
}

const COR_SELO = { abaixo: { backgroundColor: "#e3f3e8", color: "#135c32" }, perto: { backgroundColor: "#efede8", color: "#4a4a4a" }, acima: { backgroundColor: "#fbe6e1", color: "#8a2a14" } } as const;

/** Ocorrências: selo geral e barras do prédio contra o prédio típico do bairro. Recebe: o quadro. */
function QuadroPdf({ q }: { q: NonNullable<Pagina["emVolta"][number]["quadro"]> }) {
  return (
    <View style={{ marginBottom: 6 }} wrap={false}>
      <Text style={[{ alignSelf: "flex-start", paddingVertical: 3, paddingHorizontal: 7, fontWeight: 600, fontSize: 9, marginBottom: 6 }, COR_SELO[q.geral]]}>{q.selo}</Text>
      {q.linhas.map((l) => (
        <View key={l.rotulo} style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
          <Text style={{ width: 92, fontSize: 9 }}>{l.rotulo}</Text>
          <View style={{ flex: 1 }}>
            <View style={{ width: `${l.pctPredio}%`, backgroundColor: TINTA, height: 9, marginBottom: 2, alignItems: "flex-end" }}><Text style={{ color: "#ffffff", fontSize: 7, fontWeight: 600, paddingRight: 3, lineHeight: 1.25 }}>{l.predio}</Text></View>
            <View style={{ width: `${l.pctMediana}%`, backgroundColor: "#cfcfcf", height: 9, alignItems: "flex-end" }}><Text style={{ fontSize: 7, fontWeight: 600, paddingRight: 3, lineHeight: 1.25 }}>{l.mediana}</Text></View>
          </View>
          <Text style={[{ width: 52, marginLeft: 6, textAlign: "center", fontSize: 8, fontWeight: 600, paddingVertical: 2 }, COR_SELO[l.comparacao]]}>{l.selo}</Text>
        </View>
      ))}
      <Text style={s.aviso}>{q.legenda}</Text>
    </View>
  );
}

/** Agrupa de 3 em 3 (uma linha de quadros no PDF). */
const linhasDeTres = <T,>(xs: readonly T[]): T[][] => Array.from({ length: Math.ceil(xs.length / 3) }, (_, i) => xs.slice(i * 3, i * 3 + 3));

/** Uma venda da tabela. Recebe: a linha já formatada. Devolve: a linha do PDF (não quebra entre páginas). */
function LinhaVenda({ v }: { v: ReturnType<typeof paginaRelatorio>["vendas"]["linhas"][number] }) {
  return (
    <View style={[s.linha, v.destaque ? s.destaque : {}]} wrap={false}>
      <Text style={celula("data")}>{v.data}</Text>
      <Text style={celula("unidade")}>{v.unidade}</Text>
      <Text style={celula("valor", true)}>{v.valor}</Text>
      <Text style={celula("area", true)}>{v.area}</Text>
      <Text style={celula("m2", true)}>{v.m2}</Text>
      <Text style={celula("selo")}>{v.selo}</Text>
    </View>
  );
}

/** Monta o PDF do relatório. Recebe: a linha gravada e o link. Devolve: os bytes do PDF. */
export async function pdfDoRelatorio(linha: LinhaRelatorio, url: string): Promise<Buffer> {
  const p = paginaRelatorio(linha);
  const qr = await QRCode.toDataURL(url, { margin: 0, errorCorrectionLevel: "M", width: 240 });
  const enderecoCurto = url.replace(/^https?:\/\//, "");
  const grafico = graficoDoRelatorio(linha);

  return renderToBuffer(
    <Document title={`Relatório · ${p.titulo}`} author={p.corretor?.nome ?? "Fechou por Quanto"} creator="Fechou por Quanto" language="pt-BR">
      <Page size="A4" style={s.pagina}>
        <Text style={s.marca}>Fechou por Quanto</Text>
        <Text style={s.kicker}>Apresentação do imóvel · {p.publico}</Text>
        <Text style={s.titulo}>{p.titulo}</Text>
        <Text style={s.endereco}>{p.endereco}</Text>
        <Text style={s.meta}>{[...p.apto, ...p.fichas].join(" · ")}</Text>
        <Text style={s.meta}>{p.preparadoPara ? `Preparado para ${p.preparadoPara} · ` : ""}{p.data}</Text>
        <View style={s.regua} />

        <CorretorPdf p={p} />

        {/* Resumo: os números grandes primeiro (material de apresentação, não auditoria). */}
        <View style={s.bloco} wrap={false}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={[s.cartao, { flex: 2 }]}>
              <Text style={s.rotulo}>Preço provável</Text>
              <Text style={s.valor}>{p.preco.provavel}</Text>
              <Text style={s.meta}>Faixa {p.preco.faixa}</Text>
            </View>
            <View style={[s.cartao, { flex: 1 }]}>
              <Text style={s.rotulo}>Metro quadrado</Text>
              <Text style={s.valorMenor}>{p.preco.m2.replace("/m²", "")}</Text>
              <Text style={s.meta}>Área {p.seloArea.toLowerCase()}</Text>
            </View>
          </View>
          {p.pedido || p.anuncio ? (
            <View style={[s.cartao, { marginTop: 8 }]}>
              <Text style={s.rotulo}>{p.pedido ? "Preço pedido" : "Anunciar por"}</Text>
              <Text style={s.valorMenor}>{(p.pedido ?? p.anuncio)!.valor}</Text>
              <Text style={s.meta}>{(p.pedido ?? p.anuncio)!.texto}</Text>
            </View>
          ) : null}
          {p.destaques.length ? (
            <View style={{ marginTop: 10 }}>
              {p.destaques.map((d) => (
                <View key={d} style={{ flexDirection: "row", marginBottom: 3 }}>
                  <View style={s.ponto} />
                  <Text style={{ fontSize: 10.5 }}>{d}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text style={[s.aviso, { marginTop: 6 }]}>{p.preco.base} {p.preco.confianca}.</Text>
        </View>

        {p.vendas.linhas.length ? (
          <View style={s.bloco}>
            <Text style={s.h2}>{p.vendas.titulo}</Text>
            {grafico ? <GraficoPdf g={grafico} /> : null}
            {/* Nota, cabeçalho e as duas primeiras vendas juntos: o cabeçalho nunca fica sozinho no pé da página. */}
            <View wrap={false}>
              <Text style={[s.meta, { marginTop: grafico ? 8 : 0 }]}>{p.vendas.nota}</Text>
              <View style={[s.tabela, s.linha]}>
                <Text style={[s.cab, celula("data")]}>Data</Text>
                <Text style={[s.cab, celula("unidade")]}>Unidade</Text>
                <Text style={[s.cab, celula("valor", true)]}>Valor</Text>
                <Text style={[s.cab, celula("area", true)]}>Área privativa</Text>
                <Text style={[s.cab, celula("m2", true)]}>m²</Text>
                <Text style={[s.cab, celula("selo")]}>Selo</Text>
              </View>
              {p.vendas.linhas.slice(0, 2).map((v, i) => <LinhaVenda key={i} v={v} />)}
            </View>
            {p.vendas.linhas.slice(2).map((v, i) => <LinhaVenda key={i} v={v} />)}
          </View>
        ) : null}

        {p.historia.length || p.liquidez.length ? (
          <View style={s.bloco}>
            <Text style={s.h2}>O prédio</Text>
            {p.historia.map((t) => <Text key={t} style={s.paragrafo}>{t}</Text>)}
            {p.liquidez.map((t) => <Item key={t} texto={t} />)}
          </View>
        ) : null}

        {p.emVolta.length ? (
          <View style={s.bloco}>
            <Text style={s.h2}>Em volta</Text>
            {p.emVolta.map((e) => (
              <View key={e.titulo} style={{ marginBottom: 10 }}>
                {/* Título e o primeiro conteúdo juntos: o título nunca fica sozinho no pé da página. */}
                {e.grupos ? (
                  linhasDeTres(e.grupos).map((linha, k) => (
                    <View key={k} wrap={false} style={{ marginBottom: 6 }}>
                      {k === 0 ? <Text style={s.h3}>{e.titulo}</Text> : null}
                      <View style={{ flexDirection: "row", gap: 6 }}>
                        {linha.map((g) => (
                          <View key={g.titulo} style={s.grupo}>
                            <Text style={{ fontWeight: 600, fontSize: 10 }}>{g.titulo}</Text>
                            <Text style={[s.meta, { fontSize: 8.5 }]}>{g.resumo}</Text>
                            {g.itens.map((x) => <Item key={x} texto={x} pequeno />)}
                          </View>
                        ))}
                        {Array.from({ length: 3 - linha.length }, (_, i) => <View key={`vazio${i}`} style={{ flex: 1 }} />)}
                      </View>
                    </View>
                  ))
                ) : (
                  <View wrap={false}>
                    <Text style={s.h3}>{e.titulo}</Text>
                    {e.quadro ? <QuadroPdf q={e.quadro} /> : null}
                    <Text>{e.texto}</Text>
                  </View>
                )}
                {e.nota && e.grupos ? <Text style={s.aviso}>{e.nota}</Text> : null}
                {e.fonte ? <Text style={s.aviso}>Fonte: {e.fonte}.</Text> : null}
              </View>
            ))}
          </View>
        ) : null}

        <CorretorPdf p={p} fim />

        <View style={s.rodape} wrap={false}>
          <View style={s.fontes}>
            <Text style={s.h3}>Fontes e método</Text>
            <Text style={s.meta}>{p.preco.base} {p.preco.confianca}. {p.preco.motivo}</Text>
            <Text style={s.meta}>Vendas do ITBI da Prefeitura de São Paulo; área do IPTU (GeoSampa) com a área privativa calibrada por anúncios e editais; correção pelo IPCA (IBGE). Estimativa de mercado: não substitui laudo técnico (NBR 14653). O selo diz quanto a área privativa é confiável: Confirmada, Calibrada, Indicativa, Estimada ou Sem dado.</Text>
            <Text style={s.meta}>Os números são os do dia em que o relatório foi gerado. Pode haver vendas mais novas: a Prefeitura publica o ITBI todo mês, com algumas semanas de atraso.</Text>
            <Text style={s.aviso}>{p.aviso}</Text>
          </View>
          <View style={s.qr}>
            <Image src={qr} style={{ width: 72, height: 72, marginBottom: 4 }} />
            <Text style={{ fontSize: 6, color: CINZA, textAlign: "center" }}>{enderecoCurto}</Text>
          </View>
        </View>

        <Text style={s.numero} fixed>Gerado com o Fechou por Quanto (fechouporquanto.com.br).</Text>
      </Page>
    </Document>,
  );
}

/** Nome do arquivo: "relatorio-alameda-jauaperi-185.pdf". */
export function nomeDoPdf(linha: LinhaRelatorio): string {
  const base = linha.dados.imovel.endereco.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `relatorio-${base || "imovel"}.pdf`;
}
