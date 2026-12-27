/**
 * [Público] Imprensa (/imprensa; pedido do usuário, 27/12/2026): o que é o Fechou por Quanto, o pioneirismo do MCP,
 * a tecnologia, a paixão por arquitetura, como jornalistas usam o plano gratuito e o contato do fundador.
 * Recebe: nada. Devolve: a página, com o texto de IMPRENSA (features/site/conteudo.ts).
 */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { IMPRENSA } from "@/features/site/conteudo";
import s from "@/features/site/site.module.css";

export const metadata: Metadata = {
  title: "Imprensa · Fechou por Quanto",
  description: IMPRENSA.texto,
};

export default function ImprensaPage() {
  const [titulo, continuacao] = IMPRENSA.titulo;
  return (
    <main className={s.secao}>
      <div className={s.wrap}>
        <p className={s.rotulo}>{IMPRENSA.rotulo}</p>
        <h1 className={`${s.display} ${s.titulo}`}>{titulo} <span className={s.tituloCinza}>{continuacao}</span></h1>
        <p className={s.lead}>{IMPRENSA.texto}</p>
        {IMPRENSA.secoes.map((secao) => (
          <section key={secao.titulo} style={{ maxWidth: "40em", marginBottom: 40 }}>
            <h2 className={s.display} style={{ fontSize: 24, margin: "0 0 12px" }}>{secao.titulo}</h2>
            {secao.paragrafos.map((p) => <p key={p.slice(0, 40)} style={{ color: "var(--ink-70)", margin: "0 0 12px" }}>{p}</p>)}
          </section>
        ))}
        <section className={s.nota}>
          <p className={s.rotulo} style={{ marginBottom: 8 }}>{IMPRENSA.contato.rotulo}</p>
          <p style={{ margin: 0 }}>
            {IMPRENSA.contato.nome}<br />
            <a href={`mailto:${IMPRENSA.contato.email}`}>{IMPRENSA.contato.email}</a><br />
            <a href={IMPRENSA.contato.telefone.href}>{IMPRENSA.contato.telefone.rotulo}</a>
          </p>
        </section>
        <div className={s.acoes} style={{ marginTop: 32 }}>
          <Link href="/conectar" className={s.botao}>{IMPRENSA.conectar}</Link>
        </div>
        <div className={s.fotoLarga}>
          <Image src="/site/skyline.webp" alt="Prédios de São Paulo vistos do alto" width={1800} height={1020} sizes="(max-width: 1120px) 100vw, 1120px" />
        </div>
      </div>
    </main>
  );
}
