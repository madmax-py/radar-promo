import { aberto } from "@/lib/api";
import { query, um } from "@/lib/db";
import { HARDWARE } from "@/lib/ofertas";

const contar = (campo: "categoria" | "loja" | "canal") =>
  query<{ v: string; n: number }>(
    `SELECT ${campo} AS v, COUNT(*)::int AS n FROM ofertas WHERE ${campo} IS NOT NULL GROUP BY ${campo} ORDER BY n DESC`,
  );

export const GET = aberto(async () => {
  const [categoria, loja, canal, ultimo] = await Promise.all([
    contar("categoria"), contar("loja"), contar("canal"),
    um<{ max: Date | null }>("SELECT MAX(data) AS max FROM ofertas"),
  ]);
  return Response.json({ hardware: HARDWARE, categoria, loja, canal, ultima_oferta: ultimo?.max ?? null });
}, { limite: [20, 60] });
