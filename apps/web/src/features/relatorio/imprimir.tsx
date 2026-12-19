/**
 * Botão "Baixar PDF" do relatório (épico 8.26): link para o PDF montado no servidor (/r/<código>/pdf). Antes era
 * window.print(), que não funciona no navegador embutido dos assistentes (Muse). Recebe: o endereço do PDF.
 * Devolve: o link com cara de botão.
 */
export function Imprimir({ href, className }: { href: string; className?: string }) {
  return <a href={href} className={className} target="_blank" rel="noopener">Baixar PDF</a>;
}
