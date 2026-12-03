import { comAdmin } from "@/lib/api";
import { acessosRecentes } from "@/lib/acessos";

/** Uma página de "Últimos acessos": ?pagina=2 */
export const GET = comAdmin(async (req) =>
  Response.json(await acessosRecentes(new URL(req.url).searchParams.get("pagina"))));
