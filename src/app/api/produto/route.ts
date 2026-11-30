import { aberto, erro, lerJson } from "@/lib/api";
import { detalheProduto, lerPc } from "@/lib/ofertas";

/** Detalhes de uma oferta para o modal do produto. POST porque leva a lista do Meu PC junto. */
export const POST = aberto(async (req) => {
  const body = await lerJson<{ canal: string; msg_id: number; pc: unknown }>(req);
  const msgId = Number(body.msg_id);
  if (typeof body.canal !== "string" || !Number.isInteger(msgId)) return erro("Oferta inválida.");
  const d = await detalheProduto(body.canal, msgId, lerPc(body.pc));
  return d ? Response.json({ ok: true, ...d }) : erro("Essa oferta não existe mais.", 404);
}, { limite: [40, 60] });
