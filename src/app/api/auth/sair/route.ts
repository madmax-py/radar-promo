import { fecharSessao } from "@/lib/auth";
import { semLogin } from "@/lib/api";

export const POST = semLogin(async () => {
  await fecharSessao();
  return Response.json({ ok: true });
});
