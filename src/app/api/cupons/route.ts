import { aberto } from "@/lib/api";
import { buscarCupons } from "@/lib/cupons";

export const GET = aberto(async (req) => {
  return Response.json(await buscarCupons(new URL(req.url).searchParams));
}, { limite: [60, 60] });
