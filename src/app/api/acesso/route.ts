import { aberto, lerJson } from "@/lib/api";
import { anotar } from "@/lib/acessos";

/**
 * O site chama uma vez ao abrir: conta a visita e guarda de onde a pessoa veio (document.referrer).
 * Só guarda origem de fora do próprio site, sem a query string (pode ter dados pessoais).
 */
export const POST = aberto(async (req) => {
  const { origem } = await lerJson<{ origem: string }>(req);
  let site: string | null = null;
  try {
    const u = new URL(String(origem ?? ""));
    const proprio = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (/^https?:$/.test(u.protocol) && u.host !== proprio) site = (u.host + (u.pathname === "/" ? "" : u.pathname)).slice(0, 200);
  } catch {
    // sem referrer (acesso direto, app, favorito)
  }
  anotar(req, { visita: true, origem: site });
  return Response.json({ ok: true });
}, { limite: [10, 60] });
