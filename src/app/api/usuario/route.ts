import { comLogin, erro, lerJson } from "@/lib/api";
import { query, um } from "@/lib/db";

/** Meu PC, alertas, preferências e a última visita da conta. */
export const GET = comLogin(async (_req, u) => {
  const d = await um("SELECT meu_pc, alertas, prefs, ultima_visita FROM dados_usuario WHERE usuario_id=$1", [u.id]);
  return Response.json(d ?? { meu_pc: [], alertas: null, prefs: {}, ultima_visita: null });
});

const LIMITE_BYTES = 200_000;

/** Atualiza só os campos enviados. */
export const PUT = comLogin(async (req, u) => {
  const body = await lerJson<{ meu_pc: unknown; alertas: unknown; prefs: unknown }>(req);
  const sets: string[] = [];
  const params: unknown[] = [u.id];
  for (const campo of ["meu_pc", "alertas", "prefs"] as const) {
    if (!(campo in body)) continue;
    const v = body[campo];
    if (campo === "meu_pc" && !Array.isArray(v)) return erro("meu_pc precisa ser uma lista.");
    if (campo !== "meu_pc" && (v === null || typeof v !== "object" || Array.isArray(v))) return erro(`${campo} inválido.`);
    const json = JSON.stringify(v);
    if (json.length > LIMITE_BYTES) return erro("Dados grandes demais.", 413);
    params.push(json);
    sets.push(`${campo}=$${params.length}::jsonb`);
  }
  if (!sets.length) return Response.json({ ok: true });
  await query("INSERT INTO dados_usuario (usuario_id) VALUES ($1) ON CONFLICT (usuario_id) DO NOTHING", [u.id]);
  await query(`UPDATE dados_usuario SET ${sets.join(", ")}, atualizado_em=now() WHERE usuario_id=$1`, params);
  return Response.json({ ok: true });
});
