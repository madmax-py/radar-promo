import { comLogin, erro, lerJson } from "@/lib/api";
import { lojaValida, podeEditar } from "@/lib/canais";
import { pool, query, um } from "@/lib/db";

type Ctx = RouteContext<"/api/canais/[id]">;

async function carregar(ctx: Ctx) {
  const id = parseInt((await ctx.params).id, 10);
  if (!Number.isFinite(id)) return null;
  return um<{ id: number; username: string; criado_por: number | null }>(
    "SELECT id, username, criado_por FROM canais WHERE id=$1",
    [id],
  );
}

/** Renomeia, troca a loja padrão ou liga/desliga a coleta. */
export const PATCH = comLogin<Ctx>(async (req, u, ctx) => {
  const c = await carregar(ctx);
  if (!c) return erro("Canal não encontrado.", 404);
  if (!podeEditar(u, c))
    return erro("Só quem adicionou o canal (ou o admin) pode mudar ele.", 403);
  const body = await lerJson<{
    nome: string;
    loja_padrao: string | null;
    ativo: boolean;
  }>(req);
  const sets: string[] = [];
  const params: unknown[] = [c.id];
  if (typeof body.nome === "string" && body.nome.trim()) {
    params.push(body.nome.trim().slice(0, 80));
    sets.push(`nome=$${params.length}`);
  }
  if ("loja_padrao" in body) {
    params.push(lojaValida(body.loja_padrao));
    sets.push(`loja_padrao=$${params.length}`);
  }
  if (typeof body.ativo === "boolean") {
    params.push(body.ativo);
    sets.push(`ativo=$${params.length}`);
  }
  if (sets.length)
    await query(`UPDATE canais SET ${sets.join(", ")} WHERE id=$1`, params);
  return Response.json({ ok: true });
});

/** Remove o canal. Com ?ofertas=1 apaga também as ofertas que vieram dele. */
export const DELETE = comLogin<Ctx>(async (req, u, ctx) => {
  const c = await carregar(ctx);
  if (!c) return erro("Canal não encontrado.", 404);
  if (!podeEditar(u, c))
    return erro(
      "Só quem adicionou o canal (ou o admin) pode remover ele.",
      403,
    );
  const comOfertas = new URL(req.url).searchParams.get("ofertas") === "1";
  const cli = await pool().connect();
  let apagadas = 0;
  try {
    await cli.query("BEGIN");
    if (comOfertas) {
      apagadas =
        (await cli.query("DELETE FROM ofertas WHERE canal=$1", [c.username]))
          .rowCount ?? 0;
      // o resumo das ofertas que já passaram do prazo também é "histórico de preço" desse canal
      await cli.query("DELETE FROM historico_precos WHERE canal=$1", [c.username]);
    }
    await cli.query("DELETE FROM canais WHERE id=$1", [c.id]);
    await cli.query("COMMIT");
  } catch (x) {
    await cli.query("ROLLBACK");
    throw x;
  } finally {
    cli.release();
  }
  return Response.json({ ok: true, ofertas_apagadas: apagadas });
});
