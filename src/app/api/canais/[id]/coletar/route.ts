import { comLogin, erro } from "@/lib/api";
import { coletarERegistrar, type Canal } from "@/lib/coletor";
import { um } from "@/lib/db";

type Ctx = RouteContext<"/api/canais/[id]/coletar">;

/** "Coletar agora": busca as últimas páginas do canal sem esperar o coletor. */
export const POST = comLogin<Ctx>(async (_req, _u, ctx) => {
  const id = parseInt((await ctx.params).id, 10);
  const c = await um<Canal & { recente: boolean }>(
    `SELECT id, username, nome, loja_padrao, ativo, ultima_coleta > now() - interval '1 minute' AS recente
     FROM canais WHERE id=$1`,
    [Number.isFinite(id) ? id : -1],
  );
  if (!c) return erro("Canal não encontrado.", 404);
  if (c.recente) return erro("Esse canal acabou de ser coletado. Espere um minuto.", 429);
  const r = await coletarERegistrar(c, 3);
  return r.erro ? erro(`Erro na coleta: ${r.erro}`, 502) : Response.json({ ok: true, novas: r.novas });
}, { limite: [10, 300] });
