// Memória do formulário no navegador (épico 8.26), portada do Reuna: o host remonta o formulário a partir do
// resultado ORIGINAL da ferramenta quando a pessoa volta à conversa, e ele reaparecia vazio depois de salvo.
// O servidor é stateless; o formulário anota aqui, pelo formulario_id, que foi salvo (com o resumo e o link)
// ou cancelado. Host que bloqueia o armazenamento: nada quebra, só não lembra.
import type { RespostaSalvar } from "../../src/lib/formularios";

export type Lembranca = { fase: "sucesso"; resposta: RespostaSalvar & { ok: true } } | { fase: "cancelado" };

const chave = (id: string) => `fechouporquanto:formulario:${id}`;

/** Anota o fim do formulário. Engole qualquer erro do armazenamento. */
export function lembrar(storage: Storage | undefined, id: string, l: Lembranca): void {
  try {
    storage?.setItem(chave(id), JSON.stringify(l));
  } catch {
    // Armazenamento bloqueado pelo host: segue sem memória.
  }
}

/** Lê a anotação, ou null se não houver, se estiver corrompida ou se o host bloquear. */
export function lerLembranca(storage: Storage | undefined, id: string): Lembranca | null {
  try {
    const t = storage?.getItem(chave(id));
    if (!t) return null;
    const l = JSON.parse(t) as Lembranca;
    return l.fase === "sucesso" || l.fase === "cancelado" ? l : null;
  } catch {
    return null;
  }
}

/** O localStorage da página, se o host deixar tocar nele. */
export function storageDaPagina(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
