"use client";
/** Painel de admin (/admin): uso dos planos grátis, acessos e contas. */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Usuario } from "@/lib/auth";
import type { ResumoAcessos } from "@/lib/acessos";
import type { Limites, UsuarioAdmin } from "@/lib/admin";
import { Acessos } from "./AcessosAdmin";
import type { EstadoColetor } from "@/lib/github";
import { Ic, SpriteIcones } from "./Icones";
import { Login } from "./Login";
import { Shimmer } from "./Pecas";
import { api, quando } from "./util";

/** Coleta mais antiga que isso indica que o workflow do GitHub parou (ele roda a cada hora, e o GitHub às vezes atrasa). */
const COLETA_ATRASADA_MIN = 150;

const mb = (b: number) => (b / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: b < 10 * 1024 * 1024 ? 1 : 0 }) + " MB";
const kb = (b: number) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " KB" : mb(b));
const n = (v: number) => v.toLocaleString("pt-BR");
const prazo = (dias: number) => dias > 730 ? `${Math.round(dias / 365)} anos` : dias > 60 ? `${Math.round(dias / 30)} meses` : `${dias} dias`;

export function AdminPainel() {
  const [eu, setEu] = useState<Usuario | null | undefined>(undefined);
  const conferir = useCallback(() => {
    api<{ usuario: Usuario | null }>("/api/auth/eu").then((r) => setEu(r.usuario)).catch(() => setEu(null));
  }, []);
  useEffect(() => {
    conferir();
    const sair = () => setEu(null);
    window.addEventListener("radar:sair", sair);
    return () => window.removeEventListener("radar:sair", sair);
  }, [conferir]);

  return (
    <>
      <SpriteIcones />
      {eu === undefined ? <p className="carregando"><Shimmer texto="Carregando…" /></p>
        : eu === null ? <Login onEntrou={conferir} />
          : !eu.admin ? (
            <main className="login">
              <div className="login-caixa">
                <h1 className="marca"><Ic n="radar" />Radar de Promoções</h1>
                <p className="desc">Esta página é só para administradores. Você entrou como {eu.nome}.</p>
                <Link className="btn pri" href="/">Voltar para as ofertas</Link>
              </div>
            </main>
          ) : <Painel eu={eu} />}
    </>
  );
}

function Painel({ eu }: { eu: Usuario }) {
  const [dados, setDados] = useState<{ usuarios: UsuarioAdmin[]; limites: Limites; acessos: ResumoAcessos } | null>(null);
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);

  const carregar = useCallback(() => {
    api<{ usuarios: UsuarioAdmin[]; limites: Limites; acessos: ResumoAcessos; erro?: string }>("/api/admin")
      .then((r) => (r.usuarios ? (setDados(r), setFalha("")) : setFalha(r.erro ?? "Não consegui carregar.")))
      .catch(() => setFalha("Não consegui falar com o servidor."));
  }, []);
  useEffect(carregar, [carregar]);

  async function agir(u: UsuarioAdmin, acao: "admin" | "sessoes" | "excluir") {
    const pergunta = {
      admin: u.admin ? `Tirar o acesso de admin de ${u.nome}?` : `Dar acesso de admin para ${u.nome}? Ele vai poder mexer em todos os canais e nas contas.`,
      sessoes: `Encerrar as sessões de ${u.nome}? Ele vai precisar entrar de novo em todos os aparelhos.`,
      excluir: `Excluir a conta de ${u.nome} (${u.email})? O Meu PC, os alertas e as preferências dele somem. Os canais que ele adicionou continuam.`,
    }[acao];
    if (!confirm(pergunta)) return;
    setOcupado(u.id);
    const r = await api<{ ok: boolean; erro?: string }>(`/api/admin/usuarios/${u.id}`, acao === "excluir"
      ? { method: "DELETE" }
      : { method: "PATCH", json: acao === "admin" ? { admin: !u.admin } : { encerrar_sessoes: true } }).catch(() => null);
    setOcupado(null);
    if (!r?.ok) alert(r?.erro ?? "Não deu certo.");
    carregar();
  }

  return (
    <>
      <header>
        <div className="wrap">
          <div className="topo">
            <h1 className="marca"><Ic n="radar" />Radar de Promoções <span className="adm-selo"><Ic n="escudo" />Admin</span></h1>
            <div className="acoes-topo" style={{ marginLeft: "auto" }}>
              <button className="btn" onClick={carregar} title="Recarregar os números"><Ic n="atualizar" /><span className="rot">Atualizar</span></button>
              <Link className="btn" href="/"><Ic n="esq" /><span className="rot">Voltar ao site</span></Link>
            </div>
          </div>
        </div>
      </header>
      <main className="wrap adm">
        {falha && <p className="cmsg aviso"><Ic n="aviso" />{falha}</p>}
        {!dados ? !falha && <p className="carregando"><Shimmer texto="Carregando…" /></p> : (
          <>
            <Uso l={dados.limites} onColetou={carregar} />
            <Acessos a={dados.acessos} />
            <Usuarios lista={dados.usuarios} eu={eu} ocupado={ocupado} agir={agir} />
          </>
        )}
      </main>
    </>
  );
}

function Barra({ frac }: { frac: number }) {
  const p = Math.min(1, Math.max(0, frac));
  const nivel = p >= 0.9 ? "erro" : p >= 0.7 ? "aviso" : "ok";
  return <div className={`adm-barra ${nivel}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
    <span style={{ width: `${Math.max(p * 100, 1)}%` }} />
  </div>;
}

function Uso({ l, onColetou }: { l: Limites; onColetou: () => void }) {
  const { banco, conexoes, coletor } = l;
  const atrasado = coletor.minutos == null || coletor.minutos > COLETA_ATRASADA_MIN;
  const actions = l.repo ? `https://github.com/${l.repo}/actions` : null;
  return (
    <section className="adm-secao">
      <h2>Uso dos planos grátis</h2>
      <div className="adm-cards">
        <article className="adm-card">
          <h3>Banco (Supabase)</h3>
          <p className="adm-num num">{mb(banco.usado)} <small>de {mb(banco.limite)}</small></p>
          <Barra frac={banco.usado / banco.limite} />
          <p className="adm-sub">
            {banco.dias_restantes == null ? "Sem ofertas novas nos últimos 14 dias para estimar o crescimento."
              : <>Cresce ~{kb(banco.crescimento_dia)} por dia ({n(banco.ofertas_dia)} posts/dia). {banco.dias_restantes > 3650
                ? "Nesse ritmo, não enche em menos de 10 anos."
                : <>Nesse ritmo, enche em ~{prazo(banco.dias_restantes)}.</>}</>}
          </p>
        </article>
        <article className="adm-card">
          <h3>Coletor (GitHub Actions)</h3>
          <p className={`adm-num${atrasado ? " adm-ruim" : ""}`}>{coletor.ultima ? quando(coletor.ultima) : "nunca"}</p>
          <p className="adm-sub">
            {atrasado
              ? <>Passou de {COLETA_ATRASADA_MIN} min sem coleta. Veja abaixo se o agendamento do GitHub continua ligado{actions && <> ou abra <a href={actions} target="_blank" rel="noreferrer">a aba Actions</a></>}.</>
              : <>Última coleta dos {coletor.ativos} canais ativos. Roda a cada hora{actions && <> · <a href={actions} target="_blank" rel="noreferrer">ver execuções</a></>}.</>}
          </p>
          {coletor.com_erro.length > 0 && (
            <p className="adm-sub adm-atencao"><Ic n="aviso" /> Com erro na última coleta: {coletor.com_erro.join(", ")}</p>
          )}
        </article>
        <article className="adm-card">
          <h3>Conexões com o banco</h3>
          <p className="adm-num num">{conexoes.abertas} <small>de {conexoes.max}</small></p>
          <Barra frac={conexoes.max ? conexoes.abertas / conexoes.max : 0} />
          <p className="adm-sub">Inclui as conexões internas do Supabase. O site passa pelo pooler, então raramente chega perto do máximo.</p>
        </article>
      </div>

      <ColetorGithub onTerminou={onColetou} />

      <div className="adm-tabela-caixa">
        <table className="adm-tabela">
          <thead><tr><th>Tabela</th><th className="dir">Linhas</th><th className="dir">Espaço</th><th className="adm-col-barra">Parte do banco</th></tr></thead>
          <tbody>
            {l.tabelas.map((t) => (
              <tr key={t.nome}>
                <td><code>{t.nome}</code></td>
                <td className="dir num">{n(t.linhas)}</td>
                <td className="dir num">{kb(t.bytes)}</td>
                <td className="adm-col-barra"><Barra frac={banco.usado ? t.bytes / banco.usado : 0} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">
        Os planos grátis têm outros limites que só aparecem nos painéis de cada serviço: tráfego do Supabase (5 GB/mês)
        em Usage, e o uso do Vercel em Usage do projeto. Com o repositório público, o GitHub Actions não tem limite de minutos.
      </p>
    </section>
  );
}

function Usuarios({ lista, eu, ocupado, agir }: {
  lista: UsuarioAdmin[]; eu: Usuario; ocupado: number | null; agir: (u: UsuarioAdmin, a: "admin" | "sessoes" | "excluir") => void;
}) {
  const admins = lista.filter((u) => u.admin).length;
  return (
    <section className="adm-secao">
      <h2>Usuários <small className="adm-cont">{lista.length} {lista.length === 1 ? "conta" : "contas"} · {admins} admin{admins === 1 ? "" : "s"}</small></h2>
      <div className="adm-tabela-caixa">
        <table className="adm-tabela">
          <thead>
            <tr><th>Conta</th><th>Criada</th><th>Última visita</th><th className="dir">Sessões</th><th className="dir">Meu PC</th><th className="dir">Canais</th><th className="dir">Ações</th></tr>
          </thead>
          <tbody>
            {lista.map((u) => {
              const souEu = u.id === eu.id;
              return (
                <tr key={u.id}>
                  <td>
                    <div className="adm-conta">
                      <strong>{u.nome}</strong>
                      {u.admin && <span className="spec">admin</span>}
                      {souEu && <span className="spec">você</span>}
                      {u.alertas_ativos && <span className="spec" title="Alertas ligados"><Ic n="sino" /></span>}
                    </div>
                    <div className="adm-email">{u.email}</div>
                  </td>
                  <td className="num">{new Date(u.criado_em).toLocaleDateString("pt-BR")}</td>
                  <td className="num">{u.ultima_visita ? quando(u.ultima_visita) : "—"}</td>
                  <td className="dir num">{u.sessoes}</td>
                  <td className="dir num">{u.itens_pc}</td>
                  <td className="dir num">{u.canais}</td>
                  <td className="dir">
                    {souEu ? <span className="adm-email">—</span> : (
                      <div className="adm-acoes">
                        <button className="btn sm" disabled={ocupado === u.id} onClick={() => agir(u, "admin")}>
                          {u.admin ? "Tirar admin" : "Tornar admin"}
                        </button>
                        <button className="btn sm" disabled={ocupado === u.id || !u.sessoes} onClick={() => agir(u, "sessoes")}
                          title="Desconecta a conta em todos os aparelhos"><Ic n="sair" />Sessões</button>
                        <button className="btn sm ico" disabled={ocupado === u.id} onClick={() => agir(u, "excluir")}
                          title="Excluir conta" aria-label={`Excluir a conta de ${u.nome}`}><Ic n="lixo" /></button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type RespColetor = ({ configurado: true } & EstadoColetor) | { configurado: false; repo: string | null };
type Execucao = EstadoColetor["execucoes"][number];

const STATUS: Record<string, [string, string]> = {
  queued: ["Na fila", "fila"], pending: ["Na fila", "fila"], waiting: ["Na fila", "fila"], requested: ["Na fila", "fila"],
  in_progress: ["Rodando", "rodando"], success: ["Ok", "ok"], failure: ["Falhou", "erro"], cancelled: ["Cancelada", "neutro"],
  timed_out: ["Passou do tempo", "erro"], skipped: ["Pulada", "neutro"],
};
const statusDe = (x: Execucao) => STATUS[x.ativa ? x.status : (x.conclusao ?? "")] ?? [x.conclusao ?? x.status, "neutro"];
const duracao = (s: number | null) => (s == null ? "—" : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);

/** Execuções do workflow do coletor no GitHub, com os botões "Rodar agora" e "Reativar". */
function ColetorGithub({ onTerminou }: { onTerminou: () => void }) {
  const [g, setG] = useState<RespColetor | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [esperando, setEsperando] = useState(false); // pediu para rodar e a execução ainda não apareceu
  const ativasAntes = useRef<number[]>([]);
  const pedidoEm = useRef(0);

  const carregar = useCallback(() => {
    api<RespColetor & { erro?: string }>("/api/admin/coletor").then((r) => {
      if (r.erro) return setErro(r.erro);
      setErro("");
      setG(r);
      if (!r.configurado) return;
      const ativas = r.execucoes.filter((x) => x.ativa).map((x) => x.id);
      // alguma execução que estava rodando terminou: atualiza "última coleta" e os números do banco
      if (ativasAntes.current.some((id) => !ativas.includes(id))) {
        onTerminou();
        setAviso("");
      }
      ativasAntes.current = ativas;
      if (pedidoEm.current) {
        const apareceu = r.execucoes.some((x) => x.manual && new Date(x.criada).getTime() >= pedidoEm.current - 10_000);
        if (apareceu || Date.now() - pedidoEm.current > 90_000) {
          pedidoEm.current = 0;
          setEsperando(false);
        }
      }
    }).catch(() => setErro("Não consegui falar com o servidor."));
  }, [onTerminou]);
  useEffect(carregar, [carregar]);

  const rodando = !!g?.configurado && g.execucoes.some((x) => x.ativa);
  useEffect(() => {
    if (!rodando && !esperando) return;
    const t = setInterval(carregar, 4000);
    return () => clearInterval(t);
  }, [rodando, esperando, carregar]);

  async function acao(a: "rodar" | "reativar") {
    setOcupado(true);
    setErro("");
    const r = await api<{ ok: boolean; erro?: string }>("/api/admin/coletor", { method: "POST", json: { acao: a } }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) return setErro(r?.erro ?? "Não deu certo.");
    if (a === "rodar") {
      pedidoEm.current = Date.now();
      setEsperando(true);
      setAviso("Pedido enviado. O GitHub leva alguns segundos para começar, e a coleta dura 1 ou 2 minutos.");
    } else setAviso("Agendamento religado. O coletor volta a rodar a cada hora.");
    carregar();
  }

  if (!g) return erro ? <p className="cmsg aviso"><Ic n="aviso" />{erro}</p> : null;
  if (!g.configurado) {
    return (
      <div className="adm-gh adm-gh-vazio">
        <p className="adm-sub">
          <strong>Rodar o coletor por aqui:</strong> crie um{" "}
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">token fine-grained</a>{" "}
          só para o repositório {g.repo ?? "do projeto"}, com a permissão <em>Actions: Read and write</em>, e coloque no Vercel
          como <code>GITHUB_TOKEN</code>. Depois, faça um Redeploy.
        </p>
      </div>
    );
  }

  const ligado = g.estado === "active";
  return (
    <div className="adm-gh">
      <div className="adm-gh-topo">
        <h3>Execuções no GitHub</h3>
        <span className={`adm-st ${ligado ? "ok" : "erro"}`}>{ligado ? "Agendamento ligado" : "Agendamento desligado"}</span>
        <div className="adm-gh-acoes">
          {!ligado && (
            <button className="btn sm" disabled={ocupado} onClick={() => acao("reativar")}><Ic n="atualizar" />Reativar</button>
          )}
          <button className="btn sm pri" disabled={ocupado || !ligado || rodando || esperando} onClick={() => acao("rodar")}
            title={rodando ? "Já tem uma execução rodando" : "Dispara o coletor agora no GitHub Actions"}>
            {rodando || esperando ? <Shimmer texto="Coletando…" /> : <><Ic n="antena" />Rodar agora</>}
          </button>
        </div>
      </div>
      {!ligado && (
        <p className="adm-sub adm-atencao"><Ic n="aviso" /> {g.estado === "disabled_inactivity"
          ? "O GitHub desligou o agendamento porque o repositório ficou 60 dias sem commits."
          : "O agendamento foi desligado no GitHub."} Enquanto estiver assim, as ofertas não são atualizadas.</p>
      )}
      {aviso && <p className="adm-sub">{aviso}</p>}
      {erro && <p className="adm-sub adm-atencao"><Ic n="aviso" /> {erro}</p>}
      {g.execucoes.length > 0 && (
        <table className="adm-tabela">
          <thead><tr><th>Status</th><th>Tipo</th><th>Quando</th><th className="dir">Duração</th><th className="dir">Log</th></tr></thead>
          <tbody>
            {g.execucoes.map((x) => {
              const [rot, cls] = statusDe(x);
              return (
                <tr key={x.id}>
                  <td><span className={`adm-st ${cls}`}>{rot}</span></td>
                  <td>{x.manual ? "Manual" : "Agendada"}</td>
                  <td className="num">{quando(x.criada)}</td>
                  <td className="dir num">{x.ativa ? "—" : duracao(x.segundos)}</td>
                  <td className="dir"><a href={x.url} target="_blank" rel="noreferrer">ver <Ic n="externo" /></a></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
