/**
 * [Público] Oferta da Vitrine IA (épico 8.30; regra 11.31): o que é (MCP com a marca de quem anuncia, gestão pela IA e
 * pelo painel), o diferencial das vendas reais (desligáveis), os dois planos e o formulário de interesse. Decisão do
 * usuário (21/12/2026): lançar como oferta antes de construir; a cobrança só começa com a vitrine no ar.
 * Recebe: nada. Devolve: a página.
 */
import type { Metadata } from "next";
import {
  VITRINE_CORRETOR_MAX_IMOVEIS, VITRINE_CORRETOR_PRECO_MENSAL, VITRINE_IMOBILIARIA_MAX_IMOVEIS, VITRINE_IMOBILIARIA_PRECO_MENSAL,
} from "@m2-real/ingestao/regras";
import s from "@/features/site/site.module.css";
import {
  IAS, VITRINE_CONVERSA_CLIENTE as CLI, VITRINE_CONVERSA_CORRETOR as COR, VITRINE_FAQ, VITRINE_FORM, VITRINE_GESTAO, VITRINE_HERO,
  VITRINE_PACOTE, VITRINE_PLANOS, VITRINE_PRECO_REAL,
} from "@/features/site/vitrine";
import { VitrineForm } from "@/features/site/vitrine-form";
import { turnstileSiteKey } from "@/server/site/teste";

export const metadata: Metadata = {
  title: "Vitrine IA · Fechou por Quanto",
  description: `Seus imóveis no ${IAS}, com as vendas reais de cada prédio. Para corretores (R$ ${VITRINE_CORRETOR_PRECO_MENSAL} por mês) e imobiliárias (R$ ${VITRINE_IMOBILIARIA_PRECO_MENSAL} por mês).`,
};

const milhar = (n: number) => n.toLocaleString("pt-BR");

export default function VitrineIaPage() {
  const planos = [
    { ...VITRINE_PLANOS.corretor, preco: VITRINE_CORRETOR_PRECO_MENSAL, limite: `Até ${milhar(VITRINE_CORRETOR_MAX_IMOVEIS)} imóveis` },
    { ...VITRINE_PLANOS.imobiliaria, preco: VITRINE_IMOBILIARIA_PRECO_MENSAL, limite: `Até ${milhar(VITRINE_IMOBILIARIA_MAX_IMOVEIS)} imóveis ativos` },
  ];
  return (
    <main>
      <section className={s.hero}>
        <div className={`${s.wrap} ${s.heroGrid}`}>
          <div>
            <p className={s.kicker}>{VITRINE_HERO.rotulo}</p>
            <h1 className={`${s.display} ${s.heroTitulo}`}>
              <span>{VITRINE_HERO.titulo[0]}</span><span className={s.tituloCinza}>{VITRINE_HERO.titulo[1]}</span>
            </h1>
            <p className={s.heroSub}>{VITRINE_HERO.texto}</p>
            <div className={s.acoes}>
              <a href="#quero" className={s.botao}>{VITRINE_HERO.acao}</a>
              <a href="#pacote" className={s.botaoSec}>{VITRINE_HERO.acaoSec}</a>
            </div>
            <p className={s.assistentes}>{VITRINE_HERO.selo}</p>
          </div>
          <div className={s.conversa} aria-label="Exemplo de conversa de um cliente com a Vitrine IA">
            <div className={s.conversaTopo}><span>{CLI.topo[0]}</span><span>{CLI.topo[1]}</span></div>
            <div className={s.conversaCorpo}>
              <div className={s.balao}>{CLI.pergunta}</div>
              <div className={s.consulta}>
                <strong>{CLI.consulta}</strong>
                {CLI.passos.map((p) => <div key={p} className={s.consultaLinha}><span>{p}</span></div>)}
              </div>
              <div className={s.resposta}>
                <p>{CLI.anuncio}</p>
                <table className={`${s.ficha} ${s.num}`}>
                  <tbody>{CLI.vendas.map((v) => <tr key={v.quando + v.valor}><td>{v.quando}</td><td>{v.valor}</td><td>{v.nota}</td></tr>)}</tbody>
                </table>
                <p className={s.fecho}>{CLI.fecho}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="pacote" className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{VITRINE_PACOTE.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{VITRINE_PACOTE.titulo}</h2>
          <div className={s.colunas3} style={{ marginTop: 48 }}>
            {VITRINE_PACOTE.itens.map((i) => <div key={i.titulo} className={s.item}><h3 className={s.display}>{i.titulo}</h3><p>{i.texto}</p></div>)}
          </div>
        </div>
      </section>

      <section className={`${s.secao} ${s.secaoAlt}`}>
        <div className={`${s.wrap} ${s.duas}`}>
          <div>
            <p className={s.rotulo}>{VITRINE_GESTAO.rotulo}</p>
            <h2 className={`${s.display} ${s.titulo}`}>{VITRINE_GESTAO.titulo[0]} <span className={s.tituloCinza}>{VITRINE_GESTAO.titulo[1]}</span></h2>
            <p className={s.lead} style={{ marginBottom: 0 }}>{VITRINE_GESTAO.texto}</p>
          </div>
          <div className={s.conversa} aria-label="Exemplo de conversa do corretor atualizando a Vitrine IA">
            <div className={s.conversaTopo}><span>{COR.topo[0]}</span><span>{COR.topo[1]}</span></div>
            <div className={s.conversaCorpo}>
              <div className={s.balao}>{COR.pedido}</div>
              <div className={s.consulta}><strong>{COR.consulta}</strong></div>
              <div className={s.resposta}>
                <p>{COR.resposta}</p>
                <table className={s.mudancas}>
                  <tbody>{COR.mudancas.map((m) => <tr key={m.imovel}><td>{m.imovel}</td><td>{m.mudanca}</td></tr>)}</tbody>
                </table>
                <span className={s.confirmar}>{COR.botao}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{VITRINE_PRECO_REAL.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{VITRINE_PRECO_REAL.titulo[0]} <span className={s.tituloCinza}>{VITRINE_PRECO_REAL.titulo[1]}</span></h2>
          <p className={s.lead}>{VITRINE_PRECO_REAL.texto}</p>
          <ul className={s.listaCorretor}>{VITRINE_PRECO_REAL.itens.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      </section>

      <section id="planos" className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{VITRINE_PLANOS.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{VITRINE_PLANOS.titulo}</h2>
          <div className={s.planos} style={{ marginTop: 40 }}>
            {planos.map((p) => (
              <div key={p.nome} className={s.plano}>
                <h3 className={`${s.display} ${s.planoNome}`}>{p.nome}</h3>
                <p className={s.planoPara}>{p.para}</p>
                <p className={`${s.planoPreco} ${s.num}`}>R$ {p.preco}<span>{VITRINE_PLANOS.porMes}</span></p>
                <p className={s.planoLimite}>{p.limite}</p>
                <ul className={s.listaCorretor}>{p.itens.map((i) => <li key={i}>{i}</li>)}</ul>
                <a href="#quero" className={s.botao}>{VITRINE_HERO.acao}</a>
              </div>
            ))}
          </div>
          <p className={s.nota}>{VITRINE_PLANOS.nota}</p>
        </div>
      </section>

      <section id="quero" className={`${s.secao} ${s.secaoAlt}`}>
        <div className={s.wrap}>
          <p className={s.rotulo}>{VITRINE_FORM.rotulo}</p>
          <h2 className={`${s.display} ${s.titulo}`}>{VITRINE_FORM.titulo}</h2>
          <p className={s.lead}>{VITRINE_FORM.texto}</p>
          <VitrineForm siteKey={turnstileSiteKey()} />
        </div>
      </section>

      <section className={s.secao}>
        <div className={s.wrap}>
          <p className={s.rotulo}>Perguntas</p>
          <div className={s.faq}>
            {VITRINE_FAQ.map((f) => <details key={f.pergunta}><summary>{f.pergunta}</summary><p>{f.resposta}</p></details>)}
          </div>
        </div>
      </section>
    </main>
  );
}
