/** Utilitários de texto compartilhados (equivalentes ao que o Python fazia com unicodedata/urlparse). */

/** Minúsculas sem acento (NFD sem as marcas combinantes). */
export function semAcento(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
}

/** Igual ao semAcento, mas sem mudar maiúsculas/minúsculas. */
export function tirarAcento(s: string): string {
  return s.normalize("NFD").replace(/\p{Mn}/gu, "");
}

/** Divide em linhas como o str.splitlines() do Python. */
export function linhas(s: string): string[] {
  const out = s.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

/** Remove duplicados mantendo a ordem. */
export function unicos<T>(lista: T[]): T[] {
  return [...new Set(lista)];
}

/** Arredonda como o round() do Python para n casas (o suficiente para os valores do site). */
export function arred(x: number, casas = 2): number {
  const f = 10 ** casas;
  return Math.round((x + Number.EPSILON * Math.sign(x)) * f) / f;
}

export interface PartesUrl {
  scheme: string;
  netloc: string;
  path: string;
  query: string;
  fragment: string;
}

/** Parecido com urllib.parse.urlparse: nunca lança erro, devolve partes vazias quando não reconhece. */
export function urlparse(url: string): PartesUrl {
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/s.exec(url ?? "");
  if (!m) {
    const s = /^([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/s.exec(url ?? "")!;
    return { scheme: "", netloc: "", path: s[1] ?? "", query: s[2] ?? "", fragment: s[3] ?? "" };
  }
  return { scheme: m[1].toLowerCase(), netloc: m[2] ?? "", path: m[3] ?? "", query: m[4] ?? "", fragment: m[5] ?? "" };
}

export function mediana(nums: number[]): number {
  const v = [...nums].sort((a, b) => a - b);
  const n = v.length;
  if (!n) throw new Error("mediana de lista vazia");
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

/** "R$ 1.234,56" */
export function brl(v: number): string {
  const [int, dec] = Math.abs(v).toFixed(2).split(".");
  return (v < 0 ? "-" : "") + "R$ " + int.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + dec;
}
