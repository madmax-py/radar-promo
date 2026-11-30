/**
 * Limite de requisições em memória, por chave (ex.: "ofertas:1.2.3.4"). Zera quando o servidor reinicia.
 * No Vercel cada instância tem a sua contagem, então é uma trava de "melhor esforço": segura quem martela
 * o site (que tende a cair na mesma instância), mas não é um limite exato.
 */
const tentativas = new Map<string, number[]>();
const MAX_CHAVES = 20_000;

function faxina(agora: number) {
  // apaga as chaves sem nada na última hora; se ainda estiver grande, começa do zero
  for (const [k, l] of tentativas) if (!l.length || agora - l[l.length - 1] > 60 * 60_000) tentativas.delete(k);
  if (tentativas.size > MAX_CHAVES) tentativas.clear();
}

export interface Contagem {
  estourou: boolean;
  /** true só na primeira requisição acima do limite dentro da janela (para registrar o bloqueio uma vez). */
  primeiroBloqueio: boolean;
  /** segundos até liberar de novo */
  espera: number;
}

export function contar(chave: string, max: number, janelaMs: number): Contagem {
  const agora = Date.now();
  if (tentativas.size > MAX_CHAVES) faxina(agora);
  const lista = (tentativas.get(chave) ?? []).filter((t) => agora - t < janelaMs);
  lista.push(agora);
  tentativas.set(chave, lista);
  const estourou = lista.length > max;
  return {
    estourou,
    primeiroBloqueio: lista.length === max + 1,
    espera: estourou ? Math.max(1, Math.ceil((lista[lista.length - 1 - max] + janelaMs - agora) / 1000)) : 0,
  };
}

/** Atalho para o login e o cadastro (contra adivinhar senha). */
export function estourou(chave: string, max = 10, janelaMs = 15 * 60_000): boolean {
  return contar(chave, max, janelaMs).estourou;
}

export function zerar(chave: string) {
  tentativas.delete(chave);
}
