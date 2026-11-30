"""Transforma o texto de uma mensagem de promoção em dados estruturados.

Funciona com os formatos mais comuns dos canais brasileiros:
  "R$ 1259", "R$1.069,99", "R$ 2.663 no PIX com cupom: XYZ",
  "De R$ 999 por R$ 799", "Oferta a partir de R$249,99" / "Ou Parcelado R$279,99".
"""
import re
import unicodedata
from urllib.parse import urlparse

# ---------------------------------------------------------------- preço
_NUM = (r"(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?(?!\d)"     # formato americano: 2,239.99 ou 4,537
         r"|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?|\d+\.\d{1,2})")
RE_PRECO = re.compile(r"R\$\s*" + _NUM, re.I)
RE_DE_POR = re.compile(r"\bde\W{0,3}R\$\s*" + _NUM + r"[\s\S]{0,25}?\bpor\b\W{0,8}R\$\s*" + _NUM, re.I)  # "De: R$ 1.799 \n Por: R$ 1.169"


def _num(s: str) -> float:
    if re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d{1,2})?", s):  # 2,239.99 (vírgula separando o milhar)
        return float(s.replace(",", ""))
    if "," in s:                       # 1.069,99 ou 249,99
        return float(s.replace(".", "").replace(",", "."))
    if re.fullmatch(r"\d{1,3}(\.\d{3})+", s):  # 2.663
        return float(s.replace(".", ""))
    return float(s)                    # 1259 ou 1259.90


def extrair_preco(texto: str):
    """Retorna (preco, preco_antigo, forma) — forma: 'pix', 'avista', 'parcelado' ou None."""
    m = RE_DE_POR.search(texto)
    if m:
        antigo, atual = _num(m.group(1)), _num(m.group(2))
        linha = texto[m.start(): texto.find("\n", m.end()) if "\n" in texto[m.end():] else len(texto)]
        return atual, antigo, _forma(linha)

    candidatos = []
    for linha in texto.splitlines():
        for m in RE_PRECO.finditer(linha):
            l = linha.lower()
            peso = 0
            if "parcelado" in l or re.search(r"\d+\s*x\s*(de|sem)", l):
                peso = 2               # preço parcelado: só se não houver outro
            candidatos.append((peso, _num(m.group(1)), _forma(linha)))
    if not candidatos:
        return None, None, None
    candidatos.sort(key=lambda c: c[0])
    _, preco, forma = candidatos[0]
    return preco, None, forma


RE_EM_X = re.compile(r"R\$\s*" + _NUM + r"\s*em\s*(?:at[eé]\s*)?(\d{1,2})\s*x", re.I)   # R$ 3830 em 10x
RE_X_DE = re.compile(r"\b(\d{1,2})[ \t]*x[ \t]*(?:de[ \t]*)?R\$[ \t]*" + _NUM, re.I)                     # 12x de R$ 67,65


def extrair_parcelado(texto: str):
    """Valor total parcelado no cartão escrito no post: (total, parcelas) ou (None, None).

    Formatos: "R$ 3830 em 10x sem juros", "Ou Parcelado R$ 352,93", "12x de R$ 67,65"."""
    m = RE_EM_X.search(texto)
    if m:
        return _num(m.group(1)), int(m.group(2))
    m = RE_X_DE.search(texto)
    if m and int(m.group(1)) > 1:
        n = int(m.group(1))
        return round(n * _num(m.group(2)), 2), n
    for linha in texto.splitlines():
        if "parcelado" in linha.lower():
            p = RE_PRECO.search(linha)
            if p:
                return _num(p.group(1)), None
    return None, None


# Desconto do Pix nas lojas que anunciam o preço do Pix. Conferido nos sites em nov/2026:
# cartão = Pix / 0,85 na KaBuM, Pichau e Terabyte (em até 10–12x sem juros).
DESCONTO_PIX = {"KaBuM": 0.15, "Pichau": 0.15, "Terabyte": 0.15}


def estimar_parcelado(preco, forma, loja, parcelado_post=None):
    """(valor parcelado, estimado?). Usa o valor do post quando existe; senão estima pela loja.

    Nas outras lojas (Mercado Livre, Shopee, AliExpress...) o preço do post costuma ser o mesmo no cartão."""
    if preco is None:
        return None, True
    if parcelado_post:
        return parcelado_post, False
    if forma == "parcelado":
        return preco, False
    desconto = DESCONTO_PIX.get(loja)
    if desconto:
        return round(preco / (1 - desconto), 2), True
    return preco, True


def _forma(linha: str):
    l = linha.lower()
    if "pix" in l:
        return "pix"
    if "parcelado" in l or "sem juros" in l:
        return "parcelado"
    if "vista" in l:
        return "avista"
    return None


# ---------------------------------------------------------------- cupom
RE_CUPOM = re.compile(r"cupo(?:m|ns)\s*[:：]?\s*`?([A-Z0-9][A-Z0-9_\-]{3,})`?", re.I)


def extrair_cupom(texto: str):
    for m in RE_CUPOM.finditer(texto):
        c = m.group(1)
        if c.lower() in {"desta", "dessa", "aqui", "para", "resgate", "pagina", "página"}:
            continue
        if c.isupper() or any(ch.isdigit() for ch in c):
            return c
    return None


# ---------------------------------------------------------------- loja
DOMINIOS = {
    "shopee": "Shopee", "kabum": "KaBuM", "pichau": "Pichau", "pruuu.me": "Pichau",
    "terabyte": "Terabyte", "amazon": "Amazon", "amzn": "Amazon",
    "mercadolivre": "Mercado Livre", "mercadolibre": "Mercado Livre", "meli.la": "Mercado Livre",
    "aliexpress": "AliExpress", "magazineluiza": "Magalu", "magalu": "Magalu",
    "casasbahia": "Casas Bahia", "americanas": "Americanas", "carrefour": "Carrefour",
    "girafa": "Girafa", "fastshop": "Fast Shop", "inpower": "Inpower",
}


def detectar_loja(links, loja_padrao=None):
    for url in links:
        u = url.lower()
        # aoferta.net/xxxx-Kabum, -Terabyte etc.: a loja vem no fim do link curto
        if "aoferta.net" in u:
            sufixo = u.rsplit("-", 1)[-1]
            for chave, nome in DOMINIOS.items():
                if chave in sufixo:
                    return nome
        host = urlparse(u).netloc + urlparse(u).path[:20]
        for chave, nome in DOMINIOS.items():
            if chave in host:
                return nome
    return loja_padrao


# ---------------------------------------------------------------- categoria
def _sem_acento(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


_PLACA_MAE = r"placa[\s\-]*m[ae]e|motherboard|\b[abhxz]\d{3}m?\b"
_CPU = r"processador|ryzen\s*\d\s*\d{4}|core\s*i[3579]|core\s*ultra|\bi[3579][\s\-]\d{4,5}"
CATEGORIAS = [  # ordem importa: a primeira que bater vence
    ("Outros", r"notebook|tablet|smartphone|celular|galaxy\s*(a|s|z)\d|iphone|smart\s*tv|\btv\b|console|xbox\s*ally|playstation\s*5|ps5\s*(slim|pro)?\s*(console)?$"),
    ("PC pronto", r"\bpc\s+(gamer|home)|computador|desktop\s+completo"),
    ("Cooler", r"^\W*(air\s*)?(cooler|water\s*cooler|watercooler|kit\s*fans?)\b"),
    ("Kit CPU + placa", r"kit\s*upgrade|((" + _PLACA_MAE + r").*(" + _CPU + r")|(" + _CPU + r").*(" + _PLACA_MAE + r"))"),
    ("Placa de vídeo", r"placa\s*de\s*v[i]deo|\brtx\s*\d{4}|\bgtx\s*\d{3,4}|radeon\s*rx|\brx\s*\d{4}|\barc\s*[ab]\d{3}"),
    ("Placa-mãe", _PLACA_MAE),
    ("Processador", _CPU),
    ("Memória RAM", r"mem[o]ria|\bddr[345]\b.*\d+\s*gb|\d+\s*gb.*\bddr[345]\b"),
    ("Monitor", r"^\W*monitor"),
    ("SSD / HD", r"\bssd\b|\bnvme\b|\bhd\s+(externo|interno)|\bhd\b.*\d+\s*tb|\bhdd\b"),
    ("Fonte", r"\bfonte\b|80\s*plus"),
    ("Gabinete", r"gabinete"),
    ("Cooler", r"cooler|water\s*cooler|watercooler|\bfan\b|ventoinha"),
    ("Monitor", r"monitor"),
    ("Periféricos", r"mouse|teclado|headset|fone|controle|webcam|microfone|mousepad|cadeira"),
]
_CATS = [(nome, re.compile(rx, re.I)) for nome, rx in CATEGORIAS]


def categorizar(titulo: str) -> str:
    t = _sem_acento(titulo.lower())
    for nome, rx in _CATS:
        if rx.search(t):
            return nome
    return "Outros"


# ---------------------------------------------------------------- título e chave
_LIXO_TITULO = re.compile(r"^(⚡|🔥|🚨|📦|🎁|🛒|✨|💥|❗|‼️|🟢|🔴|\W)+")


def extrair_titulo(texto: str) -> str:
    for linha in texto.splitlines():
        l = linha.strip()
        if not l or RE_PRECO.search(l) or l.lower().startswith(("http", "link", "resgate", "clique", "corre")):
            continue
        if re.fullmatch(r"[\W_]+.*[\W_]+", l) and l.upper() == l and len(l) < 40:
            continue  # banner tipo "🎃 PRUUMO DA MADRUGADA 🎃"
        return _LIXO_TITULO.sub("", l).strip()[:200]
    return ""


def chave_produto(titulo: str) -> str:
    """Chave para agrupar o mesmo produto ao longo do tempo (histórico de preço)."""
    t = _sem_acento(titulo.lower())
    t = re.sub(r"[^a-z0-9 ]+", " ", t)
    stop = {"de", "da", "do", "para", "com", "e", "o", "a", "gamer", "novo", "preto", "branco", "placa"}
    palavras = [p for p in t.split() if p not in stop]
    return " ".join(palavras[:7])


# ---------------------------------------------------------------- tudo junto
RE_URL = re.compile(r"https?://[^\s<>()\"']+")


def interpretar(texto: str, links=None, loja_padrao=None) -> dict:
    links = list(dict.fromkeys((links or []) + RE_URL.findall(texto)))
    titulo = extrair_titulo(texto)
    preco, antigo, forma = extrair_preco(texto)
    parcelado, parcelas = extrair_parcelado(texto)
    if parcelado is not None and preco is not None and not preco <= parcelado <= preco * 1.5:
        parcelado, parcelas = None, None   # leitura errada (ex.: valor de uma parcela só); melhor não mostrar
    # o "link do produto" costuma ser o último link; o primeiro às vezes é página de cupons
    link_produto = None
    for linha_idx, linha in enumerate(texto.splitlines()):
        if "link do produto" in linha.lower() or "link pc" in linha.lower():
            depois = RE_URL.findall("\n".join(texto.splitlines()[linha_idx:linha_idx + 3]))
            if depois:
                link_produto = depois[0]
                break
    if not link_produto and links:
        link_produto = links[-1]
    return {
        "titulo": titulo,
        "preco": preco,
        "preco_antigo": antigo,
        "preco_parcelado": parcelado,
        "parcelas": parcelas,
        "forma_pagamento": forma,
        "cupom": extrair_cupom(texto),
        "loja": detectar_loja([link_produto] + links if link_produto else links, loja_padrao),
        "categoria": categorizar(titulo) if titulo else "Outros",
        "link": link_produto,
        "chave": chave_produto(titulo),
        "anuncio": "(anuncio)" in texto.lower() or "(anúncio)" in texto.lower(),
    }
