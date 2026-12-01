"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Ic } from "./Icones";
import { MsgErro } from "./Pecas";
import { PainelCorpo, PainelTopo } from "./Painel";
import { api } from "./util";

interface Props {
  onEntrou: () => void;
  /** dentro de um Painel (o site continua aberto atrás); sem isso, ocupa a página inteira */
  modal?: { motivo?: string };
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
  const form = (
    <form className="flex flex-col gap-4" onSubmit={enviar}>
      {cadastro && (
        <div className="grid gap-2">
          <Label htmlFor="login-nome">Nome</Label>
          <Input id="login-nome" type="text" autoComplete="name" required maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="login-email">E-mail</Label>
        <Input id="login-email" type="email" autoComplete="email" required autoFocus={!!modal} value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="login-senha">Senha</Label>
        <Input id="login-senha" type="password" autoComplete={cadastro ? "new-password" : "current-password"} required
          minLength={cadastro ? 8 : undefined} value={senha} onChange={(e) => setSenha(e.target.value)} />
        {cadastro && <span className="text-xs text-muted-foreground">Pelo menos 8 caracteres.</span>}
      </div>
      {erro && <MsgErro className="mt-0">{erro}</MsgErro>}
      <Button type="submit" className="w-full" disabled={ocupado}>{ocupado ? "Aguarde…" : cadastro ? "Criar conta" : "Entrar"}</Button>
      <p className="text-center text-sm text-muted-foreground">
        {cadastro ? "Já tem conta? " : "Primeira vez aqui? "}
        <Button type="button" variant="link" className="h-auto p-0 dark:text-sidebar-primary" onClick={() => { setModo(cadastro ? "entrar" : "cadastro"); setErro(""); }}>
          {cadastro ? "Entrar" : "Criar conta"}
        </Button>
      </p>
    </form>
  );

  if (modal) {
    return (
      <>
        <PainelTopo icone="entrar" descricao={descricao}>{cadastro ? "Criar conta" : "Entrar"}</PainelTopo>
        <PainelCorpo>{form}</PainelCorpo>
      </>
    );
  }
  return <TelaCheia titulo="Radar de Promoções" descricao={descricao}>{form}</TelaCheia>;
}

/** Caixa no meio da tela (login e "só para administradores"). */
export function TelaCheia({ titulo, descricao, children }: { titulo: string; descricao: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center p-4 md:p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ic n="radar" className="size-5 text-primary dark:text-sidebar-primary" />{titulo}
          </CardTitle>
          <CardDescription>{descricao}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}
