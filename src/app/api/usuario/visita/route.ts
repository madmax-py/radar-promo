import { comLogin } from "@/lib/api";
import { query } from "@/lib/db";

/** Marca a saída da página (sendBeacon). "Novo" = chegou depois da última visita. */
export const POST = comLogin(async (_req, u) => {
  await query("UPDATE dados_usuario SET ultima_visita=now() WHERE usuario_id=$1", [u.id]);
  return Response.json({ ok: true });
});
