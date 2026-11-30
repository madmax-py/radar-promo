"use client";
/** Seção "Acessos" do painel de admin: visitantes por dia, de onde vêm e os últimos IPs. */
import type { AcessoDia, AcessoRecente, Contagem30, ResumoAcessos } from "@/lib/acessos";
import { Ic } from "./Icones";
import { quando } from "./util";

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

function Totais({ t }: { t: Omit<AcessoDia, "dia"> }) {
  return (
    <>
      <p className="adm-num num">{n(t.visitantes)} <small>visitante{t.visitantes === 1 ? "" : "s"} (IPs)</small></p>
      <p className="adm-sub">
        {n(t.visitas)} visita{t.visitas === 1 ? "" : "s"} · {n(t.requisicoes)} chamadas à API · {n(t.contas)} conta{t.contas === 1 ? "" : "s"} logada{t.contas === 1 ? "" : "s"}
      </p>
      {t.bloqueios > 0 && <p className="adm-sub adm-atencao"><Ic n="aviso" /> {n(t.bloqueios)} bloqueio{t.bloqueios === 1 ? "" : "s"} pelo limite por IP</p>}
    </>
  );
}

function Lista({ titulo, itens, rotulo }: { titulo: string; itens: Contagem30[]; rotulo: (v: string) => string }) {
  return (
    <div>
      <h4 className="adm-mini">{titulo}</h4>
      {itens.length ? (
        <ul className="adm-lista">
          {itens.map((x) => (
            <li key={x.v}><span title={x.v}>{rotulo(x.v)}</span><b className="num">{n(x.ips)}</b></li>
          ))}
        </ul>
      ) : <p className="adm-sub">Nada ainda.</p>}
    </div>
  );
}

export function Acessos({ a }: { a: ResumoAcessos }) {
  if (!a.ok) {
    return (
      <section className="adm-secao">
        <h2>Acessos</h2>
        <p className="cmsg aviso"><Ic n="aviso" />{a.erro}</p>
      </section>
    );
  }
  const hoje = a.dias.find((d) => d.dia === a.hoje) ?? { visitantes: 0, contas: 0, visitas: 0, requisicoes: 0, bloqueios: 0 };
  const maxDia = Math.max(1, ...a.dias.map((d) => d.visitantes));
  return (
    <section className="adm-secao">
      <h2>Acessos <small className="adm-cont">guardados por 90 dias · visitante = IP distinto</small></h2>
      <div className="adm-cards">
        <article className="adm-card">
          <h3>Hoje</h3>
          <Totais t={hoje} />
        </article>
        <article className="adm-card">
          <h3>Últimos 7 dias</h3>
          <Totais t={a.semana} />
        </article>
        <article className="adm-card adm-origens">
          <h3>De onde vêm (30 dias)</h3>
          <div className="adm-duas">
            <Lista titulo="Sites" itens={a.origens} rotulo={(v) => v} />
            <Lista titulo="Países" itens={a.paises} rotulo={(v) => pais(v) ?? v} />
          </div>
          <p className="adm-sub">Número de visitantes (IPs). Sem site = acesso direto, favorito ou app.</p>
        </article>
      </div>

      <div className="adm-tabela-caixa">
        <table className="adm-tabela">
          <thead>
            <tr><th>Dia</th><th className="adm-col-barra">Visitantes</th><th className="dir">Contas</th><th className="dir">Visitas</th><th className="dir">Chamadas</th><th className="dir">Bloqueios</th></tr>
          </thead>
          <tbody>
            {a.dias.length ? a.dias.map((d) => (
              <tr key={d.dia}>
                <td className="num">{diaCurto(d.dia, a.hoje)}</td>
                <td className="adm-col-barra">
                  <div className="adm-dia"><b className="num">{n(d.visitantes)}</b>
                    <div className="adm-barra"><span style={{ width: `${(d.visitantes / maxDia) * 100}%` }} /></div>
                  </div>
                </td>
                <td className="dir num">{n(d.contas)}</td>
                <td className="dir num">{n(d.visitas)}</td>
                <td className="dir num">{n(d.requisicoes)}</td>
                <td className={`dir num${d.bloqueios ? " adm-ruim" : ""}`}>{n(d.bloqueios)}</td>
              </tr>
            )) : <tr><td colSpan={6} className="adm-email">Nenhum acesso registrado ainda.</td></tr>}
          </tbody>
        </table>
      </div>

      <h3 className="adm-sub-titulo">Últimos acessos</h3>
      <div className="adm-tabela-caixa">
        <table className="adm-tabela">
          <thead>
            <tr>
              <th>Último</th><th>IP</th><th>Quem</th><th>Local</th><th>Navegador</th>
              <th className="dir">Visitas</th><th className="dir">Chamadas</th><th className="dir">Bloq.</th><th>Mais usado</th><th>Veio de</th>
            </tr>
          </thead>
          <tbody>
            {a.recentes.length ? a.recentes.map((x) => {
              const nav = navegador(x.user_agent);
              return (
                <tr key={`${x.dia}/${x.ip}/${x.usuario_id}`}>
                  <td className="num" title={`${new Date(x.primeiro).toLocaleString("pt-BR")} até ${new Date(x.ultimo).toLocaleString("pt-BR")}`}>{quando(x.ultimo)}</td>
                  <td><code>{x.ip}</code></td>
                  <td>{x.usuario_id ? (x.usuario_nome ?? <span className="adm-email">conta excluída</span>) : <span className="adm-email">visitante</span>}</td>
                  <td>{local(x)}</td>
                  <td title={x.user_agent ?? undefined}>{nav.robo ? <span className="spec">robô · {nav.txt}</span> : nav.txt}</td>
                  <td className="dir num">{n(x.visitas)}</td>
                  <td className="dir num">{n(x.requisicoes)}</td>
                  <td className={`dir num${x.bloqueios ? " adm-ruim" : ""}`}>{n(x.bloqueios)}</td>
                  <td className="adm-email">{maisUsadas(x.rotas)}</td>
                  <td className="adm-email adm-origem" title={x.origem ?? undefined}>{x.origem ?? "—"}</td>
                </tr>
              );
            }) : <tr><td colSpan={10} className="adm-email">Nenhum acesso registrado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Uma linha por dia, IP e conta. Local e país vêm da geolocalização do Vercel (só em produção). O limite por IP
        conta por instância do servidor, então é uma trava contra abuso, não um número exato.
      </p>
    </section>
  );
}
