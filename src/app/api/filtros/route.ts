import { aberto } from "@/lib/api";
import { buscarFiltros } from "@/lib/ofertas";

export const GET = aberto(async () => Response.json(await buscarFiltros()), { limite: [20, 60] });
