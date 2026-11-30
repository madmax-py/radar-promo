import { comAdmin } from "@/lib/api";
import { limites, listarUsuarios } from "@/lib/admin";

/** Tudo o que o painel de admin mostra. */
export const GET = comAdmin(async () => {
  const [usuarios, uso] = await Promise.all([listarUsuarios(), limites()]);
  return Response.json({ usuarios, limites: uso });
});
