/**
 * [Admin] Pagamentos do Premium (regra 11.30; decisão do usuário, 19/12/2026: "eu emito nota manualmente na
 * Contabilizei"). Lista, por mês, as cobranças pagas das assinaturas do Premium como o Asaas registrou (data, valor,
 * líquido, situação e pagador), para emitir as notas à mão, e baixa a mesma lista em planilha (CSV).
 * Recebe: ?mes=AAAA-MM (padrão: o mês atual em São Paulo). Devolve: a tela.
 */
import Link from "next/link";
import { EstadoVazio } from "@/components/estado-vazio";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { reais } from "@/lib/formato";
import { carregarPagamentosDoMes, mesAtual, ultimosMeses } from "@/server/assinatura/pagamentos";

const campo = "h-8 rounded-lg border border-input bg-white px-2 text-sm";
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeDoMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;
const dia = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
/** Mostra o CPF/CNPJ com a pontuação de costume. */
function documento(v: string | null): string {
  if (!v) return "—";
  if (/^\d{11}$/.test(v)) return v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (/^\d{14}$/.test(v)) return v.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return v;
}

export default async function PagamentosPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const opcoes = ultimosMeses(12);
  const mes = opcoes.includes(sp.mes ?? "") ? sp.mes! : mesAtual();
  const r = await carregarPagamentosDoMes(mes);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Pagamentos do Premium</h1>
        <p className="text-sm text-muted-foreground">Cobranças pagas das assinaturas, como o Asaas registrou. Use para emitir as notas na Contabilizei. Estornos aparecem, mas não somam.</p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Mês
          <select name="mes" defaultValue={mes} className={campo}>
            {opcoes.map((m) => <option key={m} value={m}>{nomeDoMes(m)}</option>)}
          </select>
        </label>
        <Button type="submit" size="sm">Ver</Button>
        <Link href="/painel/pagamentos" className="text-sm text-primary hover:underline">Mês atual</Link>
      </form>

      {r.sem_asaas ? <EstadoVazio mensagem="Asaas não configurado: falta a ASAAS_API_KEY no ambiente." /> : (
        <>
          {!r.producao && <p className="text-sm text-destructive">Ambiente de teste do Asaas (sandbox): estes pagamentos não são reais.</p>}
          <section aria-label="Totais" className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
            <div className="bg-white px-4 py-3"><p className="text-xs text-muted-foreground">Pagamentos</p><p className="text-lg font-semibold">{r.linhas.filter((l) => l.conta).length}</p></div>
            <div className="bg-white px-4 py-3"><p className="text-xs text-muted-foreground">Total (valor das notas)</p><p className="text-lg font-semibold">{reais(r.total)}</p></div>
            <div className="bg-white px-4 py-3"><p className="text-xs text-muted-foreground">Líquido, depois das taxas do Asaas</p><p className="text-lg font-semibold">{reais(r.liquido)}</p></div>
          </section>
          {r.linhas.length === 0 ? <EstadoVazio mensagem={`Nenhuma cobrança do Premium paga em ${nomeDoMes(mes)}.`} /> : (
            <>
              <a className="inline-block text-sm text-primary hover:underline" download={`pagamentos-premium-${mes}.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(r.csv)}`}>Baixar planilha (CSV)</a>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead><TableHead>Nome</TableHead><TableHead>CPF/CNPJ</TableHead><TableHead>E-mail</TableHead>
                    <TableHead className="text-right">Valor</TableHead><TableHead>Situação</TableHead><TableHead>Cobrança</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.linhas.map((l) => (
                    <TableRow key={l.cobranca} className={l.conta ? "" : "text-muted-foreground line-through"}>
                      <TableCell>{dia(l.data)}</TableCell>
                      <TableCell>{l.nome ?? "—"}</TableCell>
                      <TableCell className="tabular-nums">{documento(l.cpfCnpj)}</TableCell>
                      <TableCell>{l.email ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{reais(l.valor)}</TableCell>
                      <TableCell>{l.situacao}</TableCell>
                      <TableCell>{l.fatura ? <a href={l.fatura} target="_blank" rel="noreferrer" className="text-primary hover:underline">{l.cobranca}</a> : l.cobranca}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </>
      )}
    </div>
  );
}
