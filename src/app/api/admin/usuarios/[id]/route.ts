import { comAdmin, erro, lerJson } from "@/lib/api";
import { query, um } from "@/lib/db";

type Ctx = RouteContext<"/api/admin/usuarios/[id]">;

async function alvo(ctx: Ctx) {
  const id = parseInt((await ctx.params).id, 10);
  return Number.isFinite(id) ? um<{ id: number; nome: string }>("SELECT id, nome FROM usuarios WHERE id=$1", [id]) : null;
}

/** Dá ou tira o admin ({ admin: boolean }) ou derruba as sessões da conta ({ encerrar_sessoes: true }). */
export const PATCH = comAdmin<Ctx>(async (req, eu, ctx) => {
  const u = await alvo(ctx);
  if (!u) return erro("Conta não encontrada.", 404);
  const body = await lerJson<{ admin: boolean; encerrar_sessoes: boolean }>(req);
  if (typeof body.admin === "boolean") {
    if (u.id === eu.id) return erro("Você não pode mudar o seu próprio acesso de admin.");
    await query("UPDATE usuarios SET admin=$2 WHERE id=$1", [u.id, body.admin]);
  }
  if (body.encerrar_sessoes) {
    if (u.id === eu.id) return erro("Para encerrar a sua sessão, use o botão Sair.");
    await query("DELETE FROM sessoes WHERE usuario_id=$1", [u.id]);
  }
  return Response.json({ ok: true });
});

/** Exclui a conta. Sessões e dados vão junto; os canais que ela adicionou ficam, sem dono. */
export const DELETE = comAdmin<Ctx>(async (_req, eu, ctx) => {
  const u = await alvo(ctx);
  if (!u) return erro("Conta não encontrada.", 404);
  if (u.id === eu.id) return erro("Você não pode excluir a sua própria conta por aqui.");
  await query("DELETE FROM usuarios WHERE id=$1", [u.id]);
  return Response.json({ ok: true });
});
