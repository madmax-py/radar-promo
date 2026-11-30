import { usuarioAtual } from "@/lib/auth";

export async function GET() {
  return Response.json({ usuario: await usuarioAtual() });
}
