import { comLogin } from "@/lib/api";
import { buscarOfertas } from "@/lib/ofertas";

export const GET = comLogin(async (req) => {
  return Response.json(await buscarOfertas(new URL(req.url).searchParams));
});
