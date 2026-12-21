"use client";
/**
 * Formulário de interesse da Vitrine IA (épico 8.30; regra 11.31): quem é, contato, tamanho do catálogo, de onde ele vem
 * e o Turnstile. Recebe: a chave pública do Turnstile. Depois do envio certo, troca o formulário pela confirmação.
 */
import { VITRINE_INTERESSE_CAMPO_MAX, VITRINE_INTERESSE_MENSAGEM_MAX } from "@m2-real/ingestao/regras";
import Script from "next/script";
import { useActionState, useEffect, useRef } from "react";
import { enviarInteresse } from "@/app/(site)/vitrine-ia/acoes";
import type { ResultadoInteresse } from "@/server/vitrine/interesse";
import s from "./site.module.css";
import { VITRINE_FORM } from "./vitrine";

type Turnstile = {
  render: (el: HTMLElement, opcoes: { sitekey: string; language: string; theme: string }) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
const turnstile = () => (window as unknown as { turnstile?: Turnstile }).turnstile;

export function VitrineForm({ siteKey }: { siteKey: string }) {
  const [resultado, enviar, pendente] = useActionState<ResultadoInteresse | null, FormData>(enviarInteresse, null);
  const widget = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const c = VITRINE_FORM.campos;

  // Renderização explícita do Turnstile (a implícita não roda na navegação interna do Next), como no "Teste aqui".
  const desenhar = () => {
    const ts = turnstile();
    if (!ts || !widget.current || id.current) return;
    id.current = ts.render(widget.current, { sitekey: siteKey, language: "pt-br", theme: "light" });
  };
  useEffect(() => {
    desenhar();
    return () => {
      const ts = turnstile();
      if (ts && id.current) ts.remove(id.current);
      id.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // O token vale para um envio: renova depois de um erro.
  useEffect(() => {
    if (!resultado || resultado.ok || !id.current) return;
    try {
      turnstile()?.reset(id.current);
    } catch {
      /* no pior caso, o próximo envio pede o desafio de novo */
    }
  }, [resultado]);

  if (resultado?.ok) return <p role="status" className={s.nota} style={{ fontWeight: 600 }}>{VITRINE_FORM.sucesso}</p>;

  return (
    <form action={enviar} className={s.vitrineForm}>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={desenhar} />
      <fieldset className={s.vitrinePerfil}>
        <legend className={s.testeRotulo}>{c.perfil}</legend>
        {(Object.entries(c.perfis) as [string, string][]).map(([valor, rotulo], i) => (
          <label key={valor}><input type="radio" name="perfil" value={valor} required defaultChecked={i === 0} /> {rotulo}</label>
        ))}
      </fieldset>
      <div className={s.vitrineCampos}>
        <label className={s.vitrineCampo}><span className={s.testeRotulo}>{c.nome}</span>
          <input name="nome" required minLength={2} maxLength={VITRINE_INTERESSE_CAMPO_MAX} autoComplete="name" className={s.testeCampo} /></label>
        <label className={s.vitrineCampo}><span className={s.testeRotulo}>{c.empresaOuCreci}</span>
          <input name="empresa_ou_creci" maxLength={VITRINE_INTERESSE_CAMPO_MAX} autoComplete="organization" className={s.testeCampo} /></label>
        <label className={s.vitrineCampo}><span className={s.testeRotulo}>{c.email}</span>
          <input name="email" type="email" required maxLength={200} autoComplete="email" className={s.testeCampo} /></label>
        <label className={s.vitrineCampo}><span className={s.testeRotulo}>{c.whatsapp}</span>
          <input name="whatsapp" type="tel" maxLength={40} autoComplete="tel" className={s.testeCampo} /></label>
        <label className={s.vitrineCampo}><span className={s.testeRotulo}>{c.cidade}</span>
          <input name="cidade" maxLength={VITRINE_INTERESSE_CAMPO_MAX} autoComplete="address-level2" defaultValue="São Paulo" className={s.testeCampo} /></label>
        <label className={s.vitrineCampo}><span className={s.testeRotulo}>{c.quantidade}</span>
          <select name="quantidade_imoveis" required className={s.testeCampo} defaultValue="">
            <option value="" disabled>Escolha</option>
            {Object.entries(c.quantidades).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select></label>
        <label className={`${s.vitrineCampo} ${s.vitrineLargo}`}><span className={s.testeRotulo}>{c.origem}</span>
          <select name="origem_catalogo" required className={s.testeCampo} defaultValue="">
            <option value="" disabled>Escolha</option>
            {Object.entries(c.origens).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select></label>
        <label className={`${s.vitrineCampo} ${s.vitrineLargo}`}><span className={s.testeRotulo}>{c.mensagem}</span>
          <textarea name="mensagem" rows={3} maxLength={VITRINE_INTERESSE_MENSAGEM_MAX} className={s.vitrineTexto} /></label>
      </div>
      <div ref={widget} />
      <div className={s.acoes}>
        <button type="submit" disabled={pendente} className={s.botao}>{pendente ? VITRINE_FORM.enviando : VITRINE_FORM.enviar}</button>
        <span className={s.legenda}>{VITRINE_FORM.privacidade}</span>
      </div>
      <div aria-live="polite">{resultado && !resultado.ok ? <p role="alert" className={s.testeAviso}>{resultado.mensagem}</p> : null}</div>
    </form>
  );
}
