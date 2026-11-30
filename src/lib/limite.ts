/** Limite simples de tentativas em memória (contra adivinhar senha). Zera quando o servidor reinicia. */
const tentativas = new Map<string, number[]>();

export function estourou(chave: string, max = 10, janelaMs = 15 * 60_000): boolean {
  const agora = Date.now();
  const lista = (tentativas.get(chave) ?? []).filter((t) => agora - t < janelaMs);
  lista.push(agora);
  tentativas.set(chave, lista);
  return lista.length > max;
}

export function zerar(chave: string) {
  tentativas.delete(chave);
}
