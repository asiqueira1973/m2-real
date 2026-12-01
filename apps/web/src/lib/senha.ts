/**
 * Mensagens da troca de senha do painel (seção 6.1; textos da seção 15). Sem dependência de servidor.
 */

/**
 * Traduz o erro do Supabase Auth na troca de senha (updateUser) para uma mensagem que diga o motivo.
 * Recebe: o erro (só o `code` importa). Devolve: a mensagem para o formulário.
 */
export function mensagemErroTrocaSenha(erro: { code?: string }): string {
  switch (erro.code) {
    case "same_password":
      return "A senha nova precisa ser diferente da atual.";
    case "weak_password":
      return "Senha fraca. Use uma senha mais longa, com letras e números.";
    case "session_not_found":
    case "session_expired":
      return "O link expirou. Peça um link novo.";
    default:
      return "Não foi possível trocar a senha. Peça um link novo.";
  }
}
