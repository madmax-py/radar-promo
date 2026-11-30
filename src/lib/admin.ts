/** Dados do painel de admin: contas e uso em relação aos limites dos planos grátis. */
import { query, um } from "./db";

/** Tamanho máximo do banco no plano grátis do Supabase. Dá para trocar com LIMITE_BANCO_MB. */
const LIMITE_BANCO_MB = Number(process.env.LIMITE_BANCO_MB) || 500;
const TABELAS = ["ofertas", "canais", "usuarios", "sessoes", "dados_usuario"];
const DIAS_RITMO = 14;

export interface UsuarioAdmin {
  id: number;
  nome: string;
  email: string;
  admin: boolean;
  criado_em: string;
  ultima_visita: string | null;
  sessoes: number;
  itens_pc: number;
  alertas_ativos: boolean;
  canais: number;
}

export async function listarUsuarios(): Promise<UsuarioAdmin[]> {
  return query<UsuarioAdmin>(
    `SELECT u.id, u.nome, u.email, u.admin, u.criado_em,
            GREATEST(d.ultima_visita, (SELECT MAX(s.criado_em) FROM sessoes s WHERE s.usuario_id = u.id)) AS ultima_visita,
            (SELECT COUNT(*) FROM sessoes s WHERE s.usuario_id = u.id AND s.expira_em > now())::int AS sessoes,
            COALESCE(jsonb_array_length(d.meu_pc), 0)::int AS itens_pc,
            COALESCE(d.alertas->>'ativo' = 'true', false) AS alertas_ativos,
            (SELECT COUNT(*) FROM canais c WHERE c.criado_por = u.id)::int AS canais
     FROM usuarios u LEFT JOIN dados_usuario d ON d.usuario_id = u.id
     ORDER BY u.criado_em`,
  );
}

export async function limites() {
  const banco = await um<{ bytes: number; conexoes: number; max_conexoes: number }>(
    `SELECT pg_database_size(current_database()) AS bytes,
            (SELECT COUNT(*) FROM pg_stat_activity WHERE datname = current_database())::int AS conexoes,
            current_setting('max_connections')::int AS max_conexoes`,
  );
  const tamanhos = await query<{ nome: string; bytes: number }>(
    "SELECT t AS nome, pg_total_relation_size(t::regclass) AS bytes FROM unnest($1::text[]) t ORDER BY 2 DESC",
    [TABELAS],
  );
  const contagens = await um<Record<string, number>>(
    `SELECT ${TABELAS.map((t) => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(", ")}`,
  );
  // posts novos por dia (pela data da mensagem): é o ritmo em que a tabela de ofertas cresce
  const ritmo = await um<{ por_dia: number }>(
    `SELECT COUNT(*)::float / ${DIAS_RITMO} AS por_dia FROM ofertas WHERE data >= now() - interval '${DIAS_RITMO} days'`,
  );
  const coletor = await um<{ ultima: string | null; minutos: number | null; ativos: number; com_erro: string[] | null }>(
    `SELECT MAX(ultima_coleta) FILTER (WHERE ativo) AS ultima,
            EXTRACT(EPOCH FROM now() - MAX(ultima_coleta) FILTER (WHERE ativo))::float / 60 AS minutos,
            COUNT(*) FILTER (WHERE ativo)::int AS ativos,
            array_agg(nome ORDER BY nome) FILTER (WHERE ativo AND ultimo_erro IS NOT NULL) AS com_erro
     FROM canais`,
  );

  const limite = LIMITE_BANCO_MB * 1024 * 1024;
  const usado = banco?.bytes ?? 0;
  const ofertas = contagens?.ofertas ?? 0;
  const bytesOferta = ofertas ? (tamanhos.find((t) => t.nome === "ofertas")?.bytes ?? 0) / ofertas : 0;
  const crescimentoDia = (ritmo?.por_dia ?? 0) * bytesOferta;
  return {
    banco: {
      usado,
      limite,
      crescimento_dia: Math.round(crescimentoDia),
      dias_restantes: crescimentoDia > 0 ? Math.max(0, Math.floor((limite - usado) / crescimentoDia)) : null,
      ofertas_dia: Math.round(ritmo?.por_dia ?? 0),
    },
    tabelas: tamanhos.map((t) => ({ ...t, linhas: contagens?.[t.nome] ?? 0 })),
    conexoes: { abertas: banco?.conexoes ?? 0, max: banco?.max_conexoes ?? 0 },
    coletor: { ultima: coletor?.ultima ?? null, minutos: coletor?.minutos ?? null, ativos: coletor?.ativos ?? 0, com_erro: coletor?.com_erro ?? [] },
    // o Vercel informa o repositório do deploy; serve para o link da aba Actions
    repo: process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG
      ? `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}` : null,
  };
}

export type Limites = Awaited<ReturnType<typeof limites>>;
