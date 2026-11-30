import { comLogin, lerJson } from "@/lib/api";
import { lojaValida, testarCanal } from "@/lib/canais";

/** Prévia do canal antes de adicionar: abre t.me/s/<canal> e mostra as ofertas que o parser entendeu. */
export const POST = comLogin(async (req) => {
  const body = await lerJson<{ entrada: string; loja_padrao: string }>(req);
  return Response.json(await testarCanal(String(body.entrada ?? ""), lojaValida(body.loja_padrao)));
}, { limite: [20, 600] }); // abre o Telegram a cada chamada
