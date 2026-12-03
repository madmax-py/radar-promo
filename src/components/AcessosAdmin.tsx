"use client";
/** Seção "Acessos" do painel de admin: visitantes por dia, de onde vêm e os últimos IPs. */
import { Badge } from "@/components/ui/badge";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useState } from "react";
import type { AcessoDia, AcessoRecente, Contagem30, PaginaAcessos, ResumoAcessos } from "@/lib/acessos";
import { cn } from "@/lib/utils";
import { Atencao, Barra, CaixaTabela, CardNum, Cards, Num, Secao, Sub } from "./AdminUi";
import { Ic } from "./Icones";
import { Paginas, usePaginado } from "./Paginas";
import { Nota } from "./Pecas";
import { api, quando } from "./util";

const n = (v: number) => v.toLocaleString("pt-BR");
const ROBO = /bot|crawl|spider|slurp|curl|wget|python|httpclient|axios|node-fetch|undici|go-http|java\/|headless|preview|scrap/i;

let nomesPais: Intl.DisplayNames | null = null;
function pais(sigla: string | null) {
  if (!sigla) return null;
  try {
    nomesPais ??= new Intl.DisplayNames(["pt-BR"], { type: "region" });
    return nomesPais.of(sigla) ?? sigla;
  } catch {
    return sigla;
  }
}

/** "Chrome · Android" a partir do user-agent (o suficiente para bater o olho). */
function navegador(ua: string | null): { txt: string; robo: boolean } {
  if (!ua) return { txt: "—", robo: false };
  if (ROBO.test(ua)) {
    const nome = ua.match(/([A-Za-z-]*(?:bot|Bot|crawler|spider))/)?.[1] ?? ua.split(/[\s/;(]/)[0];
    return { txt: nome || "robô", robo: true };
  }
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung"
    : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "outro";
  const so = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return { txt: so ? `${nav} · ${so}` : nav, robo: false };
}

const local = (a: AcessoRecente) => [a.cidade, a.regiao, pais(a.pais)].filter(Boolean).join(", ") || "—";
const maisUsadas = (r: Record<string, number>) =>
  Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${k.replace(/^\/api\//, "")} ${v}`).join(" · ");
const diaCurto = (d: string, hoje: string) => {
  if (d === hoje) return "hoje";
  const [a, m, dd] = d.split("-").map(Number);
  return new Date(a, m - 1, dd).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
};

const apagado = "text-muted-foreground";
const ruim = "font-medium text-destructive";

function Totais({ t }: { t: Omit<AcessoDia, "dia"> }) {
  return (
    <>
      <Num>{n(t.visitantes)} <small>visitante{t.visitantes === 1 ? "" : "s"} (IPs)</small></Num>
      <Sub>
        {n(t.visitas)} visita{t.visitas === 1 ? "" : "s"} · {n(t.requisicoes)} chamadas à API · {n(t.contas)} conta{t.contas === 1 ? "" : "s"} logada{t.contas === 1 ? "" : "s"}
      </Sub>
      {t.bloqueios > 0 && <Atencao>{n(t.bloqueios)} bloqueio{t.bloqueios === 1 ? "" : "s"} pelo limite por IP</Atencao>}
    </>
  );
}

function Lista({ titulo, itens, rotulo }: { titulo: string; itens: Contagem30[]; rotulo: (v: string) => string }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-medium">{titulo}</h4>
      {itens.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {itens.map((x) => (
            <li key={x.v} className="flex justify-between gap-2">
              <span className="truncate text-muted-foreground" title={x.v}>{rotulo(x.v)}</span><b className="tabular-nums">{n(x.ips)}</b>
            </li>
          ))}
        </ul>
      ) : <Sub>Nada ainda.</Sub>}
    </div>
  );
}

/** "Últimos acessos" vem do servidor de 20 em 20; a primeira página chega junto com o resto do painel. */
function useRecentes(primeira: PaginaAcessos | null) {
  // guarda de qual resumo veio a página: quando o painel recarrega, volta para a primeira
  const [estado, setEstado] = useState({ de: primeira, pg: primeira });
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const pg = estado.de === primeira ? estado.pg : primeira;
  async function ir(n: number) {
    setCarregando(true);
    setErro("");
    const r = await api<PaginaAcessos & { erro?: string }>(`/api/admin/acessos?pagina=${n}`).catch(() => null);
    setCarregando(false);
    if (!r?.itens) return setErro(r?.erro ?? "Não consegui carregar essa página.");
    setEstado({ de: primeira, pg: r });
  }
  return { pg, ir, carregando, erro };
}

export function Acessos({ a }: { a: ResumoAcessos }) {
  const recentes = useRecentes(a.ok ? a.recentes : null);
  const dias = usePaginado(a.ok ? a.dias : []);
  if (!a.ok) {
    return (
      <Secao titulo="Acessos">
        <p className="flex items-center gap-2 text-sm"><Ic n="aviso" className="text-warning" />{a.erro}</p>
      </Secao>
    );
  }
  const hoje = a.dias.find((d) => d.dia === a.hoje) ?? { visitantes: 0, contas: 0, visitas: 0, requisicoes: 0, bloqueios: 0 };
  const maxDia = Math.max(1, ...a.dias.map((d) => d.visitantes));
  return (
    <Secao titulo="Acessos" extra="guardados por 90 dias · visitante = IP distinto">
      <Cards>
        <CardNum titulo="Hoje"><Totais t={hoje} /></CardNum>
        <CardNum titulo="Últimos 7 dias"><Totais t={a.semana} /></CardNum>
        <CardNum titulo="De onde vêm (30 dias)">
          <div className="grid grid-cols-2 gap-4">
            <Lista titulo="Sites" itens={a.origens} rotulo={(v) => v} />
            <Lista titulo="Países" itens={a.paises} rotulo={(v) => pais(v) ?? v} />
          </div>
          <Sub>Número de visitantes (IPs). Sem site = acesso direto, favorito ou app.</Sub>
        </CardNum>
      </Cards>

      <CaixaTabela>
        <TableHeader>
          <TableRow>
            <TableHead>Dia</TableHead><TableHead className="w-1/3 min-w-32">Visitantes</TableHead><TableHead className="text-right">Contas</TableHead>
            <TableHead className="text-right">Visitas</TableHead><TableHead className="text-right">Chamadas</TableHead><TableHead className="text-right">Bloqueios</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {dias.itens.length ? dias.itens.map((d) => (
            <TableRow key={d.dia}>
              <TableCell className="tabular-nums">{diaCurto(d.dia, a.hoje)}</TableCell>
              <TableCell>
                <div className="flex items-center gap-2"><b className="min-w-10 font-medium tabular-nums">{n(d.visitantes)}</b>
                  <Barra frac={d.visitantes / maxDia} cor="grafico" />
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{n(d.contas)}</TableCell>
              <TableCell className="text-right tabular-nums">{n(d.visitas)}</TableCell>
              <TableCell className="text-right tabular-nums">{n(d.requisicoes)}</TableCell>
              <TableCell className={cn("text-right tabular-nums", d.bloqueios > 0 && ruim)}>{n(d.bloqueios)}</TableCell>
            </TableRow>
          )) : <TableRow><TableCell colSpan={6} className={apagado}>Nenhum acesso registrado ainda.</TableCell></TableRow>}
        </TableBody>
      </CaixaTabela>
      <Paginas {...dias.nav} className="mt-4" />

      <h3 className="mt-8 mb-4 font-heading text-base font-medium">Últimos acessos</h3>
      <CaixaTabela className={cn(recentes.carregando && "opacity-60 transition-opacity")}>
        <TableHeader>
          <TableRow>
            <TableHead>Último</TableHead><TableHead>IP</TableHead><TableHead>Quem</TableHead><TableHead>Local</TableHead><TableHead>Navegador</TableHead>
            <TableHead className="text-right">Visitas</TableHead><TableHead className="text-right">Chamadas</TableHead><TableHead className="text-right">Bloq.</TableHead>
            <TableHead>Mais usado</TableHead><TableHead>Veio de</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {recentes.pg?.itens.length ? recentes.pg.itens.map((x) => {
            const nav = navegador(x.user_agent);
            return (
              <TableRow key={`${x.dia}/${x.ip}/${x.usuario_id}`}>
                <TableCell className="tabular-nums" title={`${new Date(x.primeiro).toLocaleString("pt-BR")} até ${new Date(x.ultimo).toLocaleString("pt-BR")}`}>{quando(x.ultimo)}</TableCell>
                <TableCell><code>{x.ip}</code></TableCell>
                <TableCell>{x.usuario_id ? (x.usuario_nome ?? <span className={apagado}>conta excluída</span>) : <span className={apagado}>visitante</span>}</TableCell>
                <TableCell>{local(x)}</TableCell>
                <TableCell title={x.user_agent ?? undefined}>
                  {nav.robo ? <Badge variant="outline">robô · {nav.txt}</Badge> : nav.txt}
                </TableCell>
                <TableCell className="text-right tabular-nums">{n(x.visitas)}</TableCell>
                <TableCell className="text-right tabular-nums">{n(x.requisicoes)}</TableCell>
                <TableCell className={cn("text-right tabular-nums", x.bloqueios > 0 && ruim)}>{n(x.bloqueios)}</TableCell>
                <TableCell className={apagado}>{maisUsadas(x.rotas)}</TableCell>
                <TableCell className={cn(apagado, "max-w-56 truncate")} title={x.origem ?? undefined}>{x.origem ?? "—"}</TableCell>
              </TableRow>
            );
          }) : <TableRow><TableCell colSpan={10} className={apagado}>Nenhum acesso registrado ainda.</TableCell></TableRow>}
        </TableBody>
      </CaixaTabela>
      {recentes.erro && <Atencao>{recentes.erro}</Atencao>}
      {recentes.pg && <Paginas atual={recentes.pg.pagina} total={recentes.pg.paginas} onIr={recentes.ir} className="mt-4" />}
      <Nota>
        Uma linha por dia, IP e conta. Local e país vêm da geolocalização do Vercel (só em produção). O limite por IP
        conta por instância do servidor, então é uma trava contra abuso, não um número exato.
      </Nota>
    </Secao>
  );
}
