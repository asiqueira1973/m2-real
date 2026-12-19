/**
 * Contrato entre o servidor MCP e o formulário genérico do chat (épico 8.26; MCP Apps), portado do Reuna
 * (src/lib/formularios.ts) e enxuto para o que o Fechou por Quanto usa. O servidor descreve campos e valores;
 * um único HTML (apps/web/ui/formulario) desenha qualquer formulário e chama salvar_<acao>. Quem grava é o
 * clique da pessoa. Sem zod e sem "server-only": o formulário (navegador) importa este arquivo.
 */

export type Valor = string | boolean;
export type Valores = Record<string, Valor>;

/** Uma opção de lista; `dica` aparece em letra menor ao lado. */
export type Opcao = { valor: string; rotulo: string; dica?: string };

/** Campo visível só quando todas as condições batem. */
export type Condicao = { campo: string; igual: Valor | Valor[] };

type Base = { nome: string; rotulo: string; dica?: string; obrigatorio?: boolean; mostrarSe?: Condicao[] };

export type Campo =
  | (Base & { tipo: "texto" | "telefone"; max?: number })
  // Número chega como texto ("1500000"); o servidor converte e valida.
  | (Base & { tipo: "numero"; min?: number; max?: number })
  | (Base & { tipo: "select"; opcoes: Opcao[]; vazio?: string })
  | (Base & { tipo: "radio"; opcoes: Opcao[] })
  | (Base & { tipo: "marcar" })
  // Título de seção, sem valor.
  | (Base & { tipo: "secao" });

/** O que abrir_formulario_* devolve em structuredContent: o formulário pronto para desenhar. */
export type Formulario = {
  formulario_id: string;
  acao: string;
  titulo: string;
  campos: Campo[];
  valores: Valores;
  botao: string;
  avisos?: string[];
  /** Valores que seguem sempre no salvar, sem campo na tela (ex.: o prédio escolhido na conversa). */
  fixos?: Valores;
};

export type ErroDeCampo = { campo: string | null; mensagem: string };

/** Resposta de todo salvar_*. `link` vira um botão na tela de sucesso (o relatório, no 8.26). */
export type RespostaSalvar =
  | { ok: true; resumo: string; link?: { rotulo: string; url: string } }
  | { ok: false; erros: ErroDeCampo[] };

/** Diz se um campo aparece com os valores atuais. Recebe: campo e valores. Devolve: verdadeiro se aparece. */
export function campoVisivel(campo: Pick<Campo, "mostrarSe">, valores: Valores): boolean {
  return (campo.mostrarSe ?? []).every((c) => {
    const atual = valores[c.campo];
    const aceitos = Array.isArray(c.igual) ? c.igual : [c.igual];
    return aceitos.some((v) => v === atual);
  });
}

/** Só os valores dos campos visíveis seguem para o salvar. Recebe: campos e valores. Devolve: os valores filtrados. */
export function valoresVisiveis(campos: Campo[], valores: Valores): Valores {
  return Object.fromEntries(campos.filter((c) => c.tipo !== "secao" && campoVisivel(c, valores) && c.nome in valores).map((c) => [c.nome, valores[c.nome]!]));
}
