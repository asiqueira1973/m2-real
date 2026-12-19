// Épico 8.27 (regra 11.30): o webhook do Asaas confere o token, aplica o evento e pede reenvio só quando o banco falha.
import { beforeEach, describe, expect, it, vi } from "vitest";

const aplicar = vi.fn();
vi.mock("@m2-real/db/server", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/server/assinatura/premium", () => ({ aplicarEvento: (...a: unknown[]) => aplicar(...a) }));
const { POST } = await import("./route");

const TOKEN = "token-do-webhook-123456";
const pedido = (corpo: unknown, token: string | null = TOKEN) => new Request("http://x/api/asaas/webhook", {
  method: "POST", headers: { "content-type": "application/json", ...(token ? { "asaas-access-token": token } : {}) },
  body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
});

beforeEach(() => {
  process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
  aplicar.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/asaas/webhook", () => {
  it("token errado ou ausente → 401, sem tocar no banco", async () => {
    expect((await POST(pedido({ id: "e", event: "X" }, "outro-token-qualquer"))).status).toBe(401);
    expect((await POST(pedido({ id: "e", event: "X" }, null))).status).toBe(401);
    expect(aplicar).not.toHaveBeenCalled();
  });
  it("evento válido → aplicado e 200", async () => {
    aplicar.mockResolvedValue("aplicado");
    const r = await POST(pedido({ id: "evt_1", event: "PAYMENT_CONFIRMED", payment: { subscription: "sub_1", dueDate: "2027-01-19" } }));
    expect([r.status, (await r.json()).resultado]).toEqual([200, "aplicado"]);
    expect(aplicar.mock.calls[0]![1]).toMatchObject({ id: "evt_1", assinaturaAsaasId: "sub_1" });
  });
  it("corpo que não é evento → 200 ignorado (não trava a fila do Asaas)", async () => {
    expect((await (await POST(pedido("não é json"))).json()).resultado).toBe("ignorado");
    expect((await (await POST(pedido({ nada: 1 }))).json()).resultado).toBe("ignorado");
    expect(aplicar).not.toHaveBeenCalled();
  });
  it("banco falhou → 500, para o Asaas mandar de novo", async () => {
    aplicar.mockRejectedValue(new Error("timeout"));
    expect((await POST(pedido({ id: "evt_1", event: "PAYMENT_CONFIRMED" }))).status).toBe(500);
  });
});
