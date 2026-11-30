/** Ajudantes para os Route Handlers. */
import { ipDe, registrarAcesso, rotaDe } from "./acessos";
import { usuarioAtual, type Usuario } from "./auth";
import { contar } from "./limite";

export function erro(msg: string, status = 400, headers?: HeadersInit) {
  return Response.json({ ok: false, erro: msg }, { status, headers });
}

/** Bloqueia POST/PUT/DELETE vindos de outro site (o cookie já é SameSite=Lax; isso é uma segunda trava). */
function mesmaOrigem(req: Request): boolean {
  if (["GET", "HEAD"].includes(req.method)) return true;
  const origem = req.headers.get("origin");
  if (!origem) return true;
  try {
    return new URL(origem).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

/** Limite por IP: [máximo de requisições, janela em segundos]. */
export type Limite = [max: number, segundos: number];
interface Opcoes {
  /** limite só desta rota (a chave é o caminho da rota + IP) */
  limite?: Limite;
}
/** Teto geral por IP somando todas as rotas da API. */
const LIMITE_GERAL: Limite = [300, 60];

/** Confere os limites; devolve a resposta 429 quando estourou (e registra o primeiro bloqueio da janela). */
function barrar(req: Request, opcoes: Opcoes, usuarioId: number | null): Response | null {
  const ip = ipDe(req);
  const rota = rotaDe(req);
  const contagens = [contar(`geral:${ip}`, LIMITE_GERAL[0], LIMITE_GERAL[1] * 1000)];
  if (opcoes.limite) contagens.push(contar(`${rota}:${ip}`, opcoes.limite[0], opcoes.limite[1] * 1000));
  const estourada = contagens.find((c) => c.estourou);
  if (!estourada) return null;
  // martelando: grava só o primeiro bloqueio de cada janela, para o registro não virar outra porta de abuso
  if (contagens.some((c) => c.primeiroBloqueio)) registrarAcesso(req, usuarioId, true);
  return erro("Muitas requisições em pouco tempo. Espere um pouco e tente de novo.", 429, {
    "Retry-After": String(estourada.espera),
  });
}

async function executar(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    return erro("Erro no servidor. Veja o terminal do Next.", 500);
  }
}

type Handler<C> = (req: Request, usuario: Usuario, ctx: C) => Promise<Response>;
type HandlerAberto<C> = (req: Request, usuario: Usuario | null, ctx: C) => Promise<Response>;

/** Rota pública: qualquer um chama, com limite por IP. Quem estiver logado chega com o usuário. */
export function aberto<C = unknown>(fn: HandlerAberto<C>, opcoes: Opcoes = {}) {
  return async (req: Request, ctx: C) => {
    if (!mesmaOrigem(req)) return erro("Origem não permitida.", 403);
    const u = await usuarioAtual();
    const barrado = barrar(req, opcoes, u?.id ?? null);
    if (barrado) return barrado;
    registrarAcesso(req, u?.id ?? null);
    return executar(() => fn(req, u, ctx));
  };
}

/** Exige login. Responde 401 se não houver sessão. */
export function comLogin<C = unknown>(fn: Handler<C>, opcoes: Opcoes = {}) {
  return async (req: Request, ctx: C) => {
    if (!mesmaOrigem(req)) return erro("Origem não permitida.", 403);
    const u = await usuarioAtual();
    if (!u) return erro("Entre na sua conta.", 401);
    const barrado = barrar(req, opcoes, u.id);
    if (barrado) return barrado;
    registrarAcesso(req, u.id);
    return executar(() => fn(req, u, ctx));
  };
}

/** Sem sessão e sem registro de acesso (login, cadastro, sair). */
export function semLogin<C = unknown>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    if (!mesmaOrigem(req)) return erro("Origem não permitida.", 403);
    return executar(() => fn(req, ctx));
  };
}

export async function lerJson<T = Record<string, unknown>>(req: Request): Promise<Partial<T>> {
  try {
    const j = await req.json();
    return j && typeof j === "object" ? (j as Partial<T>) : {};
  } catch {
    return {};
  }
}

/** Exige login de administrador. Responde 403 para as outras contas. */
export function comAdmin<C = unknown>(fn: Handler<C>) {
  return comLogin<C>(async (req, u, ctx) => (u.admin ? fn(req, u, ctx) : erro("Só administradores.", 403)));
}
