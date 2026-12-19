"use client";
/**
 * Botão "Baixar PDF" do relatório (épico 8.26): abre a impressão do navegador, que salva em PDF com o CSS de A4.
 * Recebe: nada. Devolve: o botão.
 */
export function Imprimir({ className }: { className?: string }) {
  return <button type="button" className={className} onClick={() => window.print()}>Baixar PDF</button>;
}
