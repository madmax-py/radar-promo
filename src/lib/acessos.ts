/**
 * Registro de acessos para o painel de admin. Uma linha por dia + IP + conta (0 = visitante), com contadores.
 * A gravação roda depois de a resposta sair (after), então não atrasa o site; se falhar, só vai para o log.
 */
import { after } from "next/server";
import { query, um } from "./db";

/** Quantos dias de acessos ficam guardados. */
export const DIAS_ACESSOS = 90;
const FUSO = "America/Sao_Paulo";

/** IP de quem chamou. No Vercel vem em x-vercel-forwarded-for / x-real-ip; fora dele, no x-forwarded-for. */
export function ipDe(req: Request): string {
  const h = req.headers;
  const bruto = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for") ?? "";
  return bruto.split(",")[0].trim().slice(0, 64) || "local";
}

/** /api/canais/12/coletar → /api/canais/:id/coletar */
export const rotaDe = (req: Request) => new URL(req.url).pathname.replace(/\/\d+(?=\/|$)/g, "/:id").slice(0, 80);

const cabecalho = (req: Request, nome: string) => {
  const v = req.headers.get(nome);
  if (!v) return null;
  try {
    return decodeURIComponent(v).slice(0, 80); // o Vercel manda a cidade codificada (S%C3%A3o%20Paulo)
  } catch {
    return v.slice(0, 80);
  }
};

/** Coisas que só a rota sabe (a visita e o site de origem vêm do próprio navegador, no POST /api/acesso). */
const notas = new WeakMap<Request, { visita?: boolean; origem?: string | null }>();
export function anotar(req: Request, n: { visita?: boolean; origem?: string | null }) {
  notas.set(req, { ...notas.get(req), ...n });
}

export function registrarAcesso(req: Request, usuarioId: number | null, bloqueado = false) {
  const ip = ipDe(req);
  const rota = rotaDe(req);
  const ua = req.headers.get("user-agent")?.slice(0, 300) ?? null;
  const pais = cabecalho(req, "x-vercel-ip-country");
  const regiao = cabecalho(req, "x-vercel-ip-country-region");
  const cidade = cabecalho(req, "x-vercel-ip-city");
  after(async () => {
    const n = notas.get(req) ?? {};
    await query(
      `INSERT INTO acessos AS a (dia, ip, usuario_id, visitas, requisicoes, bloqueios, rotas, user_agent, pais, regiao, cidade, origem)
       VALUES ((now() AT TIME ZONE '${FUSO}')::date, $1, $2, $3, 1, $4, jsonb_build_object($5::text, 1), $6, $7, $8, $9, $10)
       ON CONFLICT (dia, ip, usuario_id) DO UPDATE SET
         ultimo = now(),
         visitas = a.visitas + EXCLUDED.visitas,
         requisicoes = a.requisicoes + 1,
         bloqueios = a.bloqueios + EXCLUDED.bloqueios,
         rotas = a.rotas || jsonb_build_object($5::text, COALESCE((a.rotas->>$5)::int, 0) + 1),
         user_agent = COALESCE(EXCLUDED.user_agent, a.user_agent),
         pais = COALESCE(EXCLUDED.pais, a.pais),
         regiao = COALESCE(EXCLUDED.regiao, a.regiao),
         cidade = COALESCE(EXCLUDED.cidade, a.cidade),
         origem = COALESCE(a.origem, EXCLUDED.origem)`,
      [ip, usuarioId ?? 0, n.visita ? 1 : 0, bloqueado ? 1 : 0, rota, ua, pais, regiao, cidade, n.origem ?? null],
    ).catch((e) => console.error("acessos:", e.message));
  });
}

// ------------------------------------------------------------ leitura (painel de admin)
export interface AcessoDia {
  dia: string;
  visitantes: number;
  contas: number;
  visitas: number;
  requisicoes: number;
  bloqueios: number;
}
export interface AcessoRecente {
  dia: string;
  ip: string;
  usuario_id: number;
  usuario_nome: string | null;
  primeiro: string;
  ultimo: string;
  visitas: number;
  requisicoes: number;
  bloqueios: number;
  rotas: Record<string, number>;
  user_agent: string | null;
  pais: string | null;
  regiao: string | null;
  cidade: string | null;
  origem: string | null;
}
export interface Contagem30 {
  v: string;
  ips: number;
  visitas: number;
}
export type ResumoAcessos =
  | { ok: true; hoje: string; semana: Omit<AcessoDia, "dia">; dias: AcessoDia[]; recentes: AcessoRecente[]; origens: Contagem30[]; paises: Contagem30[] }
  | { ok: false; erro: string };

export async function resumoAcessos(): Promise<ResumoAcessos> {
  try {
    await query(`DELETE FROM acessos WHERE dia < (now() AT TIME ZONE '${FUSO}')::date - ${DIAS_ACESSOS}`); // faxina
    const totais = `COUNT(DISTINCT ip)::int AS visitantes, COUNT(DISTINCT usuario_id) FILTER (WHERE usuario_id > 0)::int AS contas,
      COALESCE(SUM(visitas), 0)::int AS visitas, COALESCE(SUM(requisicoes), 0)::int AS requisicoes,
      COALESCE(SUM(bloqueios), 0)::int AS bloqueios`;
    const [hoje, semana, dias, recentes, origens, paises] = await Promise.all([
      um<{ hoje: string }>(`SELECT to_char((now() AT TIME ZONE '${FUSO}')::date, 'YYYY-MM-DD') AS hoje`),
      um<Omit<AcessoDia, "dia">>(`SELECT ${totais} FROM acessos WHERE dia > (now() AT TIME ZONE '${FUSO}')::date - 7`),
      query<AcessoDia>(
        `SELECT to_char(dia, 'YYYY-MM-DD') AS dia, ${totais}
         FROM acessos WHERE dia > (now() AT TIME ZONE '${FUSO}')::date - 14 GROUP BY dia ORDER BY dia DESC`,
      ),
      query<AcessoRecente>(
        `SELECT to_char(a.dia, 'YYYY-MM-DD') AS dia, a.ip, a.usuario_id, u.nome AS usuario_nome, a.primeiro, a.ultimo,
                a.visitas, a.requisicoes, a.bloqueios, a.rotas, a.user_agent, a.pais, a.regiao, a.cidade, a.origem
         FROM acessos a LEFT JOIN usuarios u ON u.id = a.usuario_id
         ORDER BY a.ultimo DESC LIMIT 60`,
      ),
      query<Contagem30>(
        `SELECT origem AS v, COUNT(DISTINCT ip)::int AS ips, SUM(visitas)::int AS visitas FROM acessos
         WHERE origem IS NOT NULL AND dia > (now() AT TIME ZONE '${FUSO}')::date - 30
         GROUP BY origem ORDER BY ips DESC, visitas DESC LIMIT 8`,
      ),
      query<Contagem30>(
        `SELECT pais AS v, COUNT(DISTINCT ip)::int AS ips, SUM(visitas)::int AS visitas FROM acessos
         WHERE pais IS NOT NULL AND dia > (now() AT TIME ZONE '${FUSO}')::date - 30
         GROUP BY pais ORDER BY ips DESC LIMIT 8`,
      ),
    ]);
    return {
      ok: true,
      hoje: hoje!.hoje,
      semana: semana ?? { visitantes: 0, contas: 0, visitas: 0, requisicoes: 0, bloqueios: 0 },
      dias, recentes, origens, paises,
    };
  } catch (e) {
    const msg = (e as Error).message ?? "";
    return {
      ok: false,
      erro: /acessos.*does not exist|relation "acessos"/.test(msg)
        ? "A tabela de acessos ainda não existe no banco. Rode npm run db:migrar."
        : "Não consegui ler os acessos: " + msg,
    };
  }
}
