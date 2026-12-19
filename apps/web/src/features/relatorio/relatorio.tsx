/**
 * Relatório do imóvel (regra 11.29; épico 8.26): o corpo da página, usado em /r/<código> e no exemplo do site
 * (/relatorio-exemplo). Servidor: desenha o QR do link em SVG. Recebe: a linha gravada, o link e se é o exemplo.
 * Devolve: a página, pronta para imprimir em A4.
 */
import { Geist } from "next/font/google";
import QRCode from "qrcode";
import { siteOrigin } from "@/server/oauth/server";
import { Imprimir } from "./imprimir";
import { ALTURA, LARGURA, graficoDoRelatorio, type Grafico } from "./grafico";
import { paginaRelatorio, type LinhaRelatorio } from "./modelo";
import s from "./relatorio.module.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-display" });

/** Gráfico das vendas do prédio contra a faixa provável (geometria em grafico.ts). Recebe: a geometria. Devolve: o SVG. */
function GraficoVendas({ g }: { g: Grafico }) {
  const { x0, x1, y1 } = g.area;
  return (
    <figure className={s.grafico}>
      <svg viewBox={`0 0 ${LARGURA} ${ALTURA}`} role="img" aria-label={`Vendas do prédio por m² ao longo do tempo. ${g.provavel.rotulo}${g.pedido ? `; ${g.pedido.rotulo}` : ""}.`}>
        <rect x={x0} y={g.faixa.yAlto} width={x1 - x0} height={g.faixa.yBaixo - g.faixa.yAlto} className={s.gFaixa} />
        {g.eixoY.map((e) => <line key={e.rotulo} x1={x0} x2={x1} y1={e.y} y2={e.y} className={s.gGrade} />)}
        {g.eixoY.map((e) => <text key={`t${e.rotulo}`} x={x0 - 6} y={e.y + 3} textAnchor="end" className={s.gEixo}>{e.rotulo}</text>)}
        {g.eixoX.map((e) => <line key={`l${e.rotulo}`} x1={e.x} x2={e.x} y1={y1} y2={y1 + 5} className={s.gBase} />)}
        {g.eixoX.map((e) => <text key={e.rotulo} x={e.x + 2} y={y1 + 15} className={s.gEixo}>{e.rotulo}</text>)}
        <line x1={x0} x2={x1} y1={y1} y2={y1} className={s.gBase} />
        <text x={x0 + 4} y={g.faixa.yAlto + 10} className={s.gEixo}>{g.faixa.rotulo}</text>
        <line x1={x0} x2={x1} y1={g.provavel.y} y2={g.provavel.y} className={s.gProvavel} />
        {g.pedido ? <line x1={x0} x2={x1} y1={g.pedido.y} y2={g.pedido.y} className={s.gPedido} /> : null}
        {g.pontos.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={3.6} className={p.cheio ? s.gPonto : s.gPontoVazado} />)}
        {/* Rótulos por cima dos pontos, com contorno da cor do fundo para continuarem legíveis. */}
        <text x={x1 - 2} y={g.provavel.y - 4} textAnchor="end" className={s.gRotulo}>{g.provavel.rotulo}</text>
        {g.pedido ? <text x={x1 - 2} y={g.pedido.abaixo ? g.pedido.y + 11 : g.pedido.y - 4} textAnchor="end" className={s.gRotulo}>{g.pedido.rotulo}</text> : null}
      </svg>
      <figcaption className={s.nota}>{g.legenda}</figcaption>
    </figure>
  );
}

type Pagina = ReturnType<typeof paginaRelatorio>;

/**
 * Cartão de quem assina, no topo e no fim (regra 11.29). Recebe: a página e se é o do fim. Devolve: o cartão, ou nada
 * quando o relatório não tem quem assina (gerado para a própria pessoa) e, no fim, quando não é corretor com telefone.
 */
function Corretor({ p, fim = false }: { p: Pagina; fim?: boolean }) {
  const c = p.corretor;
  if (!c || (fim && !c.contatoNoFim)) return null;
  return (
    <section className={`${s.corretor} ${fim ? s.corretorFim : ""}`} aria-label={c.rotulo}>
      <div>
        <p className={s.rotulo}>{fim ? "Quer visitar ou fazer uma proposta?" : c.rotulo}</p>
        <p className={s.corretorNome}>{c.nome}</p>
        {c.meta ? <p className={s.meta}>{c.meta}</p> : null}
      </div>
      {c.whatsapp ? <a className={s.whats} href={c.whatsapp}>Falar no WhatsApp</a> : null}
    </section>
  );
}

/** Ocorrências: selo geral e barras do prédio contra o prédio típico do bairro. Recebe: o quadro. Devolve: o bloco. */
function QuadroOcorrencias({ q }: { q: NonNullable<Pagina["emVolta"][number]["quadro"]> }) {
  return (
    <div className={s.quadro}>
      <p className={`${s.seloOcorr} ${s[`selo_${q.geral}`]}`}>{q.selo}</p>
      {q.linhas.map((l) => (
        <div key={l.rotulo} className={s.barraLinha}>
          <span className={s.barraRotulo}>{l.rotulo}</span>
          <span className={s.barras}>
            <span className={s.barraPredio} style={{ width: `${l.pctPredio}%` }}><b>{l.predio}</b></span>
            <span className={s.barraMediana} style={{ width: `${l.pctMediana}%` }}><b>{l.mediana}</b></span>
          </span>
          <span className={`${s.barraSelo} ${s[`selo_${l.comparacao}`]}`}>{l.selo}</span>
        </div>
      ))}
      <p className={s.fonte}>{q.legenda}</p>
    </div>
  );
}

export async function Relatorio({ linha, url, exemplo = false }: { linha: LinhaRelatorio; url: string; exemplo?: boolean }) {
  const p = paginaRelatorio(linha);
  const grafico = graficoDoRelatorio(linha);
  const qr = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M" });

  return (
    <div className={`${s.pagina} ${geist.variable}`}>
      <div className={s.barra}>
        <a href={siteOrigin()} className={s.marca}>Fechou por Quanto</a>
        <Imprimir href={`${url}/pdf`} className={s.botao} />
      </div>

      <main className={s.folha}>
        {exemplo ? <p className={s.exemplo}>Exemplo com números reais. Qualquer pessoa gera o seu pelo assistente; o corretor pode pôr o nome, o CRECI e o telefone. <strong>Premium: fechouporquanto.com.br/premium.</strong></p> : null}
        <header className={s.topo}>
          <p className={s.kicker}>Apresentação do imóvel · {p.publico}</p>
          <h1 className={s.titulo}>{p.titulo}</h1>
          <p className={s.endereco}>{p.endereco}</p>
          <p className={s.meta}>{[...p.apto, ...p.fichas].join(" · ")}</p>
          <p className={s.meta}>{p.preparadoPara ? <>Preparado para <strong>{p.preparadoPara}</strong> · </> : null}{p.data}</p>
        </header>

        <Corretor p={p} />

        {/* Resumo: os números grandes primeiro (decisão do usuário, 19/12/2026: material de apresentação, não auditoria). */}
        <section className={s.resumo} aria-label="Em resumo">
          <div className={s.numeros}>
            <div className={s.numeroPrincipal}>
              <p className={s.rotulo}>Preço provável</p>
              <p className={s.valor}>{p.preco.provavel}</p>
              <p className={s.meta}>Faixa {p.preco.faixa}</p>
            </div>
            <div className={s.numero}>
              <p className={s.rotulo}>Metro quadrado</p>
              <p className={s.valorMenor}>{p.preco.m2.replace("/m²", "")}</p>
              <p className={s.meta}>Área {p.seloArea.toLowerCase()}</p>
            </div>
            {p.pedido ? (
              <div className={s.numero}>
                <p className={s.rotulo}>Preço pedido</p>
                <p className={s.valorMenor}>{p.pedido.valor}</p>
                <p className={s.meta}>{p.pedido.texto}</p>
              </div>
            ) : null}
            {p.anuncio ? (
              <div className={s.numero}>
                <p className={s.rotulo}>Anunciar por</p>
                <p className={s.valorMenor}>{p.anuncio.valor}</p>
                <p className={s.meta}>{p.anuncio.texto}</p>
              </div>
            ) : null}
          </div>
          {p.destaques.length ? (
            <ul className={s.destaques}>
              {p.destaques.map((d) => <li key={d}>{d}</li>)}
            </ul>
          ) : null}
          <p className={s.nota}>{p.preco.base} {p.preco.confianca}.</p>
        </section>

        {p.vendas.linhas.length ? (
          <section className={s.bloco}>
            <h2 className={s.h2}>{p.vendas.titulo}</h2>
            {grafico ? <GraficoVendas g={grafico} /> : null}
            <div className={s.tabelaRolagem}>
              <table className={s.tabela}>
                <thead><tr><th>Data</th><th>Unidade</th><th className={s.n}>Valor</th><th className={s.n}>Área privativa</th><th className={s.n}>m²</th><th>Selo</th></tr></thead>
                <tbody>
                  {p.vendas.linhas.map((v, i) => (
                    <tr key={i} className={v.destaque ? s.destaque : undefined}>
                      <td>{v.data}</td><td>{v.unidade}</td><td className={s.n}>{v.valor}</td><td className={s.n}>{v.area}</td><td className={s.n}>{v.m2}</td><td>{v.selo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={s.nota}>{p.vendas.nota}</p>
          </section>
        ) : null}

        {p.historia.length || p.liquidez.length ? (
          <section className={s.bloco}>
            <h2 className={s.h2}>O prédio</h2>
            {p.historia.map((t) => <p key={t}>{t}</p>)}
            {p.liquidez.length ? <ul className={s.lista}>{p.liquidez.map((t) => <li key={t}>{t}</li>)}</ul> : null}
          </section>
        ) : null}

        {p.emVolta.length ? (
          <section className={s.bloco}>
            <h2 className={s.h2}>Em volta</h2>
            {p.emVolta.map((e) => (
              <div key={e.titulo} className={s.emVolta}>
                <h3 className={s.h3}>{e.titulo}</h3>
                {e.quadro ? <QuadroOcorrencias q={e.quadro} /> : null}
                {e.grupos ? (
                  <div className={s.grupos}>
                    {e.grupos.map((g) => (
                      <div key={g.titulo} className={s.grupo}>
                        <p className={s.grupoTitulo}>{g.titulo}</p>
                        <p className={s.meta}>{g.resumo}</p>
                        {g.itens.length ? <ul className={s.lista}>{g.itens.map((x) => <li key={x}>{x}</li>)}</ul> : null}
                      </div>
                    ))}
                  </div>
                ) : <p>{e.texto}</p>}
                {e.nota && e.grupos ? <p className={s.fonte}>{e.nota}</p> : null}
                {e.fonte ? <p className={s.fonte}>Fonte: {e.fonte}.</p> : null}
              </div>
            ))}
          </section>
        ) : null}

        <Corretor p={p} fim />

        <footer className={s.fontes}>
          <div>
            <h2 className={s.h2}>Fontes e método</h2>
            <p className={s.meta}>{p.preco.base} {p.preco.confianca}. {p.preco.motivo}</p>
            <p className={s.meta}>Vendas do ITBI da Prefeitura de São Paulo; área do IPTU (GeoSampa) com a área privativa calibrada por anúncios e editais; correção pelo IPCA (IBGE). Estimativa de mercado: não substitui laudo técnico (NBR 14653). O selo diz quanto a área privativa é confiável: Confirmada, Calibrada, Indicativa, Estimada ou Sem dado.</p>
            <p className={s.meta}>Os números são os do dia em que o relatório foi gerado. Pode haver vendas mais novas: a Prefeitura publica o ITBI todo mês, com algumas semanas de atraso.</p>
            <p className={s.aviso}>{p.aviso}</p>
          </div>
          <div className={s.qr}>
            <div className={s.qrImg} aria-label="QR code do link deste relatório" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className={s.fonte}>{url.replace(/^https?:\/\//, "")}</p>
          </div>
        </footer>

        <p className={s.rodape}>Gerado com o <a href={siteOrigin()}>Fechou por Quanto</a>, a base de vendas reais de apartamentos de São Paulo dentro do seu assistente de inteligência artificial.</p>
      </main>
    </div>
  );
}
