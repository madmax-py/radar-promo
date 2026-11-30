import { comAdmin, erro, lerJson } from "@/lib/api";
import { ErroGithub, estadoColetor, githubConfigurado, reativarColetorGithub, repoGithub, rodarColetorGithub } from "@/lib/github";

const falha = (e: unknown) => {
  if (e instanceof ErroGithub) return erro(e.message, e.status);
  throw e;
};

/** Estado do workflow do coletor no GitHub e as últimas execuções. */
export const GET = comAdmin(async () => {
  if (!githubConfigurado()) return Response.json({ configurado: false, repo: repoGithub() });
  try {
    return Response.json({ configurado: true, ...(await estadoColetor()) });
  } catch (e) {
    return falha(e);
  }
});

/** { acao: "rodar" } dispara o coletor agora; { acao: "reativar" } religa o agendamento. */
export const POST = comAdmin(async (req) => {
  const { acao } = await lerJson<{ acao: string }>(req);
  try {
    if (acao === "rodar") await rodarColetorGithub();
    else if (acao === "reativar") await reativarColetorGithub();
    else return erro("Ação desconhecida.");
    return Response.json({ ok: true });
  } catch (e) {
    return falha(e);
  }
});
