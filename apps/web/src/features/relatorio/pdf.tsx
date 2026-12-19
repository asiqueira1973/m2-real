/**
 * Relatório do imóvel em PDF (regra 11.29; épico 8.26): o mesmo conteúdo da página /r/<código>, montado no servidor
 * em A4. Existe porque o navegador embutido dos assistentes (Muse, apps de chat) não imprime: o "Baixar PDF" da
 * página aponta para cá e abre o arquivo pronto. Fonte Geist embutida no PDF (a mesma
 * dos títulos do site; arquivos em ./fontes, licença OFL).
 * Recebe: a linha gravada e o link do relatório. Devolve: o PDF em bytes.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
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
  corretor: { backgroundColor: "#f2f2f2", padding: 12, marginBottom: 14 },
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
  numero: { position: "absolute", bottom: 24, left: 44, right: 44, fontSize: 8, color: CINZA },
});

/** Colunas da tabela de vendas (proporção da largura). */
const COL = { data: 0.15, unidade: 0.2, valor: 0.19, area: 0.14, m2: 0.16, selo: 0.16 } as const;
const celula = (k: keyof typeof COL, direita = false) => ({ flex: COL[k], textAlign: direita ? ("right" as const) : ("left" as const), paddingRight: 4 });

/** Monta o PDF do relatório. Recebe: a linha gravada e o link. Devolve: os bytes do PDF. */
export async function pdfDoRelatorio(linha: LinhaRelatorio, url: string): Promise<Buffer> {
  const p = paginaRelatorio(linha);
  const qr = await QRCode.toDataURL(url, { margin: 0, errorCorrectionLevel: "M", width: 240 });
  const enderecoCurto = url.replace(/^https?:\/\//, "");
  // Negrito só separa a mesma planta quando a tabela mistura plantas; com todas iguais, fica tudo em peso normal.
  const misturado = p.vendas.linhas.some((v) => v.mesmaPlanta) && p.vendas.linhas.some((v) => !v.mesmaPlanta);

  return renderToBuffer(
    <Document title={`Relatório · ${p.titulo}`} author={p.corretor.nome} creator="Fechou por Quanto" language="pt-BR">
      <Page size="A4" style={s.pagina}>
        <Text style={s.marca}>Fechou por Quanto</Text>
        <Text style={s.kicker}>Relatório do imóvel · {p.publico}</Text>
        <Text style={s.titulo}>{p.titulo}</Text>
        <Text style={s.endereco}>{p.endereco}</Text>
        <Text style={s.meta}>{p.preparadoPara ? `Preparado para ${p.preparadoPara} · ` : ""}{p.data}</Text>
        <View style={s.regua} />

        <View style={s.corretor} wrap={false}>
          <Text style={s.rotulo}>Corretor</Text>
          <Text style={s.corretorNome}>{p.corretor.nome}</Text>
          <Text style={s.meta}>{p.corretor.creci} · <Link src={p.corretor.whatsapp}>{p.corretor.telefone}</Link></Text>
          <Text style={[s.meta, { marginTop: 4 }]}>CRECI informado pelo corretor.</Text>
        </View>

        <View style={s.bloco} wrap={false}>
          <Text style={s.h2}>O apartamento</Text>
          <Text>{p.apto.join(" · ")} · Área {p.seloArea}</Text>
          {p.fichas.length ? <Text style={s.meta}>{p.fichas.join(" · ")}</Text> : null}
        </View>

        <View style={s.bloco} wrap={false}>
          <Text style={s.h2}>Quanto vale</Text>
          <Text style={s.valor}>{p.preco.provavel}</Text>
          <Text>Faixa provável {p.preco.faixa} · {p.preco.m2}</Text>
          <Text style={s.meta}>{p.preco.base}</Text>
          <Text style={s.meta}>{p.preco.confianca}. {p.preco.motivo}</Text>
          {p.pedido ? (
            <View style={s.compara}>
              <Text style={s.rotulo}>Preço pedido</Text>
              <Text style={s.valorMenor}>{p.pedido.valor}</Text>
              <Text style={s.meta}>{p.pedido.texto}</Text>
            </View>
          ) : null}
          {p.anuncio ? (
            <View style={s.compara}>
              <Text style={s.rotulo}>Preço de anúncio sugerido</Text>
              <Text style={s.valorMenor}>{p.anuncio.valor}</Text>
              <Text style={s.meta}>{p.anuncio.texto}</Text>
            </View>
          ) : null}
        </View>

        {p.vendas.linhas.length ? (
          <View style={s.bloco}>
            <Text style={s.h2}>{p.vendas.titulo}</Text>
            <Text style={s.meta}>{p.vendas.nota}</Text>
            <View style={s.tabela}>
              <View style={s.linha}>
                <Text style={[s.cab, celula("data")]}>Data</Text>
                <Text style={[s.cab, celula("unidade")]}>Unidade</Text>
                <Text style={[s.cab, celula("valor", true)]}>Valor</Text>
                <Text style={[s.cab, celula("area", true)]}>Área privativa</Text>
                <Text style={[s.cab, celula("m2", true)]}>m²</Text>
                <Text style={[s.cab, celula("selo")]}>Selo da área</Text>
              </View>
              {p.vendas.linhas.map((v, i) => (
                <View key={i} style={[s.linha, v.mesmaPlanta && misturado ? s.destaque : {}]} wrap={false}>
                  <Text style={celula("data")}>{v.data}</Text>
                  <Text style={celula("unidade")}>{v.unidade}</Text>
                  <Text style={celula("valor", true)}>{v.valor}</Text>
                  <Text style={celula("area", true)}>{v.area}</Text>
                  <Text style={celula("m2", true)}>{v.m2}</Text>
                  <Text style={celula("selo")}>{v.selo}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {p.historia || p.liquidez.length ? (
          <View style={s.bloco}>
            <Text style={s.h2}>O prédio</Text>
            {p.historia ? <Text style={s.paragrafo}>{p.historia}</Text> : null}
            {p.liquidez.map((t) => <Text key={t} style={s.meta}>{t}</Text>)}
          </View>
        ) : null}

        {p.emVolta.length ? (
          <View style={s.bloco}>
            <Text style={s.h2}>Em volta</Text>
            {p.emVolta.map((e) => (
              <View key={e.titulo} style={{ marginBottom: 8 }} wrap={false}>
                <Text style={s.h3}>{e.titulo}</Text>
                <Text>{e.texto}</Text>
                {e.fonte ? <Text style={s.aviso}>Fonte: {e.fonte}.</Text> : null}
              </View>
            ))}
          </View>
        ) : null}

        <View style={s.rodape} wrap={false}>
          <View style={s.fontes}>
            <Text style={s.h3}>Fontes e método</Text>
            <Text style={s.meta}>Vendas do ITBI da Prefeitura de São Paulo; área do IPTU (GeoSampa) com a área privativa calibrada por anúncios e editais; correção pelo IPCA (IBGE). O selo diz quanto a área privativa é confiável: Confirmada, Calibrada, Indicativa, Estimada ou Sem dado.</Text>
            <Text style={s.meta}>Os números são os do dia em que o relatório foi gerado. Pode haver vendas mais novas: a Prefeitura publica o ITBI todo mês, com algumas semanas de atraso.</Text>
            <Text style={s.aviso}>{p.aviso}</Text>
          </View>
          <View style={s.qr}>
            <Image src={qr} style={{ width: 72, height: 72, marginBottom: 4 }} />
            <Text style={{ fontSize: 6, color: CINZA, textAlign: "center" }}>{enderecoCurto}</Text>
          </View>
        </View>

        <Text style={s.numero} fixed>Gerado com o Fechou por Quanto (fechouporquanto.com.br) · Premium para corretores em breve.</Text>
      </Page>
    </Document>,
  );
}

/** Nome do arquivo: "relatorio-alameda-jauaperi-185.pdf". */
export function nomeDoPdf(linha: LinhaRelatorio): string {
  const base = linha.dados.imovel.endereco.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `relatorio-${base || "imovel"}.pdf`;
}
