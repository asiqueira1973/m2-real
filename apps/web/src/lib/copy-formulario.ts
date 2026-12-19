/**
 * Textos do formulário do chat (épico 8.26; seção 15), num lugar só: o formulário (navegador) e o servidor
 * MCP importam daqui. Recebe/devolve: só constantes e funções de texto.
 */
export const COPY_FORMULARIO = {
  cancelar: "Cancelar",
  cancelado: "Formulário fechado. Nada foi gravado.",
  salvando: "Gerando…",
  salvo: "Pronto.",
  inesperado: "Não foi possível concluir agora. Tente de novo.",
  obrigatorio: "Preencha este campo.",
  escolha: "Escolha…",
  canceladoModelo: (titulo: string) => `A pessoa fechou o formulário "${titulo}" sem salvar. Nada foi gravado.`,
  salvoModelo: (resumo: string) => `Feito pela pessoa no formulário: ${resumo}`,
} as const;
