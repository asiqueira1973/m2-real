/**
 * Ferramentas do relatório do imóvel no MCP (regra 11.29; épico 8.26), no padrão de formulários do Reuna. SÓ SERVIDOR.
 * Só aparecem para token OAuth com conta (a chave do painel não tem conta):
 * - abrir_formulario_relatorio (modelo; assistente com formulário): monta o formulário já preenchido; NÃO grava;
 * - salvar_relatorio (só o formulário): revalida e gera; quem clicou foi a pessoa;
 * - registrar_relatorio (modelo; todos, e a reserva de quem tem formulário quando ele não aparece): 1ª chamada devolve a prévia e um token HMAC; a 2ª, com
 *   confirmar=true e o mesmo token, gera. Mudou um dado, precisa de prévia nova;
 * - meus_relatorios (só lê) e apagar_relatorio (apaga um relatório da própria conta; o link deixa de funcionar).
 */
import { randomUUID } from "node:crypto";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { createServiceClient } from "@m2-real/db/server";
import { z } from "zod";
import { COPY_FORMULARIO } from "@/lib/copy-formulario";
import type { RespostaSalvar } from "@/lib/formularios";
import type { ContextoMcp } from "./contexto";
import { conferirTokenDePrevia, emitirTokenDePrevia, segredoDaPrevia } from "./previa";
import {
  apagarRelatorio, codigoDaPrevia, ENTRADA_FORMULARIO, ErroRelatorio, CAMPOS_RELATORIO, gerarRelatorio, MENSAGENS_RELATORIO, meusRelatorios, montarFormularioRelatorio, previaRelatorio, validarRelatorio,
} from "./relatorio";
import { FORMULARIO_URI, registrarRecursoDoFormulario } from "./ui";

/** Nomes das ferramentas do relatório (o teste de tools/list confere). */
export const FERRAMENTAS_RELATORIO = {
  sim: ["abrir_formulario_relatorio", "salvar_relatorio", "registrar_relatorio", "meus_relatorios", "apagar_relatorio"],
  nao: ["registrar_relatorio", "meus_relatorios", "apagar_relatorio"],
} as const;

type Resultado = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

/** Resultado da ferramenta: texto para o modelo e estrutura para o formulário. */
const resposta = (estruturado: Record<string, unknown>, texto: string, isError = false): Resultado =>
  ({ content: [{ type: "text", text: texto }], structuredContent: estruturado, ...(isError ? { isError } : {}) });

/** Erro de domínio vira mensagem para a pessoa; erro interno vira a genérica (o detalhe fica no log). */
function comoErro(e: unknown): RespostaSalvar & { ok: false } {
  if (e instanceof ErroRelatorio) return { ok: false, erros: [{ campo: e.campo, mensagem: e.message }] };
  console.error("erro_relatorio_mcp", (e as Error).message);
  return { ok: false, erros: [{ campo: null, mensagem: COPY_FORMULARIO.inesperado }] };
}

/** RespostaSalvar → resultado da ferramenta (texto para o modelo, estrutura para o formulário). */
function comoResultado(r: RespostaSalvar): Resultado {
  if (r.ok) return resposta(r as unknown as Record<string, unknown>, `${r.resumo}${r.link ? ` Link: ${r.link.url}` : ""}`);
  return resposta(r as unknown as Record<string, unknown>, r.erros.map((x) => x.mensagem).join(" "), true);
}

/**
 * Valida e gera, convertendo erros em resposta para a pessoa (regra 11.29).
 * Recebe: conta, argumentos, contexto e, opcional, o código fixo da prévia confirmada. Devolve: RespostaSalvar.
 */
async function gerarComTratamento(clienteId: string, args: unknown, ctx: ContextoMcp, codigo?: string): Promise<RespostaSalvar> {
  const v = validarRelatorio(args);
  if (!v.ok) return { ok: false, erros: v.erros };
  try {
    return await gerarRelatorio(createServiceClient(), clienteId, v.dados, ctx, codigo);
  } catch (e) {
    return comoErro(e);
  }
}

/**
 * Registra as ferramentas do relatório no servidor desta requisição. Recebe: o servidor e o contexto (conta e modo de UI).
 * Devolve: nada (sem conta, não registra nada).
 */
export function registrarFerramentasDoRelatorio(server: McpServer, ctx: ContextoMcp): void {
  // O HTML do formulário é lido em qualquer request: o host que desenha o formulário pode pedir o recurso num request
  // que não anuncia a extensão de UI (ou com o modo guardado no token trocado por outra sessão). Ler o HTML não dá
  // acesso a nada; quem grava é salvar_relatorio, que segue dependendo da conta.
  registrarRecursoDoFormulario(server);
  const clienteId = ctx.clienteId;
  if (!clienteId) return;
  // 11.30: no ChatGPT, o campo da lista de espera do Premium não é anunciado.
  const camposRelatorio = ctx.semVenda ? CAMPOS_RELATORIO.omit({ quer_premium: true }) : CAMPOS_RELATORIO;
  const escrita = (title: string, destrutiva = false) => ({ title, readOnlyHint: false, destructiveHint: destrutiva, idempotentHint: false, openWorldHint: false });

  if (ctx.ui === "sim") {
    registerAppTool(server, "abrir_formulario_relatorio", {
      title: "Relatório do imóvel",
      description: "Abre um formulário para gerar o relatório do imóvel, para a própria pessoa (quem compra ou investe) ou para o corretor enviar ao cliente (link com preço provável, faixa, vendas registradas, história do prédio e o que há em volta). Use depois de buscar_predio. Preencha o que a pessoa já disse; ela confere, desmarca os capítulos que não quer (todos vêm marcados) e clica em Gerar relatório. Não grava nada sozinho.",
      inputSchema: ENTRADA_FORMULARIO,
      annotations: { title: "Relatório do imóvel", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: FORMULARIO_URI, visibility: ["model"] } },
    }, async (args: z.output<typeof ENTRADA_FORMULARIO>) => {
      try {
        const formulario = await montarFormularioRelatorio(createServiceClient(), clienteId, args, randomUUID());
        return resposta(formulario as unknown as Record<string, unknown>, MENSAGENS_RELATORIO.formularioAberto);
      } catch (e) {
        const r = comoErro(e);
        return resposta(r as unknown as Record<string, unknown>, r.erros.map((x) => x.mensagem).join(" "), true);
      }
    });
    // Entrada aberta: quem valida é validarRelatorio, que devolve o erro por campo para o formulário marcar.
    const aberta = z.object(Object.fromEntries(Object.keys(camposRelatorio.shape).map((k) => [k, z.unknown().optional().describe(k)])));
    registerAppTool(server, "salvar_relatorio", {
      title: "Gerar o relatório",
      description: "Chamada pelo formulário do relatório quando a pessoa clica em Gerar relatório.",
      inputSchema: aberta,
      annotations: escrita("Gerar o relatório"),
      _meta: { ui: { resourceUri: FORMULARIO_URI, visibility: ["app"] } },
    }, async (args: Record<string, unknown>) => comoResultado(await gerarComTratamento(clienteId, args, ctx)));
  }
  // A prévia no chat vale para todos, inclusive para quem anuncia formulário: o Claude às vezes não desenha o
  // formulário (não pede o HTML ao servidor) e, sem esta ferramenta, a pessoa ficava sem como gerar o relatório.
  {
    const entrada = camposRelatorio.extend({
      confirmar: z.boolean().optional().describe("true só depois de mostrar a prévia à pessoa e ela concordar"),
      token_previa: z.string().optional().describe("o token devolvido pela prévia"),
    });
    server.registerTool("registrar_relatorio", {
      title: "Relatório do imóvel",
      description: "Gera o relatório do imóvel, para a própria pessoa (quem compra ou investe) ou para o corretor enviar ao cliente (link com preço provável, faixa, vendas registradas, história do prédio e o que há em volta). Duas chamadas: a primeira, sem confirmar, devolve a prévia e um token_previa (nada é gravado); mostre a prévia e, se a pessoa concordar, chame de novo com os mesmos dados, confirmar=true e o token. Quem assina é opcional: se a pessoa for corretor, pergunte o nome, o CRECI e o telefone dela; se o relatório for para ela mesma, deixe em branco. Não invente. Todos os capítulos vão por padrão (vendas do prédio, o prédio, quem mora perto, escolas e comércio, ocorrências da SSP-SP); antes de confirmar, pergunte se ela quer tirar algum, em especial as ocorrências.",
      inputSchema: entrada,
      annotations: escrita("Relatório do imóvel"),
    }, async (args: z.output<typeof entrada>) => {
      const { confirmar, token_previa, ...resto } = args;
      const v = validarRelatorio(resto);
      if (!v.ok) return resposta({ ok: false, erros: v.erros }, v.erros.map((x) => x.mensagem).join(" "), true);
      const sub = ctx.tokenId!;
      const segredo = segredoDaPrevia();
      if (!confirmar) {
        return resposta({ ok: true, previa: previaRelatorio(v.dados), token_previa: emitirTokenDePrevia(segredo, sub, "registrar_relatorio", v.dados) }, MENSAGENS_RELATORIO.previaPronta);
      }
      if (conferirTokenDePrevia(segredo, sub, "registrar_relatorio", v.dados, token_previa) !== "ok") {
        return resposta({ ok: false, erros: [{ campo: null, mensagem: MENSAGENS_RELATORIO.previaInvalida }] }, MENSAGENS_RELATORIO.previaInvalida, true);
      }
      // O código sai do token: confirmar de novo a mesma prévia devolve o mesmo relatório (regra 11.29).
      const r = await gerarComTratamento(clienteId, resto, ctx, codigoDaPrevia(segredo, token_previa!));
      if (!r.ok) return comoResultado(r);
      const { texto_whatsapp } = r as { texto_whatsapp?: string };
      return resposta(r as unknown as Record<string, unknown>, `${r.resumo} Link: ${r.link?.url}${texto_whatsapp ? `\nTexto para WhatsApp: ${texto_whatsapp}` : ""}`);
    });
  }

  server.registerTool("meus_relatorios", {
    title: "Meus relatórios",
    description: "Lista os últimos relatórios do imóvel gerados nesta conta, com o link de cada um e a cota do mês.",
    inputSchema: z.object({}),
    annotations: { title: "Meus relatórios", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async () => {
    try {
      const r = await meusRelatorios(createServiceClient(), clienteId);
      return resposta(r, JSON.stringify(r, null, 2));
    } catch (e) {
      const r = comoErro(e);
      return resposta(r as unknown as Record<string, unknown>, r.erros[0]!.mensagem, true);
    }
  });

  const apagar = z.object({ codigo: z.string().min(1).max(300).describe("Código ou link do relatório (de meus_relatorios)") });
  server.registerTool("apagar_relatorio", {
    title: "Apagar relatório",
    description: "Apaga um relatório desta conta: o link deixa de funcionar. Confirme com a pessoa antes. Apagar não devolve a cota do mês.",
    inputSchema: apagar,
    annotations: { ...escrita("Apagar relatório", true), idempotentHint: true },
  }, async (args: z.output<typeof apagar>) => {
    try {
      const mensagem = await apagarRelatorio(createServiceClient(), clienteId, args.codigo);
      return resposta({ ok: true, mensagem }, mensagem);
    } catch (e) {
      const r = comoErro(e);
      return resposta(r as unknown as Record<string, unknown>, r.erros[0]!.mensagem, true);
    }
  });
}
