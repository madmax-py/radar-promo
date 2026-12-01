import { aberto } from "@/lib/api";
import { responderOfertas } from "@/lib/ofertas";

/**
 * Lista de ofertas; com `pagina`, devolve só aquela página e o total ({ ofertas, total, pagina, paginas });
 * com `resumo`, as primeiras de cada categoria e a contagem de todas ({ ofertas, resumo }).
 */
export const GET = aberto(async (req) => {
  const a = new URL(req.url).searchParams;
  return Response.json(await responderOfertas(a));
}, { limite: [60, 60] });
