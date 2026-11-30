import { aberto } from "@/lib/api";
import { buscarOfertas } from "@/lib/ofertas";

export const GET = aberto(async (req) => {
  return Response.json(await buscarOfertas(new URL(req.url).searchParams));
}, { limite: [60, 60] });
