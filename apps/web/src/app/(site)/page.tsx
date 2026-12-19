/**
 * [Público] Site do Fechou por Quanto (épico 8.11; seção 10): explica o produto em linguagem de
 * negócio, mostra uma conversa de exemplo com vendas reais do ITBI, o que o diferencia dos sites de preço (o primeiro
 * com MCP; 19/12/2026), o relatório do imóvel (teaser do Premium; 8.26), os selos (11.9), perguntas de
 * exemplo, o quadro de fontes com os registros e o ritmo de cada uma, os bairros cobertos com as vendas de 24 meses, o "Teste aqui" (8.13) e o resumo de como conectar. Relido uma vez por dia.
 */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PREMIUM_PRECO_MENSAL, RELATORIO_POR_MES_BASICO, RELATORIO_POR_MES_PRO } from "@m2-real/ingestao/regras";
import { RELATORIO_EXEMPLO } from "@/features/relatorio/exemplo";
import { paginaRelatorio } from "@/features/relatorio/modelo";
import {
  ATUALIZACAO, BAIRROS, COMO_FUNCIONA, CONECTAR, CONVERSA, RELATORIO, DIFERENCIAL, PARA_QUEM, ENDERECO_MCP, FAQ, FONTES, HERO, PAGINA_CONECTAR, PERGUNTAS, PROBLEMA, SELOS, TESTE,
} from "@/features/site/conteudo";
import { Copiar } from "@/features/site/copiar";
import { TesteEndereco } from "@/features/site/teste";
import s from "@/features/site/site.module.css";
import { premiumAberto } from "@/server/assinatura/asaas";
import { loadSiteData } from "@/server/site/dados";
import { turnstileSiteKey } from "@/server/site/teste";

// Next exige número literal aqui; é o SITE_REVALIDAR_S de regras.ts (um dia), conferido em teste.
export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Fechou por Quanto · Vendas reais de apartamentos em SP, no seu assistente de IA",
  description: HERO.subtitulo,
};

const numero = new Intl.NumberFormat("pt-BR");
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** Épico 8.26: o cartão do relatório de exemplo na seção do relatório (números reais da Alameda Jauaperi, 185). */
const exemplo = paginaRelatorio(RELATORIO_EXEMPLO);

/** "2026-10-06" → "6 de outubro de 2026". */
function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${d} de ${MESES[m! - 1]} de ${a}`;
}

export default async function SitePage() {
  const { cobertura, vendaMaisRecente, ultimaConferenciaItbi, fontes } = await loadSiteData();
  // 8.27: o botão de assinar só aparece com o Asaas em produção; no teste (sandbox) o site segue "Premium em breve".
  const aberto = premiumAberto();
  return (
    <main>
      <section className={s.hero}>
        <div className={`${s.wrap} ${s.heroGrid}`}>
          <div>
            <p className={s.heroSelo}>{HERO.selo}</p>
            <h1 className={`${s.display} ${s.heroTitulo}`}>{HERO.titulo.map((l) => <span key={l}>{l}</span>)}</h1>
            <p className={s.heroSub}>{HERO.subtitulo}</p>
            <div className={s.acoes}>
              <Link href="/conectar" className={s.botao}>{HERO.acaoPrincipal}</Link>
              <a href="#perguntas" className={s.botaoSec}>{HERO.acaoSecundaria}</a>
            </div>
            <p className={s.assistentes}>{HERO.assistentes}</p>
          </div>
          <div className={s.conversa} aria-label="Exemplo de conversa com dados reais">
            <div className={s.conversaTopo}><span>Seu assistente</span><span>Exemplo real</span></div>
            <div className={s.conversaCorpo}>
              <div className={s.balao}>{CONVERSA.pergunta}</div>
              <div className={s.consulta}>
                <strong>Consultando Fechou por Quanto</strong>
                {CONVERSA.consultas.map((c) => (
                  <div key={c.nome} className={s.consultaLinha}><span>{c.nome}</span><span className={s.num}>{c.tempo}</span></div>
                ))}
              </div>
              <div className={s.resposta}>
                <p>{CONVERSA.resumo}</p>
                <table className={`${s.ficha} ${s.num}`}>
                  <tbody>
                    {CONVERSA.vendas.map((v) => (
                      <tr key={v.quando + v.valor}><td>{v.quando}</td><td>{v.valor}</td><td>{v.nota}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className={s.fecho}>{CONVERSA.fecho}</p>
              </div>
            </div>
          </div>
        </div>
        <div className={`${s.wrap} ${s.foto}`}>
          <Image src="/site/skyline.webp" alt="Skyline de prédios residenciais de São Paulo ao entardecer" width={1800} height={1020} priority sizes="(max-width: 1120px) 100vw, 1120px" />
        </div>
      </section>

      <section id="para-quem" className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{PARA_QUEM.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{PARA_QUEM.titulo}</h2>
          <div className={s.colunas3} style={{ marginTop: 48 }}>
            {PARA_QUEM.itens.map((i) => <div key={i.titulo} className={s.item}><h3 className={s.display}>{i.titulo}</h3><p>{i.texto}</p></div>)}
          </div>
        </div>
      </section>

      <section id="diferencial" className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{DIFERENCIAL.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{DIFERENCIAL.titulo[0]} <span className={s.tituloCinza}>{DIFERENCIAL.titulo[1]}</span></h2>
          <p className={s.lead}>{DIFERENCIAL.texto}</p>
          <table className={s.comparativo}>
            <thead>
              <tr><th scope="col"><span className={s.somenteLeitor}>Aspecto</span></th><th scope="col">{DIFERENCIAL.colunas.outros}</th><th scope="col" className={s.comparativoNos}>{DIFERENCIAL.colunas.nos}</th></tr>
            </thead>
            <tbody>
              {DIFERENCIAL.linhas.map((l) => (
                <tr key={l.aspecto}>
                  <th scope="row">{l.aspecto}</th>
                  <td><span className={s.comparativoRotulo}>{DIFERENCIAL.colunas.outros}</span>{l.outros}</td>
                  <td className={s.comparativoNos}><span className={s.comparativoRotulo}>{DIFERENCIAL.colunas.nos}</span>{l.nos}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className={s.acoes}><Link href="/conectar" className={s.botao}>{DIFERENCIAL.acao}</Link></div>
        </div>
      </section>

      <section id="relatorio" className={s.secao}>
        <div className={`${s.wrap} ${s.duas}`}>
          <div>
            <p className={s.rotulo}>{RELATORIO.rotulo(aberto)}</p>
            <h2 className={`${s.display} ${s.titulo}`}>{RELATORIO.titulo[0]} <span className={s.tituloCinza}>{RELATORIO.titulo[1]}</span></h2>
            <p className={s.lead} style={{ marginBottom: 24 }}>{RELATORIO.texto(RELATORIO_POR_MES_BASICO, RELATORIO_POR_MES_PRO, PREMIUM_PRECO_MENSAL, aberto)}</p>
            <ul className={s.listaCorretor}>{RELATORIO.itens.map((i) => <li key={i}>{i}</li>)}</ul>
            <div className={s.acoes}>
              {aberto ? <><Link href="/premium" className={s.botao}>{RELATORIO.assinar}</Link><Link href="/relatorio-exemplo" className={s.botaoSec}>{RELATORIO.acao}</Link></> : <Link href="/relatorio-exemplo" className={s.botao}>{RELATORIO.acao}</Link>}
            </div>
          </div>
          <div className={s.relatorioCard} aria-label="Exemplo de relatório">
            <p className={s.relatorioPedido}>{RELATORIO.pedido}</p>
            <div className={s.relatorioFolha}>
              <p className={s.relatorioKicker}>Relatório do imóvel · Para quem vai comprar</p>
              <p className={`${s.display} ${s.relatorioTitulo}`}>{exemplo.titulo}</p>
              <p className={s.relatorioMeta}>{exemplo.endereco} · {exemplo.apto.join(" · ")}</p>
              <p className={s.relatorioRotulo}>Preço provável</p>
              <p className={`${s.display} ${s.relatorioValor}`}>{exemplo.preco.provavel}</p>
              <p className={s.relatorioMeta}>Faixa {exemplo.preco.faixa} · {exemplo.preco.m2}</p>
              <p className={s.relatorioMeta}>{exemplo.preco.base}</p>
              <p className={s.relatorioCorretor}>Assinatura do corretor opcional: nome · CRECI · telefone</p>
            </div>
            <p className={s.legenda}>{RELATORIO.aviso}</p>
          </div>
        </div>
      </section>

      {turnstileSiteKey() && (
        <section id="teste" className={`${s.secao} ${s.secaoAlt}`}>
          <div className={s.wrap}>
            <p className={s.rotulo}>{TESTE.rotulo}</p>
            <h2 className={`${s.display} ${s.titulo}`}>{TESTE.titulo}</h2>
            <p className={s.lead}>{TESTE.texto}</p>
            <TesteEndereco siteKey={turnstileSiteKey()} />
          </div>
        </section>
      )}

      <section className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{PROBLEMA.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{PROBLEMA.titulo}</h2>
          <div className={s.colunas3} style={{ marginTop: 48 }}>
            {PROBLEMA.itens.map((i) => <div key={i.titulo} className={s.item}><h3 className={s.display}>{i.titulo}</h3><p>{i.texto}</p></div>)}
          </div>
        </div>
      </section>

      <section id="como-funciona" className={`${s.secao} ${s.secaoAlt}`}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{COMO_FUNCIONA.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{COMO_FUNCIONA.titulo}</h2>
          <div className={s.colunas3} style={{ marginTop: 48 }}>
            {COMO_FUNCIONA.passos.map((p) => (
              <div key={p.numero} className={s.item}><span className={s.passoNum}>{p.numero}</span><h3 className={s.display}>{p.titulo}</h3><p>{p.texto}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className={s.secao}>
        <div className={`${s.wrap} ${s.duas}`}>
          <div>
            <p className={s.rotulo}>{ATUALIZACAO.rotulo}</p>
            <h2 className={`${s.display} ${s.titulo}`}>{ATUALIZACAO.titulo}</h2>
            <p className={s.lead} style={{ marginBottom: 0 }}>{ATUALIZACAO.texto}</p>
            {ultimaConferenciaItbi && (
              <>
                <p className={s.dataRotulo}>{ATUALIZACAO.rotuloConferencia}</p>
                <p className={`${s.dataGrande} ${s.num}`}>{dataPorExtenso(ultimaConferenciaItbi)}</p>
              </>
            )}
            {vendaMaisRecente && (
              <p className={s.dataRotulo}>{ATUALIZACAO.rotuloData} {dataPorExtenso(vendaMaisRecente)}</p>
            )}
          </div>
          <Image src="/site/rua.webp" alt="Rua arborizada de um bairro residencial de São Paulo" width={1800} height={1160} sizes="(max-width: 860px) 100vw, 540px" />
        </div>
        <div id="fontes" className={`${s.wrap} ${s.fontesBloco}`}>
          <p className={s.rotulo}>{FONTES.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{FONTES.titulo}</h2>
          <p className={s.lead}>{FONTES.texto}</p>
          <table className={s.fontes}>
            <thead>
              <tr><th scope="col">{FONTES.colunas.oQue}</th><th scope="col">{FONTES.colunas.registros}</th><th scope="col">{FONTES.colunas.ritmo}</th></tr>
            </thead>
            <tbody>
              {FONTES.itens.map((f) => {
                const n = fontes[f.chave];
                return (
                  <tr key={f.chave}>
                    <td><span className={s.fonteOQue}>{f.oQue}</span><span className={s.fonteNome}>{f.fonte}</span></td>
                    <td className={s.num}>
                      {n !== null && <><strong className={s.fonteNum}>{numero.format(n)}</strong> {f.unidade}</>}
                      {f.chave === "apartamentos" && n !== null && fontes.predios !== null && <> {FONTES.emPredios} {numero.format(fontes.predios)} {FONTES.predios}</>}
                    </td>
                    <td>{f.ritmo}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${s.secao} ${s.secaoAlt}`}>
        <div className={`${s.wrap} ${s.duas}`} style={{ alignItems: "start" }}>
          <div>
            <p className={s.rotulo}>{SELOS.rotulo}</p>
            <h2 className={`${s.display} ${s.titulo}`}>{SELOS.titulo}</h2>
            <p className={s.lead}>{SELOS.texto}</p>
            <Image src="/site/varandas.webp" alt="Varandas de um prédio residencial ao fim da tarde" width={1200} height={1600} sizes="(max-width: 860px) 100vw, 540px" />
          </div>
          <div className={s.selos}>
            {SELOS.itens.map((i) => (
              <div key={i.nome} className={s.selo}>
                <span className={`${s.seloNome} ${s[i.classe]}`}>{i.nome}</span>
                <p className={s.seloTexto}>{i.texto}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="perguntas" className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{PERGUNTAS.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{PERGUNTAS.titulo}</h2>
          <p className={s.lead}>{PERGUNTAS.texto}</p>
          <div className={s.grupos}>
            {PERGUNTAS.grupos.map((g) => (
              <div key={g.quem} className={s.grupo}>
                <h3>{g.quem}</h3>
                {g.perguntas.map((p) => (
                  <div key={p} className={s.pergunta}><p>{p}</p><Copiar texto={p} className={s.copiar} /></div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="bairros" className={`${s.secao} ${s.secaoAlt}`}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{BAIRROS.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{BAIRROS.titulo}</h2>
          <p className={s.lead}>{BAIRROS.texto}</p>
          <div className={s.bairros}>
            {cobertura.map((c) => (
              <div key={c.bairro} className={s.bairro}>
                <p className={s.bairroNome}>{c.bairro}</p>
                {c.vendas24m !== null && (
                  <>
                    <p className={`${s.bairroNum} ${s.num}`}>{numero.format(c.vendas24m)}</p>
                    <p className={s.bairroRotulo}>{BAIRROS.rotuloVendas}</p>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className={s.fotoLarga}>
            <Image src="/site/avenida.webp" alt="Avenida residencial de Perdizes com prédios altos dos dois lados" width={1800} height={1020} sizes="(max-width: 1120px) 100vw, 1120px" />
          </div>
        </div>
      </section>

      <section id="conectar" className={s.secao}>
        <div className={`${s.wrap} ${s.duas}`} style={{ alignItems: "start" }}>
          <div>
            <p className={s.rotulo}>{CONECTAR.rotulo}</p>
            <h2 className={`${s.display} ${s.titulo}`}>{CONECTAR.titulo}</h2>
            <div className={s.endereco}><code>{ENDERECO_MCP}</code><Copiar texto={ENDERECO_MCP} rotulo={PAGINA_CONECTAR.copiar} copiado={PAGINA_CONECTAR.copiado} /></div>
            <Link href="/conectar" className={s.linkSeta}>{CONECTAR.link}</Link>
          </div>
          <div className={s.selos}>
            {CONECTAR.passos.map((p, i) => (
              <div key={p.titulo} className={s.selo}>
                <span className={s.display}>{String(i + 1).padStart(2, "0")} · {p.titulo}</span>
                <p className={s.seloTexto}>{p.texto}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={`${s.secao} ${s.secaoAlt}`}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{FAQ.rotulo}</p>
          <div className={s.faq}>
            {FAQ.itens.map((f) => <details key={f.p}><summary>{f.p}</summary><p>{f.r}</p></details>)}
          </div>
        </div>
      </section>
    </main>
  );
}
