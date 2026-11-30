/**
 * Controle do coletor no GitHub Actions (workflow coletor.yml): ver as execuções, rodar agora e reativar.
 * Precisa de GITHUB_TOKEN (token fine-grained só deste repositório, com permissão "Actions: Read and write").
 * O repositório vem de GITHUB_REPO ("dono/nome") ou, no Vercel, das variáveis do deploy.
 */
const WORKFLOW = "coletor.yml";
const ATIVOS = ["queued", "in_progress", "waiting", "pending", "requested"];

export class ErroGithub extends Error {
  constructor(msg: string, public status = 502) {
    super(msg);
  }
}

export function repoGithub(): string | null {
  if (process.env.GITHUB_REPO) return process.env.GITHUB_REPO;
  const { VERCEL_GIT_REPO_OWNER: dono, VERCEL_GIT_REPO_SLUG: nome } = process.env;
  return dono && nome ? `${dono}/${nome}` : null;
}

function config() {
  const token = process.env.GITHUB_TOKEN;
  const repo = repoGithub();
  return token && repo ? { token, repo } : null;
}

export const githubConfigurado = () => config() !== null;

async function gh<T>(caminho: string, init: RequestInit = {}): Promise<T | null> {
  const c = config();
  if (!c) throw new ErroGithub("GITHUB_TOKEN não configurado.", 400);
  const r = await fetch(`https://api.github.com/repos/${c.repo}${caminho}`, {
    ...init,
    cache: "no-store",
    headers: { Authorization: `Bearer ${c.token}`, Accept: "application/vnd.github+json", "User-Agent": "radar-promo", ...init.headers },
  });
  if (r.ok) return r.status === 204 ? null : ((await r.json()) as T);
  const msg = ((await r.json().catch(() => null)) as { message?: string } | null)?.message ?? "";
  if (r.status === 401) throw new ErroGithub("O GitHub recusou o token: ele é inválido ou expirou. Gere outro e troque o GITHUB_TOKEN no Vercel.");
  if (r.status === 403) throw new ErroGithub(`O token não tem permissão de Actions em ${c.repo}. ${msg}`.trim());
  if (r.status === 404) throw new ErroGithub(`Não achei o workflow ${WORKFLOW} em ${c.repo} (ou o token não tem acesso a esse repositório).`);
  throw new ErroGithub(`O GitHub respondeu ${r.status}${msg ? `: ${msg}` : ""}.`);
}

interface RunGithub {
  id: number;
  status: string;
  conclusion: string | null;
  event: string;
  created_at: string;
  updated_at: string;
  run_started_at: string | null;
  html_url: string;
}

export async function estadoColetor() {
  const [wf, runs] = await Promise.all([
    gh<{ state: string; html_url: string }>(`/actions/workflows/${WORKFLOW}`),
    gh<{ workflow_runs: RunGithub[] }>(`/actions/workflows/${WORKFLOW}/runs?per_page=6`),
  ]);
  return {
    repo: config()!.repo,
    // "active" ou "disabled_inactivity" (60 dias sem commit) / "disabled_manually"
    estado: wf?.state ?? "desconhecido",
    url: wf?.html_url ?? null,
    execucoes: (runs?.workflow_runs ?? []).map((r) => {
      const ativa = ATIVOS.includes(r.status);
      return {
        id: r.id,
        status: r.status,
        conclusao: r.conclusion,
        ativa,
        manual: r.event === "workflow_dispatch",
        criada: r.created_at,
        segundos: !ativa && r.run_started_at
          ? Math.max(0, Math.round((new Date(r.updated_at).getTime() - new Date(r.run_started_at).getTime()) / 1000)) : null,
        url: r.html_url,
      };
    }),
  };
}

export type EstadoColetor = Awaited<ReturnType<typeof estadoColetor>>;

/** Dispara o workflow agora (o mesmo que "Run workflow" na aba Actions). */
export async function rodarColetorGithub() {
  const e = await estadoColetor();
  if (e.estado !== "active") throw new ErroGithub("O agendamento está desligado no GitHub. Reative antes de rodar.", 409);
  if (e.execucoes.some((x) => x.ativa)) throw new ErroGithub("Já tem uma execução na fila ou rodando.", 409);
  await gh(`/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: process.env.GITHUB_REF_COLETOR || "main" }),
  });
}

/** Religa o agendamento (o GitHub desliga depois de 60 dias sem commit no repositório). */
export async function reativarColetorGithub() {
  await gh(`/actions/workflows/${WORKFLOW}/enable`, { method: "PUT" });
}
