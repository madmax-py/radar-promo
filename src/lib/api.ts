/** Ajudantes para os Route Handlers. */
import { usuarioAtual, type Usuario } from "./auth";

export function erro(msg: string, status = 400) {
  return Response.json({ ok: false, erro: msg }, { status });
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

type Handler<C> = (req: Request, usuario: Usuario, ctx: C) => Promise<Response>;

/** Exige login. Responde 401 se não houver sessão. */
export function comLogin<C = unknown>(fn: Handler<C>) {
  return async (req: Request, ctx: C) => {
    if (!mesmaOrigem(req)) return erro("Origem não permitida.", 403);
    const u = await usuarioAtual();
    if (!u) return erro("Entre na sua conta.", 401);
    try {
      return await fn(req, u, ctx);
    } catch (e) {
      console.error(e);
      return erro("Erro no servidor. Veja o terminal do Next.", 500);
    }
  };
}

export function semLogin<C = unknown>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    if (!mesmaOrigem(req)) return erro("Origem não permitida.", 403);
    try {
      return await fn(req, ctx);
    } catch (e) {
      console.error(e);
      return erro("Erro no servidor. Veja o terminal do Next.", 500);
    }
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
