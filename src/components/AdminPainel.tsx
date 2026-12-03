"use client";
/** Painel de admin (/admin): uso dos planos grátis, acessos e contas. */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Usuario } from "@/lib/auth";
import type { ResumoAcessos } from "@/lib/acessos";
import type { Limites, UsuarioAdmin } from "@/lib/admin";
import type { EstadoColetor } from "@/lib/github";
import { cn } from "@/lib/utils";
import { Acessos } from "./AcessosAdmin";
import { Atencao, Barra, CaixaTabela, CardNum, Cards, Estado, Num, Secao, Sub, type Estado as TipoEstado } from "./AdminUi";
import { Ic } from "./Icones";
import { Login, TelaCheia } from "./Login";
import { Paginas, usePaginado } from "./Paginas";
import { Aviso, Carregando, Nota, Shimmer } from "./Pecas";
import { api, quando } from "./util";

/** Coleta mais antiga que isso indica que o workflow do GitHub parou (ele roda a cada hora, e o GitHub às vezes atrasa). */
const COLETA_ATRASADA_MIN = 150;

const mb = (b: number) => (b / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: b < 10 * 1024 * 1024 ? 1 : 0 }) + " MB";
const kb = (b: number) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " KB" : mb(b));
const n = (v: number) => v.toLocaleString("pt-BR");
const prazo = (dias: number) => dias > 730 ? `${Math.round(dias / 365)} anos` : dias > 60 ? `${Math.round(dias / 30)} meses` : `${dias} dias`;
const apagado = "text-xs text-muted-foreground";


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

  return eu === undefined ? <Carregando tela />
    : eu === null ? <Login onEntrou={conferir} />
      : !eu.admin ? (
        <TelaCheia titulo="Radar Promo" descricao={`Esta página é só para administradores. Você entrou como ${eu.nome}.`}>
          <Link className={cn(buttonVariants({ size: "lg" }), "w-full no-underline")} href="/">Voltar para as ofertas</Link>
        </TelaCheia>
      ) : <Painel eu={eu} />;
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
      <header className="border-b bg-background">
        <div className="flex items-center gap-4 px-4 py-4 md:px-6">
          <h1 className="flex items-center gap-2 font-heading text-base font-semibold whitespace-nowrap">
            <Ic n="radar" className="size-5 text-primary dark:text-sidebar-primary" /><span className="max-sm:sr-only">Radar Promo</span>
            <Badge variant="secondary"><Ic n="escudo" />Admin</Badge>
          </h1>
          <div className="ml-auto flex gap-2 [&_.rot]:max-md:sr-only">
            <Button variant="outline" className="max-md:size-8 max-md:px-0" onClick={carregar} title="Recarregar os números">
              <Ic n="atualizar" /><span className="rot">Atualizar</span>
            </Button>
            <Link className={cn(buttonVariants({ variant: "outline" }), "no-underline max-md:size-8 max-md:px-0")} href="/">
              <Ic n="esq" /><span className="rot">Voltar ao site</span>
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-10 md:px-6">
        {falha && <Aviso tom="aviso" className="mt-0 mb-4">{falha}</Aviso>}
        {!dados ? !falha && <Carregando tela /> : (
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

function Uso({ l, onColetou }: { l: Limites; onColetou: () => void }) {
  const { banco, conexoes, coletor } = l;
  const atrasado = coletor.minutos == null || coletor.minutos > COLETA_ATRASADA_MIN;
  const actions = l.repo ? `https://github.com/${l.repo}/actions` : null;
  const tabelas = usePaginado(l.tabelas);
  return (
    <Secao titulo="Uso dos planos grátis">
      <Cards>
        <CardNum titulo="Banco (Supabase)">
          <Num>{mb(banco.usado)} <small>de {mb(banco.limite)}</small></Num>
          <Barra frac={banco.usado / banco.limite} />
          <Sub>
            {banco.dias_restantes == null ? "Sem ofertas novas nos últimos 14 dias para estimar o crescimento."
              : <>Cresce ~{kb(banco.crescimento_dia)} por dia ({n(banco.ofertas_dia)} posts/dia). {banco.dias_restantes > 3650
                ? "Nesse ritmo, não enche em menos de 10 anos."
                : <>Nesse ritmo, enche em ~{prazo(banco.dias_restantes)}.</>}</>}
          </Sub>
        </CardNum>
        <CardNum titulo="Coletor (GitHub Actions)">
          <Num ruim={atrasado}>{coletor.ultima ? quando(coletor.ultima) : "nunca"}</Num>
          <Sub>
            {atrasado
              ? <>Passou de {COLETA_ATRASADA_MIN} min sem coleta. Veja abaixo se o agendamento do GitHub continua ligado{actions && <> ou abra <a href={actions} target="_blank" rel="noreferrer">a aba Actions</a></>}.</>
              : <>Última coleta dos {coletor.ativos} canais ativos. Roda a cada hora{actions && <> · <a href={actions} target="_blank" rel="noreferrer">ver execuções</a></>}.</>}
          </Sub>
          {coletor.com_erro.length > 0 && <Atencao>Com erro na última coleta: {coletor.com_erro.join(", ")}</Atencao>}
        </CardNum>
        <CardNum titulo="Conexões com o banco">
          <Num>{conexoes.abertas} <small>de {conexoes.max}</small></Num>
          <Barra frac={conexoes.max ? conexoes.abertas / conexoes.max : 0} />
          <Sub>Inclui as conexões internas do Supabase. O site passa pelo pooler, então raramente chega perto do máximo.</Sub>
        </CardNum>
      </Cards>

      <ColetorGithub onTerminou={onColetou} />

      <CaixaTabela>
        <TableHeader>
          <TableRow>
            <TableHead>Tabela</TableHead><TableHead className="text-right">Linhas</TableHead><TableHead className="text-right">Espaço</TableHead>
            <TableHead className="w-1/3 min-w-32">Parte do banco</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tabelas.itens.map((t) => (
            <TableRow key={t.nome}>
              <TableCell><code>{t.nome}</code></TableCell>
              <TableCell className="text-right tabular-nums">{n(t.linhas)}</TableCell>
              <TableCell className="text-right tabular-nums">{kb(t.bytes)}</TableCell>
              <TableCell><Barra frac={banco.usado ? t.bytes / banco.usado : 0} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </CaixaTabela>
      <Paginas {...tabelas.nav} className="mt-4" />
      <Nota>
        Os planos grátis têm outros limites que só aparecem nos painéis de cada serviço: tráfego do Supabase (5 GB/mês)
        em Usage, e o uso do Vercel em Usage do projeto. Com o repositório público, o GitHub Actions não tem limite de minutos.
      </Nota>
    </Secao>
  );
}

function Usuarios({ lista, eu, ocupado, agir }: {
  lista: UsuarioAdmin[]; eu: Usuario; ocupado: number | null; agir: (u: UsuarioAdmin, a: "admin" | "sessoes" | "excluir") => void;
}) {
  const admins = lista.filter((u) => u.admin).length;
  const { itens, nav } = usePaginado(lista);
  return (
    <Secao titulo="Usuários" extra={`${lista.length} ${lista.length === 1 ? "conta" : "contas"} · ${admins} admin${admins === 1 ? "" : "s"}`}>
      <CaixaTabela>
        <TableHeader>
          <TableRow>
            <TableHead>Conta</TableHead><TableHead>Criada</TableHead><TableHead>Última visita</TableHead><TableHead className="text-right">Sessões</TableHead>
            <TableHead className="text-right">Meu PC</TableHead><TableHead className="text-right">Canais</TableHead><TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {itens.map((u) => {
            const souEu = u.id === eu.id;
            return (
              <TableRow key={u.id}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <strong>{u.nome}</strong>
                    {u.admin && <Badge variant="outline">admin</Badge>}
                    {souEu && <Badge variant="outline">você</Badge>}
                    {u.alertas_ativos && <Badge variant="outline" title="Alertas ligados"><Ic n="sino" /></Badge>}
                  </div>
                  <div className={apagado}>{u.email}</div>
                </TableCell>
                <TableCell className="tabular-nums">{new Date(u.criado_em).toLocaleDateString("pt-BR")}</TableCell>
                <TableCell className="tabular-nums">{u.ultima_visita ? quando(u.ultima_visita) : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{u.sessoes}</TableCell>
                <TableCell className="text-right tabular-nums">{u.itens_pc}</TableCell>
                <TableCell className="text-right tabular-nums">{u.canais}</TableCell>
                <TableCell className="text-right">
                  {souEu ? <span className={apagado}>—</span> : (
                    <div className="inline-flex justify-end gap-1">
                      <Button variant="outline" size="sm" disabled={ocupado === u.id} onClick={() => agir(u, "admin")}>
                        {u.admin ? "Tirar admin" : "Tornar admin"}
                      </Button>
                      <Button variant="outline" size="sm" disabled={ocupado === u.id || !u.sessoes} onClick={() => agir(u, "sessoes")}
                        title="Desconecta a conta em todos os aparelhos"><Ic n="sair" />Sessões</Button>
                      <Button variant="outline" size="icon-sm" className="hover:border-destructive/40 hover:bg-destructive-muted hover:text-destructive"
                        disabled={ocupado === u.id} onClick={() => agir(u, "excluir")}
                        title="Excluir conta" aria-label={`Excluir a conta de ${u.nome}`}><Ic n="lixo" /></Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </CaixaTabela>
      <Paginas {...nav} className="mt-4" />
    </Secao>
  );
}

type RespColetor = ({ configurado: true } & EstadoColetor) | { configurado: false; repo: string | null };
type Execucao = EstadoColetor["execucoes"][number];

const STATUS: Record<string, [string, TipoEstado]> = {
  queued: ["Na fila", "fila"], pending: ["Na fila", "fila"], waiting: ["Na fila", "fila"], requested: ["Na fila", "fila"],
  in_progress: ["Rodando", "rodando"], success: ["Ok", "ok"], failure: ["Falhou", "erro"], cancelled: ["Cancelada", "neutro"],
  timed_out: ["Passou do tempo", "erro"], skipped: ["Pulada", "neutro"],
};
const statusDe = (x: Execucao): [string, TipoEstado] => STATUS[x.ativa ? x.status : (x.conclusao ?? "")] ?? [x.conclusao ?? x.status, "neutro"];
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

  if (!g) return erro ? <Aviso tom="aviso" className="mt-0 mb-4">{erro}</Aviso> : null;
  if (!g.configurado) {
    return (
      <Card className="mb-4">
        <CardContent><Sub>
          <strong className="text-foreground">Rodar o coletor por aqui:</strong> crie um{" "}
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">token fine-grained</a>{" "}
          só para o repositório {g.repo ?? "do projeto"}, com a permissão <em>Actions: Read and write</em>, e coloque no Vercel
          como <code>GITHUB_TOKEN</code>. Depois, faça um Redeploy.
        </Sub></CardContent>
      </Card>
    );
  }

  const ligado = g.estado === "active";
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Execuções no GitHub</CardTitle>
        <CardDescription><Estado e={ligado ? "ok" : "erro"}>{ligado ? "Agendamento ligado" : "Agendamento desligado"}</Estado></CardDescription>
        <CardAction className="flex gap-2">
          {!ligado && (
            <Button variant="outline" size="sm" disabled={ocupado} onClick={() => acao("reativar")}><Ic n="atualizar" />Reativar</Button>
          )}
          <Button size="sm" disabled={ocupado || !ligado || rodando || esperando} onClick={() => acao("rodar")}
            title={rodando ? "Já tem uma execução rodando" : "Dispara o coletor agora no GitHub Actions"}>
            {rodando || esperando ? <Shimmer texto="Coletando…" /> : <><Ic n="antena" />Rodar agora</>}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      {(!ligado || aviso || erro) && (
        <div className="flex flex-col gap-1">
          {!ligado && (
            <Atencao>{g.estado === "disabled_inactivity"
              ? "O GitHub desligou o agendamento porque o repositório ficou 60 dias sem commits."
              : "O agendamento foi desligado no GitHub."} Enquanto estiver assim, as ofertas não são atualizadas.</Atencao>
          )}
          {aviso && <Sub>{aviso}</Sub>}
          {erro && <Atencao>{erro}</Atencao>}
        </div>
      )}
      {g.execucoes.length > 0 && (
        <CaixaTabela>
          <TableHeader>
            <TableRow>
              <TableHead>Status</TableHead><TableHead>Tipo</TableHead><TableHead>Quando</TableHead>
              <TableHead className="text-right">Duração</TableHead><TableHead className="text-right">Log</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {g.execucoes.map((x) => {
              const [rot, e] = statusDe(x);
              return (
                <TableRow key={x.id}>
                  <TableCell><Estado e={e}>{rot}</Estado></TableCell>
                  <TableCell>{x.manual ? "Manual" : "Agendada"}</TableCell>
                  <TableCell className="tabular-nums">{quando(x.criada)}</TableCell>
                  <TableCell className="text-right tabular-nums">{x.ativa ? "—" : duracao(x.segundos)}</TableCell>
                  <TableCell className="text-right">
                    <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1">ver <Ic n="externo" className="size-3" /></a>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </CaixaTabela>
      )}
      </CardContent>
    </Card>
  );
}
