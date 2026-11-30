import { aberto, lerJson } from "@/lib/api";
import { resumoSpecs, verificar } from "@/lib/compat";
import { lerPc } from "@/lib/ofertas";

export const POST = aberto(async (req) => {
  const itens = lerPc((await lerJson<{ itens: unknown }>(req)).itens);
  return Response.json({ resultado: verificar(itens), specs: itens.map((i) => resumoSpecs(i.titulo, i.categoria)) });
}, { limite: [60, 60] });
