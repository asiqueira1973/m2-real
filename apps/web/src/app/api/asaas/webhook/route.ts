/**
 * Webhook do Asaas (regra 11.30; épico 8.27): POST /api/asaas/webhook.
 * Recebe: o aviso do Asaas, com o token no cabeçalho asaas-access-token (ASAAS_WEBHOOK_TOKEN), conferido em tempo
 * constante. Devolve: 401 com token errado (o log diz só o motivo); 200 quando gravou (o mesmo evento repetido também recebe 200, sem
 * efeito); 500 se o banco falhou, para o Asaas mandar de novo. Corpo que não é evento recebe 200 e é ignorado,
 * para não travar a fila do Asaas. O log tem só o id, o tipo e o resultado (nada do pagador).
 */
import { createServiceClient } from "@m2-real/db/server";
import { NextResponse } from "next/server";
import { lerEvento, motivoDaRecusa } from "@/server/assinatura/asaas";
import { aplicarEvento } from "@/server/assinatura/premium";

export async function POST(req: Request) {
  const recusa = motivoDaRecusa(req.headers.get("asaas-access-token"), process.env.ASAAS_WEBHOOK_TOKEN);
  if (recusa) {
    console.warn("asaas_webhook_recusado", recusa);
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ ok: true, resultado: "ignorado" });
  }
  const ev = lerEvento(corpo);
  if (!ev) return NextResponse.json({ ok: true, resultado: "ignorado" });
  try {
    const resultado = await aplicarEvento(createServiceClient(), ev);
    // Para conferir no sandbox quais blocos o evento trouxe (só os nomes das chaves, sem valores).
    const blocos = Object.keys(corpo as Record<string, unknown>).filter((k) => !["id", "event", "dateCreated", "account"].includes(k));
    console.log("asaas_evento", ev.tipo, ev.id, resultado, blocos.join(","));
    return NextResponse.json({ ok: true, resultado });
  } catch (e) {
    console.error("asaas_evento_falhou", ev.tipo, ev.id, (e as Error).message);
    return NextResponse.json({ erro: "falha" }, { status: 500 });
  }
}
