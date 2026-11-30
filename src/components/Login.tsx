"use client";
import { useState, type FormEvent } from "react";
import { Ic } from "./Icones";
import { Fechar } from "./Pecas";
import { api } from "./util";

interface Props {
  onEntrou: () => void;
  /** dentro de um Painel (o site continua aberto atrás); sem isso, ocupa a página inteira */
  modal?: { motivo?: string; onFechar: () => void };
}

export function Login({ onEntrou, modal }: Props) {
  const [modo, setModo] = useState<"entrar" | "cadastro">("entrar");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setOcupado(true);
    try {
      const r = await api<{ ok: boolean; erro?: string }>(`/api/auth/${modo}`, { method: "POST", json: { nome, email, senha } });
      if (r.ok) onEntrou();
      else setErro(r.erro ?? "Não deu certo.");
    } catch {
      setErro("Não consegui falar com o servidor.");
    } finally {
      setOcupado(false);
    }
  }

  const cadastro = modo === "cadastro";
  const descricao = cadastro
    ? "Crie sua conta. Seu Meu PC, seus alertas e os canais que você adicionar ficam salvos nela."
    : modal
      ? modal.motivo ?? "Entre para guardar o Meu PC e os alertas na sua conta e para adicionar canais."
      : "Entre na sua conta para continuar.";
  const campos = (
    <>
      {cadastro && (
        <label className="rot">Nome
          <input className="campo" type="text" autoComplete="name" required maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
      )}
      <label className="rot">E-mail
        <input className="campo" type="email" autoComplete="email" required autoFocus={!!modal} value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="rot">Senha
        <input className="campo" type="password" autoComplete={cadastro ? "new-password" : "current-password"} required
          minLength={cadastro ? 8 : undefined} value={senha} onChange={(e) => setSenha(e.target.value)} />
        {cadastro && <span className="nota">Pelo menos 8 caracteres.</span>}
      </label>
      {erro && <p className="mt-erro" role="alert">{erro}</p>}
      <button className="btn pri" disabled={ocupado}>{ocupado ? "Aguarde…" : cadastro ? "Criar conta" : "Entrar"}</button>
      <p className="nota login-troca">
        {cadastro ? "Já tem conta? " : "Primeira vez aqui? "}
        <button type="button" className="ver" onClick={() => { setModo(cadastro ? "entrar" : "cadastro"); setErro(""); }}>
          {cadastro ? "Entrar" : "Criar conta"}
        </button>
      </p>
    </>
  );

  if (modal) {
    return (
      <>
        <div className="p-topo"><h2><Ic n="entrar" />{cadastro ? "Criar conta" : "Entrar"}</h2><Fechar onClick={modal.onFechar} /></div>
        <p className="desc">{descricao}</p>
        <form className="login-form" onSubmit={enviar}>{campos}</form>
      </>
    );
  }
  return (
    <main className="login">
      <form className="login-caixa" onSubmit={enviar}>
        <h1 className="marca"><Ic n="radar" />Radar de Promoções</h1>
        <p className="desc">{descricao}</p>
        {campos}
      </form>
    </main>
  );
}
