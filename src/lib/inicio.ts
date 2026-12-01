/**
 * A primeira tela, montada no servidor: sessão, dados da conta, filtros e as ofertas da aba inicial.
 * Assim a lista já chega no HTML, em vez de esperar o JavaScript carregar e só então chamar a API.
 */
import { cacheLife } from "next/cache";
import { cookies } from "next/headers";
import { ABAS, BUSCA_PADRAO, COOKIE_ABA, paraCompat, paramsOfertas, type Filtros, type Inicial, type RespostaOfertas } from "@/components/util";
import { usuarioAtual } from "./auth";
import { um } from "./db";
import { buscarFiltros, responderOfertas } from "./ofertas";

/** Ida e volta por JSON: o componente recebe exatamente o que a API mandaria (datas como texto). */
const comoJson = <T>(v: unknown): T => JSON.parse(JSON.stringify(v));

// Cache curto (o coletor roda a cada 15 min): quem só recarrega a página não chega a consultar o banco.
// A chave é a query string, então visitantes compartilham a mesma entrada.
async function ofertasEmCache(params: string) {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 600 });
  return comoJson<RespostaOfertas>(await responderOfertas(new URLSearchParams(params)));
}

async function filtrosEmCache() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 600 });
  return comoJson<Filtros>(await buscarFiltros());
}

export async function carregarInicio(): Promise<Inicial> {
  const usuario = await usuarioAtual();
  const dados = usuario
    ? comoJson<NonNullable<Inicial["dados"]>>(
      (await um<NonNullable<Inicial["dados"]>>(
        "SELECT meu_pc, alertas, prefs, ultima_visita FROM dados_usuario WHERE usuario_id=$1", [usuario.id],
      )) ?? { meu_pc: [], alertas: null, prefs: {}, ultima_visita: null },
    )
    : null;

  // logado: a aba e o Meu PC vêm da conta; visitante: só a aba (cookie), o resto está no navegador dele
  const abaSalva = dados ? dados.prefs?.aba : (await cookies()).get(COOKIE_ABA)?.value;
  const aba = ABAS.find((a) => a === abaSalva) ?? "hardware";
  const pc = JSON.stringify(paraCompat(dados?.meu_pc ?? []));
  const params = aba === "cupons" ? null : paramsOfertas({ ...BUSCA_PADRAO, aba, pc });

  const [filtros, r] = await Promise.all([
    filtrosEmCache().catch(() => null),
    params ? ofertasEmCache(params).catch(() => null) : null,
  ]);
  return { usuario, dados, aba, filtros, ofertas: params && r ? { params, r } : null };
}
