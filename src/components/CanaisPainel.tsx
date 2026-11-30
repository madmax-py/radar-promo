"use client";
/** Tela de canais: colar o link de um canal do Telegram, ver a prévia do que ele traz e adicionar ao catálogo. */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { CanalLista, Teste } from "@/lib/canais";
import type { EstadoColeta } from "@/lib/coletor";
import { Ic } from "./Icones";
import { Fechar, Shimmer } from "./Pecas";
import { api, brl, quando } from "./util";

type Resp = { ok: boolean; erro?: string };
type Lista = { canais: CanalLista[]; lojas: string[]; coleta: EstadoColeta };

export function CanaisPainel({ logado, onPedirLogin, onFechar, onMudou }: {
  logado: boolean; onPedirLogin: () => void; onFechar: () => void; onMudou: () => void;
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
      <div className="p-topo"><h2><Ic n="antena" />Canais do Telegram</h2><Fechar onClick={onFechar} /></div>
      <p className="desc">
        O coletor lê a prévia pública <code>t.me/s/&lt;canal&gt;</code> de cada canal desta lista a cada 15 minutos.
        Adicione canais de promoção para enriquecer o catálogo: a lista vale para todas as contas.
      </p>
      {logado ? (
        <NovoCanal lojas={lojas} onAdicionado={(nome) => {
          setAviso({ tipo: "ok", msg: `${nome} adicionado. Buscando as primeiras ofertas…` });
          recarregar().catch(() => {});
          acompanhar();
        }} />
      ) : (
        <div className="cn-novo cn-convite">
          <p>Conhece um canal de promoções que não está aqui? Entre na sua conta para adicionar.</p>
          <button className="btn pri" onClick={onPedirLogin}><Ic n="mais" />Adicionar canal</button>
        </div>
      )}
      {aviso && <p key={aviso.msg} className={aviso.tipo === "ok" ? "cn-aviso ok" : "cn-aviso erro"} role="status">{aviso.msg}</p>}
      <div className="cn-titulo">
        <h3>Na lista {canais && <span className="meta">{canais.filter((c) => c.ativo).length} ativos de {canais.length}</span>}</h3>
        {rodando && coleta ? (
          <span className="cn-progresso" role="status">
            <Shimmer texto={coleta.total && coleta.feitos >= coleta.total
              ? `Finalizando${coleta.atual ? ` · ${coleta.atual}` : ""}`
              : `Coletando ${coleta.feitos + 1} de ${coleta.total || "…"}${coleta.atual ? ` · ${coleta.atual}` : ""}`} />
            <span className="cn-barra"><span style={{ width: `${coleta.total ? (coleta.feitos / coleta.total) * 100 : 0}%` }} /></span>
          </span>
        ) : logado && (
          <button className="btn sm" onClick={coletarTodos} disabled={!canais?.some((c) => c.ativo)}
            title="Busca agora as mensagens mais recentes de todos os canais ativos">
            <Ic n="atualizar" />Coletar todos
          </button>
        )}
      </div>
      {!canais ? <p className="nota"><Shimmer texto="Carregando…" /></p> : canais.map((c) => (
        <LinhaCanal key={c.id} c={c} lojas={lojas} bloqueado={rodando} logado={logado}
          onMudou={(msg, tipo = "ok") => {
            if (msg) setAviso({ tipo, msg });
            recarregar().catch(() => {});
            onMudou();
          }} />
      ))}
    </>
  );
}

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
    <div className="cn-novo">
      <form className="cn-form" onSubmit={testar}>
        <label className="rot cn-link">Link ou @ do canal
          <input className="campo" type="text" required placeholder="t.me/nome_do_canal ou @nome_do_canal" value={entrada}
            onChange={(e) => { setEntrada(e.target.value); setNome(""); setTeste(null); setErroSalvar(""); }} />
        </label>
        <label className="rot">Loja padrão
          <select className="campo" value={loja} onChange={(e) => { setLoja(e.target.value); setTeste(null); }}
            title="Para canais de uma loja só: a loja usada quando o link do post não deixa claro">
            <option value="">Detectar pelo link</option>
            {lojas.map((l) => <option key={l}>{l}</option>)}
          </select>
        </label>
        <button className="btn" disabled={!!ocupado || !entrada.trim()}>{ocupado === "testando" ? <Shimmer texto="Abrindo…" /> : "Ver prévia"}</button>
      </form>

      {teste && !teste.ok && <p className="mt-erro">{teste.erro}</p>}
      {teste?.ok && (
        <div className="cn-previa">
          <div className="cn-previa-topo">
            <div>
              <b>{teste.titulo ?? teste.username}</b>{" "}
              <a href={`https://t.me/s/${teste.username}`} target="_blank" rel="noopener noreferrer" className="sub">@{teste.username} <Ic n="externo" /></a>
              <div className="sub">
                {teste.ofertas
                  ? `${teste.ofertas} de ${teste.mensagens} mensagens recentes viraram oferta com preço.`
                  : `Nenhuma das ${teste.mensagens} mensagens recentes tem um preço que eu consiga ler.`}
              </div>
            </div>
          </div>
          {teste.ja_existe && <p className="cn-aviso erro">Esse canal já está na lista ({teste.ja_existe.nome}).</p>}
          {teste.exemplos.length > 0 && (
            <ul className="cn-exemplos">
              {teste.exemplos.map((x, i) => (
                <li key={i}>
                  <span className="cn-ex-tit" title={x.titulo}>{x.titulo || "(sem título)"}</span>
                  <span className="cn-ex-meta">{x.categoria}{x.loja ? ` · ${x.loja}` : ""} · {quando(x.data)}</span>
                  <b className="num">{brl(x.preco)}</b>
                </li>
              ))}
            </ul>
          )}
          {podeAdicionar && (
            <div className="cn-confirma">
              <label className="rot">Nome na lista
                <input className="campo" type="text" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
              </label>
              <button className="btn pri" onClick={adicionar} disabled={!!ocupado}>
                <Ic n="mais" />{ocupado === "salvando" ? <Shimmer texto="Adicionando…" /> : "Adicionar canal"}
              </button>
            </div>
          )}
          {erroSalvar && <p className="mt-erro">{erroSalvar}</p>}
        </div>
      )}
    </div>
  );
}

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
  return (
    <div className={`cn-linha${c.ativo ? "" : " pausado"}`}>
      <div className="cn-info">
        <div className="cn-nome">
          <span className={`cn-ponto ${status}`} title={{ pausado: "Coleta pausada", erro: "A última coleta deu erro", ok: "Coletando", novo: "Ainda não coletado" }[status]} />
          <b>{c.nome}</b>
          <a href={`https://t.me/s/${c.username}`} target="_blank" rel="noopener noreferrer" className="sub">@{c.username}</a>
          {c.loja_padrao && <span className="spec">{c.loja_padrao}</span>}
        </div>
        <div className="sub">
          {c.ofertas.toLocaleString("pt-BR")} ofertas
          {c.ultima_oferta && <> · última {quando(c.ultima_oferta)}</>}
          {c.ultima_coleta && <> · coletado {quando(c.ultima_coleta)}</>}
          {c.criado_por_nome && <> · adicionado por {c.criado_por_nome}</>}
        </div>
        {c.ultimo_erro && c.ativo && <div className="cn-erro"><Ic n="aviso" />{c.ultimo_erro}</div>}
      </div>
      {logado && <div className="acts cn-acts">
        <button className="btn sm" disabled={ocupado || bloqueado || !c.ativo} title="Buscar as mensagens mais recentes agora"
          onClick={() => chamar(`/api/canais/${c.id}/coletar`, { method: "POST" }, (r) => `${c.nome}: ${r.novas} ofertas novas.`)}>
          <span className={ocupado && !modo ? "gira" : undefined}><Ic n="atualizar" /></span>{ocupado && !modo ? <Shimmer texto="Coletando…" /> : "Coletar"}
        </button>
        {c.pode_editar && (
          <>
            <label className="chk" title={c.ativo ? "Pausar a coleta deste canal" : "Voltar a coletar"}>
              <input type="checkbox" checked={c.ativo} disabled={ocupado}
                onChange={(e) => chamar(`/api/canais/${c.id}`, { method: "PATCH", json: { ativo: e.target.checked } })} /> Ativo
            </label>
            <button className="btn sm ico" title="Editar" aria-label="Editar" onClick={() => setModo(modo === "editar" ? "" : "editar")}><Ic n="lapis" /></button>
            <button className="btn sm ico" title="Remover" aria-label="Remover" onClick={() => setModo(modo === "remover" ? "" : "remover")}><Ic n="lixo" /></button>
          </>
        )}
      </div>}
      {modo === "editar" && (
        <form className="cn-sub" onSubmit={(e) => {
          e.preventDefault();
          chamar(`/api/canais/${c.id}`, { method: "PATCH", json: { nome, loja_padrao: loja || null } }, () => "Canal atualizado.");
        }}>
          <input className="campo" type="text" maxLength={80} required value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome" />
          <select className="campo" value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja padrão">
            <option value="">Detectar pelo link</option>
            {lojas.map((l) => <option key={l}>{l}</option>)}
          </select>
          <button className="btn sm pri" disabled={ocupado}>Salvar</button>
          <button type="button" className="btn sm" onClick={() => setModo("")}>Cancelar</button>
        </form>
      )}
      {modo === "remover" && (
        <div className="cn-sub cn-remover">
          <span>Remover <b>{c.nome}</b> da lista?</span>
          {c.ofertas > 0 && (
            <label className="chk"><input type="checkbox" checked={apagarOfertas} onChange={(e) => setApagarOfertas(e.target.checked)} />
              Apagar também as {c.ofertas.toLocaleString("pt-BR")} ofertas (e o histórico de preço) que vieram dele</label>
          )}
          <button className="btn sm perigo" disabled={ocupado}
            onClick={() => chamar(`/api/canais/${c.id}${apagarOfertas ? "?ofertas=1" : ""}`, { method: "DELETE" },
              (r) => `${c.nome} removido${r.ofertas_apagadas ? `, junto com ${r.ofertas_apagadas} ofertas` : ""}.`)}>
            Remover
          </button>
          <button className="btn sm" onClick={() => setModo("")}>Cancelar</button>
        </div>
      )}
    </div>
  );
}
