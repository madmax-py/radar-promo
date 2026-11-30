import { comAdmin } from "@/lib/api";
import { limites, listarUsuarios } from "@/lib/admin";
import { resumoAcessos } from "@/lib/acessos";

/** Tudo o que o painel de admin mostra. */
export const GET = comAdmin(async () => {
  const [usuarios, uso, acessos] = await Promise.all([listarUsuarios(), limites(), resumoAcessos()]);
  return Response.json({ usuarios, limites: uso, acessos });
});
