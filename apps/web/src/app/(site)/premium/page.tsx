/**
 * [Público] Premium (regra 11.30; épico 8.27): preço, o que o plano inclui e, com a conta do Google
 * (a mesma do assistente), assinar pelo checkout do Asaas, ver a situação e cancelar. O Pro é liberado pelo webhook
 * do Asaas, não pela volta do checkout: ao voltar com ?checkout=pago, a página diz que está confirmando.
 * Trava do teste: com a chave de teste do Asaas (sandbox), só os e-mails de ASAAS_EMAILS_TESTE veem o Premium;
 * os outros veem "em breve" (e quem não entrou pode entrar, para o teste).
 */
import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@m2-real/db/server";
import { CALCULO_POR_MES_BASICO, CALCULO_POR_MES_PRO, MCP_CHAMADAS_POR_DIA, MCP_PRO_CHAMADAS_POR_DIA, PREMIUM_PRECO_MENSAL, RELATORIO_POR_MES_BASICO, RELATORIO_POR_MES_PRO } from "@m2-real/ingestao/regras";
import s from "@/features/site/site.module.css";
import { configAsaasPara } from "@/server/assinatura/asaas";
import { situacaoDaAssinatura, type SituacaoPremium } from "@/server/assinatura/premium";
import { currentClient } from "@/server/oauth/contas";
import { assinar, cancelar } from "./acoes";

export const metadata: Metadata = {
  title: "Premium · Fechou por Quanto",
  description: `R$ ${PREMIUM_PRECO_MENSAL} por mês: ${RELATORIO_POR_MES_PRO} relatórios do imóvel por mês e ${MCP_PRO_CHAMADAS_POR_DIA} consultas por dia ao seu assistente.`,
};
export const dynamic = "force-dynamic";

const AVISOS: Record<string, string> = {
  pago: "Pagamento enviado. Assim que o Asaas confirmar, em alguns instantes, sua conta vira Premium. Recarregue a página para ver.",
  cancelado: "Você saiu do pagamento sem assinar.",
  expirado: "O link de pagamento expirou. Gere outro abaixo.",
};

export default async function PremiumPage({ searchParams }: { searchParams: Promise<{ checkout?: string; erro?: string; cancelada?: string; cancelar?: string }> }) {
  const q = await searchParams;
  const conta = await currentClient();
  if (!configAsaasPara(conta?.email ?? null)) return <EmBreve entrou={Boolean(conta)} />;
  let situacao: SituacaoPremium | null = null;
  if (conta) {
    try {
      situacao = await situacaoDaAssinatura(createServiceClient(), conta.id);
    } catch (e) {
      console.error("premium_situacao", (e as Error).message);
    }
  }
  const aviso = q.erro
    ? q.erro === "inesperado" ? "Não deu para concluir agora. Tente de novo em alguns minutos." : q.erro.slice(0, 200)
    : q.cancelada ? "Assinatura cancelada. Não haverá novas cobranças." : q.checkout ? AVISOS[q.checkout] : undefined;

  return (
    <main className={s.secao}>
      <div className={s.wrap}>
        <p className={s.rotulo}>Para quem usa todo dia</p>
        <h1 className={`${s.display} ${s.titulo}`}>Premium. <span className={s.tituloCinza}>R$ {PREMIUM_PRECO_MENSAL} por mês.</span></h1>
        <p className={s.lead}>
          Para quem usa o Fechou por Quanto com frequência, seja corretor, investidor ou quem está comprando: mais consultas por dia
          ao assistente e mais relatórios do imóvel por mês. Os próximos recursos também entram no Premium.
          No cartão de crédito, renova sozinho todo mês e você cancela quando quiser.
        </p>
        <ul className={s.listaCorretor}>
          <li>{RELATORIO_POR_MES_PRO} relatórios do imóvel por mês (no Básico, grátis, são {RELATORIO_POR_MES_BASICO})</li>
          <li>{CALCULO_POR_MES_PRO} cálculos por mês na calculadora de venda, dentro do assistente (no Básico, {CALCULO_POR_MES_BASICO})</li>
          <li>{MCP_PRO_CHAMADAS_POR_DIA} consultas por dia ao assistente (no Básico, {MCP_CHAMADAS_POR_DIA})</li>
          <li>Pagamento pelo Asaas: o Fechou por Quanto não vê nem guarda o seu cartão</li>
          <li>Cancelou, segue Premium até o fim do mês já pago</li>
        </ul>

        {aviso ? <p role="status" className={s.nota} style={{ fontWeight: 600 }}>{aviso}</p> : null}

        {!conta ? (
          <div className={s.acoes}>
            <a href="/api/auth/google?volta=%2Fpremium" className={s.botao}>Entrar com Google para assinar</a>
            <Link href="/conectar" className={s.botaoSec}>Ainda não conectou o assistente?</Link>
          </div>
        ) : situacao ? (
          <div>
            {/* No Básico o resumo repetiria a lista acima; só a situação de quem já é Pro ou assinou aparece aqui. */}
            {situacao.pode_assinar ? null : <p className={s.lead} style={{ marginTop: 24 }}>{situacao.resumo}</p>}
            {situacao.pode_assinar ? (
              <form action={assinar} className={s.acoes}>
                <button type="submit" className={s.botao}>Assinar com cartão</button>
              </form>
            ) : null}
            {situacao.pode_cancelar ? (
              q.cancelar ? (
                <form action={cancelar} className={s.acoes}>
                  <p className={s.nota}>As cobranças param e a conta segue Premium até o fim do mês já pago{situacao.pago_ate ? ` (${situacao.pago_ate})` : ""}. Depois volta ao Básico.</p>
                  <button type="submit" className={s.botao}>Confirmar o cancelamento</button>
                  <Link href="/premium" className={s.botaoSec}>Manter o Premium</Link>
                </form>
              ) : (
                <div className={s.acoes}><Link href="/premium?cancelar=1" className={s.botaoSec}>Cancelar a assinatura</Link></div>
              )
            ) : null}
            <p className={s.nota}>Conta: {conta.email}. Também dá para assinar ou cancelar pelo assistente: peça &quot;quero assinar o Premium&quot; ou &quot;minha assinatura&quot;.</p>
          </div>
        ) : (
          <p className={s.nota}>Não deu para ler a sua conta agora. Tente de novo em instantes.</p>
        )}
      </div>
    </main>
  );
}

/** Premium ainda fechado para esta pessoa (8.27): o mesmo "em breve" do site; quem não entrou pode entrar (teste). */
function EmBreve({ entrou }: { entrou: boolean }) {
  return (
    <main className={s.secao}>
      <div className={s.wrap}>
        <p className={s.rotulo}>Para quem usa todo dia</p>
        <h1 className={`${s.display} ${s.titulo}`}>Premium. <span className={s.tituloCinza}>Em breve.</span></h1>
        <p className={s.lead}>
          Hoje toda conta gera {RELATORIO_POR_MES_BASICO} relatórios do imóvel por mês, de graça. O Premium vem em breve, com mais
          relatórios e mais perguntas ao assistente.
        </p>
        <div className={s.acoes}>
          <Link href="/relatorio-exemplo" className={s.botao}>Ver um relatório de exemplo</Link>
          {entrou ? null : <a href="/api/auth/google?volta=%2Fpremium" className={s.botaoSec}>Entrar</a>}
        </div>
      </div>
    </main>
  );
}
