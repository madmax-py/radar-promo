"use client";
/** Tela de canais: colar o link de um canal do Telegram, ver a prévia do que ele traz e adicionar ao catálogo. */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import type { CanalLista, Teste } from "@/lib/canais";
import { cn } from "@/lib/utils";
import type { EstadoColeta } from "@/lib/coletor";
import { Ic } from "./Icones";
import { Aviso, Carregando, MsgErro, Shimmer } from "./Pecas";
import { PainelCorpo, PainelTopo } from "./Painel";
import { api, brl, quando } from "./util";

type Resp = { ok: boolean; erro?: string };
type Lista = { canais: CanalLista[]; lojas: string[]; coleta: EstadoColeta };

export function CanaisPainel({ logado, onPedirLogin, onMudou }: {
  logado: boolean; onPedirLogin: () => void; onMudou: () => void;
}) {
  const [canais, setCanais] = useState<CanalLista[] | null>(null);
  const [lojas, setLojas] = useState<string[]>([]);
  const [coleta, setColeta] = useState<EstadoColeta | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; msg: string } | null>(null);
  const rodavaAntes = useRef(false);

  const aplicar = useCallback((r: Lista) => {
    setCanais(r.canais);
    setLojas(r.lojas);
    setColeta(r.coleta);
    if (rodavaAntes.current && !r.coleta.rodando) {
      // a coleta de todos acabou enquanto a tela estava aberta
      const { novas, erros, total } = r.coleta;
      setAviso({
        tipo: erros ? "erro" : "ok",
        msg: `Coleta concluída: ${novas} oferta${novas === 1 ? "" : "s"} nova${novas === 1 ? "" : "s"} em ${total} canais` +
          (erros ? ` (${erros} com erro, veja abaixo).` : "."),
      });
      onMudou();
    }
    rodavaAntes.current = r.coleta.rodando;
  }, [onMudou]);
  const recarregar = useCallback(() => api<Lista>("/api/canais").then(aplicar), [aplicar]);
  useEffect(() => {
    api<Lista>("/api/canais").then(aplicar).catch(() => {});
  }, [aplicar]);

  // enquanto a coleta de todos roda, acompanha o progresso
  const rodando = !!coleta?.rodando;
  useEffect(() => {
    if (!rodando) return;
    const t = setInterval(() => api<Lista>("/api/canais").then(aplicar).catch(() => {}), 2000);
    return () => clearInterval(t);
  }, [rodando, aplicar]);

  async function coletarTodos() {
    setAviso(null);
    const r = await api<Resp & { coleta?: EstadoColeta }>("/api/canais/coletar-todos", { method: "POST" }).catch(() => null);
    if (!r?.ok) setAviso({ tipo: "erro", msg: r?.erro ?? "Não consegui falar com o servidor." });
    recarregar().catch(() => {});
  }

  // depois de adicionar um canal, a primeira coleta roda em segundo plano: atualiza a lista algumas vezes
  const acompanhar = useCallback(() => {
    for (const s of [6, 15, 30]) {
      setTimeout(() => {
        recarregar().catch(() => {});
        onMudou();
      }, s * 1000);
    }
  }, [recarregar, onMudou]);

  return (
    <>
      <PainelTopo icone="antena" descricao={<>
        O coletor lê a prévia pública <code>t.me/s/&lt;canal&gt;</code> de cada canal desta lista a cada hora.
        Adicione canais de promoção para enriquecer o catálogo: a lista vale para todas as contas.
      </>}>Canais do Telegram</PainelTopo>
      <PainelCorpo>
      {logado ? (
        <NovoCanal lojas={lojas} onAdicionado={(nome) => {
          setAviso({ tipo: "ok", msg: `${nome} adicionado. Buscando as primeiras ofertas…` });
          recarregar().catch(() => {});
          acompanhar();
        }} />
      ) : (
        <div className="flex flex-wrap items-center gap-4 rounded-lg border p-4">
          <p className="min-w-56 flex-1 text-sm text-muted-foreground">Conhece um canal de promoções que não está aqui? Entre na sua conta para adicionar.</p>
          <Button className="max-md:w-full" onClick={onPedirLogin}><Ic n="mais" />Adicionar canal</Button>
        </div>
      )}
      {aviso && <Aviso key={aviso.msg} tom={aviso.tipo === "ok" ? "ok" : "erro"}>{aviso.msg}</Aviso>}
      <div className="mt-6 mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-baseline gap-2 font-heading text-base font-medium">
          Na lista {canais && <span className="text-sm font-normal text-muted-foreground">{canais.filter((c) => c.ativo).length} ativos de {canais.length}</span>}
        </h3>
        {rodando && coleta ? (
          <span className="flex min-w-0 flex-col items-end gap-1 text-xs" role="status">
            <Shimmer texto={coleta.total && coleta.feitos >= coleta.total
              ? `Finalizando${coleta.atual ? ` · ${coleta.atual}` : ""}`
              : `Coletando ${coleta.feitos + 1} de ${coleta.total || "…"}${coleta.atual ? ` · ${coleta.atual}` : ""}`} />
            <Progress value={coleta.total ? (coleta.feitos / coleta.total) * 100 : 0} className="w-32 md:w-48" />
          </span>
        ) : logado && (
          <Button variant="outline" size="sm" onClick={coletarTodos} disabled={!canais?.some((c) => c.ativo)}
            title="Busca agora as mensagens mais recentes de todos os canais ativos">
            <Ic n="atualizar" />Coletar todos
          </Button>
        )}
      </div>
      {!canais ? <Carregando /> : canais.map((c) => (
        <LinhaCanal key={c.id} c={c} lojas={lojas} bloqueado={rodando} logado={logado}
          onMudou={(msg, tipo = "ok") => {
            if (msg) setAviso({ tipo, msg });
            recarregar().catch(() => {});
            onMudou();
          }} />
      ))}
      </PainelCorpo>
    </>
  );
}

const SELECT_CAMPO = "w-full";

function NovoCanal({ lojas, onAdicionado }: { lojas: string[]; onAdicionado: (nome: string) => void }) {
  const [entrada, setEntrada] = useState("");
  const [nome, setNome] = useState("");
  const [loja, setLoja] = useState("");
  const [teste, setTeste] = useState<Teste | null>(null);
  const [ocupado, setOcupado] = useState<"" | "testando" | "salvando">("");
  const [erroSalvar, setErroSalvar] = useState("");

  async function testar(e?: FormEvent) {
    e?.preventDefault();
    if (!entrada.trim()) return;
    setOcupado("testando");
    setErroSalvar("");
    try {
      const t = await api<Teste>("/api/canais/testar", { method: "POST", json: { entrada, loja_padrao: loja || null } });
      setTeste(t);
      if (t.ok) setNome((n) => n || (t.titulo ?? t.username));
    } catch {
      setTeste({ ok: false, erro: "Não consegui falar com o servidor." });
    } finally {
      setOcupado("");
    }
  }

  async function adicionar() {
    setOcupado("salvando");
    try {
      const r = await api<Resp>("/api/canais", { method: "POST", json: { entrada, nome, loja_padrao: loja || null } });
      if (!r.ok) return setErroSalvar(r.erro ?? "Não deu para adicionar.");
      onAdicionado(nome || entrada);
      setEntrada("");
      setNome("");
      setLoja("");
      setTeste(null);
    } finally {
      setOcupado("");
    }
  }

  const podeAdicionar = teste?.ok && !teste.ja_existe && teste.ofertas > 0;
  return (
    <div className="rounded-lg border p-4">
      <form className="flex flex-wrap items-end gap-4" onSubmit={testar}>
        <div className="grid min-w-56 basis-full gap-2 md:flex-1 md:basis-auto">
          <Label htmlFor="cn-entrada">Link ou @ do canal</Label>
          <Input id="cn-entrada" type="text" required placeholder="t.me/nome_do_canal ou @nome_do_canal"
            value={entrada} onChange={(e) => { setEntrada(e.target.value); setNome(""); setTeste(null); setErroSalvar(""); }} />
        </div>
        <div className="grid flex-1 gap-2 md:flex-none">
          <Label htmlFor="cn-loja">Loja padrão</Label>
          <NativeSelect id="cn-loja" className={SELECT_CAMPO} value={loja} onChange={(e) => { setLoja(e.target.value); setTeste(null); }}
            title="Para canais de uma loja só: a loja usada quando o link do post não deixa claro">
            <NativeSelectOption value="">Detectar pelo link</NativeSelectOption>
            {lojas.map((l) => <NativeSelectOption key={l}>{l}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline" disabled={!!ocupado || !entrada.trim()}>
          {ocupado === "testando" ? <Shimmer texto="Abrindo…" /> : "Ver prévia"}
        </Button>
      </form>

      {teste && !teste.ok && <MsgErro>{teste.erro}</MsgErro>}
      {teste?.ok && (
        <div className="mt-4 border-t pt-4 t-entrar">
          <div>
            <b className="font-medium">{teste.titulo ?? teste.username}</b>{" "}
            <a href={`https://t.me/s/${teste.username}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-muted-foreground no-underline hover:text-foreground hover:underline">
              @{teste.username} <Ic n="externo" className="size-3.5" />
            </a>
            <div className="text-sm text-muted-foreground">
              {teste.ofertas
                ? `${teste.ofertas} de ${teste.mensagens} mensagens recentes viraram oferta com preço.`
                : `Nenhuma das ${teste.mensagens} mensagens recentes tem um preço que eu consiga ler.`}
            </div>
          </div>
          {teste.ja_existe && <Aviso tom="erro">Esse canal já está na lista ({teste.ja_existe.nome}).</Aviso>}
          {teste.exemplos.length > 0 && (
            <ul className="mt-4 flex flex-col divide-y">
              {teste.exemplos.map((x, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2 text-sm t-surgir">
                  <span className="truncate" title={x.titulo}>{x.titulo || "(sem título)"}</span>
                  <b className="col-start-2 row-span-2 self-center font-semibold tabular-nums">{brl(x.preco)}</b>
                  <span className="row-start-2 text-xs text-muted-foreground">{x.categoria}{x.loja ? ` · ${x.loja}` : ""} · {quando(x.data)}</span>
                </li>
              ))}
            </ul>
          )}
          {podeAdicionar && (
            <div className="mt-4 flex flex-wrap items-end gap-4 md:flex-nowrap">
              <div className="grid flex-1 gap-2">
                <Label htmlFor="cn-nome">Nome na lista</Label>
                <Input id="cn-nome" type="text" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
              </div>
              <Button className="max-md:w-full" onClick={adicionar} disabled={!!ocupado}>
                <Ic n="mais" />{ocupado === "salvando" ? <Shimmer texto="Adicionando…" /> : "Adicionar canal"}
              </Button>
            </div>
          )}
          {erroSalvar && <MsgErro>{erroSalvar}</MsgErro>}
        </div>
      )}
    </div>
  );
}

const PONTO = { pausado: "bg-input", erro: "bg-destructive", ok: "bg-success", novo: "bg-warning" } as const;

function LinhaCanal({ c, lojas, bloqueado, logado, onMudou }: {
  c: CanalLista; lojas: string[]; bloqueado: boolean; logado: boolean; onMudou: (msg?: string, tipo?: "ok" | "erro") => void;
}) {
  const [modo, setModo] = useState<"" | "editar" | "remover">("");
  const [nome, setNome] = useState(c.nome);
  const [loja, setLoja] = useState(c.loja_padrao ?? "");
  const [apagarOfertas, setApagarOfertas] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function chamar(url: string, init: Parameters<typeof api>[1], sucesso?: (r: Resp & Record<string, unknown>) => string) {
    setOcupado(true);
    try {
      const r = await api<Resp & Record<string, unknown>>(url, init);
      if (!r.ok) return onMudou(r.erro, "erro");
      setModo("");
      onMudou(sucesso?.(r));
    } finally {
      setOcupado(false);
    }
  }

  const status = !c.ativo ? "pausado" : c.ultimo_erro ? "erro" : c.ultima_coleta ? "ok" : "novo";
  const coletando = ocupado && !modo;
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-2 border-b py-4 t-surgir md:grid-cols-[minmax(0,1fr)_auto]">
      <div className={cn("flex min-w-0 flex-col gap-1", !c.ativo && "opacity-60")}>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={cn("size-2 shrink-0 rounded-full", PONTO[status])}
            title={{ pausado: "Coleta pausada", erro: "A última coleta deu erro", ok: "Coletando", novo: "Ainda não coletado" }[status]} />
          <b className="font-medium">{c.nome}</b>
          <a href={`https://t.me/s/${c.username}`} target="_blank" rel="noopener noreferrer"
            className="text-xs text-muted-foreground no-underline hover:text-foreground hover:underline">@{c.username}</a>
          {c.loja_padrao && <Badge variant="outline">{c.loja_padrao}</Badge>}
        </div>
        <div className="text-xs text-muted-foreground">
          {c.ofertas.toLocaleString("pt-BR")} ofertas
          {c.ultima_oferta && <> · última {quando(c.ultima_oferta)}</>}
          {c.ultima_coleta && <> · coletado {quando(c.ultima_coleta)}</>}
          {c.criado_por_nome && <> · adicionado por {c.criado_por_nome}</>}
        </div>
        {c.ultimo_erro && c.ativo && (
          <div className="flex items-start gap-2 text-xs text-destructive [&>svg]:size-3.5"><Ic n="aviso" />{c.ultimo_erro}</div>
        )}
      </div>
      {logado && <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={ocupado || bloqueado || !c.ativo} title="Buscar as mensagens mais recentes agora"
          onClick={() => chamar(`/api/canais/${c.id}/coletar`, { method: "POST" }, (r) => `${c.nome}: ${r.novas} ofertas novas.`)}>
          <Ic n="atualizar" className={cn(coletando && "animate-spin")} />{coletando ? <Shimmer texto="Coletando…" /> : "Coletar"}
        </Button>
        {c.pode_editar && (
          <>
            <Label title={c.ativo ? "Pausar a coleta deste canal" : "Voltar a coletar"}>
              <Switch checked={c.ativo} disabled={ocupado}
                onCheckedChange={(v) => chamar(`/api/canais/${c.id}`, { method: "PATCH", json: { ativo: v } })} /> Ativo
            </Label>
            <Button variant={modo === "editar" ? "secondary" : "outline"} size="icon-sm" title="Editar" aria-label="Editar"
              onClick={() => setModo(modo === "editar" ? "" : "editar")}><Ic n="lapis" /></Button>
            <Button variant={modo === "remover" ? "secondary" : "outline"} size="icon-sm" title="Remover" aria-label="Remover"
              onClick={() => setModo(modo === "remover" ? "" : "remover")}><Ic n="lixo" /></Button>
          </>
        )}
      </div>}
      {modo === "editar" && (
        <form className="col-span-full flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm t-entrar" onSubmit={(e) => {
          e.preventDefault();
          chamar(`/api/canais/${c.id}`, { method: "PATCH", json: { nome, loja_padrao: loja || null } }, () => "Canal atualizado.");
        }}>
          <Input className="basis-full md:flex-1 md:basis-auto" type="text" maxLength={80} required
            value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome" />
          <NativeSelect value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja padrão">
            <NativeSelectOption value="">Detectar pelo link</NativeSelectOption>
            {lojas.map((l) => <NativeSelectOption key={l}>{l}</NativeSelectOption>)}
          </NativeSelect>
          <Button type="submit" disabled={ocupado}>Salvar</Button>
          <Button type="button" variant="outline" onClick={() => setModo("")}>Cancelar</Button>
        </form>
      )}
      {modo === "remover" && (
        <div className="col-span-full flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 p-2 text-sm t-entrar">
          <span>Remover <b className="font-medium">{c.nome}</b> da lista?</span>
          {c.ofertas > 0 && (
            <Label className="order-2 basis-full py-1 leading-snug font-normal">
              <Checkbox checked={apagarOfertas} onCheckedChange={setApagarOfertas} />
              Apagar também as {c.ofertas.toLocaleString("pt-BR")} ofertas (e o histórico de preço) que vieram dele
            </Label>
          )}
          <Button variant="destructive" className="order-3" disabled={ocupado}
            onClick={() => chamar(`/api/canais/${c.id}${apagarOfertas ? "?ofertas=1" : ""}`, { method: "DELETE" },
              (r) => `${c.nome} removido${r.ofertas_apagadas ? `, junto com ${r.ofertas_apagadas} ofertas` : ""}.`)}>
            Remover
          </Button>
          <Button variant="outline" className="order-3" onClick={() => setModo("")}>Cancelar</Button>
        </div>
      )}
    </div>
  );
}
