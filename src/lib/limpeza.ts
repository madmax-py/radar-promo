/**
 * As ofertas ficam só PRAZO_OFERTAS_DIAS dias no banco (o que pesa é o texto do post, a imagem e os links).
 * Antes de apagar, o menor preço de cada produto por dia, canal e loja vai para historico_precos,
 * e o histórico de preço continua funcionando.
 */
import { um } from "./db";

/** Quantos dias as ofertas completas ficam guardadas. Dá para trocar com PRAZO_OFERTAS_DIAS. */
export const PRAZO_OFERTAS_DIAS = Math.max(1, Number(process.env.PRAZO_OFERTAS_DIAS) || 60);

/** Data a partir da qual um post é velho demais para entrar no banco. */
export const limiteOfertas = (agora = Date.now()) => new Date(agora - PRAZO_OFERTAS_DIAS * 86400_000);

/**
 * Resume e apaga as ofertas mais antigas que o prazo. Um comando só (resumo + apagar juntos),
 * então pode rodar quantas vezes quiser sem contar nada em dobro.
 */
export async function limparOfertasAntigas(dias = PRAZO_OFERTAS_DIAS): Promise<{ apagadas: number; resumos: number }> {
  const r = await um<{ apagadas: number; resumos: number }>(
    `WITH velhas AS (
       DELETE FROM ofertas WHERE data < now() - make_interval(days => $1)
       RETURNING chave, data, canal, loja, preco, titulo
     ), resumo AS (
       INSERT INTO historico_precos AS h (chave, dia, canal, loja, preco, vezes, titulo)
       SELECT chave, (data AT TIME ZONE 'America/Sao_Paulo')::date, canal, COALESCE(loja, ''), MIN(preco), COUNT(*), MAX(titulo)
       FROM velhas WHERE chave IS NOT NULL AND preco IS NOT NULL
       GROUP BY 1, 2, 3, 4
       ON CONFLICT (chave, dia, canal, loja) DO UPDATE SET
         preco = LEAST(h.preco, EXCLUDED.preco), vezes = h.vezes + EXCLUDED.vezes
       RETURNING 1
     )
     SELECT (SELECT COUNT(*) FROM velhas)::int AS apagadas, (SELECT COUNT(*) FROM resumo)::int AS resumos`,
    [dias],
  );
  return r ?? { apagadas: 0, resumos: 0 };
}
