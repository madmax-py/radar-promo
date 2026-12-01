import { aberto } from "@/lib/api";
import { buscarOfertas, buscarPaginaOfertas } from "@/lib/ofertas";

/** Lista de ofertas; com `pagina`, devolve só aquela página e o total ({ ofertas, total, pagina, paginas }). */
export const GET = aberto(async (req) => {
  const a = new URL(req.url).searchParams;
  return Response.json(a.has("pagina") ? await buscarPaginaOfertas(a) : await buscarOfertas(a));
}, { limite: [60, 60] });
