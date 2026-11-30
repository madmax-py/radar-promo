import { aberto, lerJson } from "@/lib/api";
import { query } from "@/lib/db";

/** Foto mais recente de cada título (para peças do Meu PC salvas sem imagem). */
export const POST = aberto(async (req) => {
  const bruto = (await lerJson<{ titulos: unknown }>(req)).titulos;
  const titulos = (Array.isArray(bruto) ? bruto : []).slice(0, 30).map(String);
  if (!titulos.length) return Response.json({});
  const linhas = await query<{ titulo: string; imagem: string }>(
    `SELECT DISTINCT ON (titulo) titulo, imagem FROM ofertas
     WHERE titulo = ANY($1) AND imagem IS NOT NULL ORDER BY titulo, data DESC`,
    [titulos],
  );
  return Response.json(Object.fromEntries(linhas.map((l) => [l.titulo, l.imagem])));
}, { limite: [20, 60] });
