"""Troca o link de afiliado do post pelo link direto do produto na loja.

Segue os redirecionamentos do encurtador (aoferta.net, amzn.to, pruuu.me, meli.la...) até a página da loja
e tira os parâmetros de rastreio/afiliado. Quando não dá para chegar no produto com segurança, devolve None
e o site continua usando o link original do canal.
"""
import html
import re
from urllib.parse import urlencode, parse_qsl, urlparse, urlunparse

import requests

HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
                         "Chrome/130.0 Safari/537.36", "Accept-Language": "pt-BR,pt;q=0.9"}

# parâmetros de rastreio/afiliado que podem sair de qualquer link
RASTREIO = re.compile(r"^(utm_.*|tag|linkcode|ref|ref_|aff.*|aw_.*|sv\d*|sv_.*|matt_.*|psc|gclid|fbclid|"
                      r"credential_token|sp_atk|xptdk|uls_trackid|mmp_.*|__mobile__|forceinapp)$", re.I)


def _host(url):
    return urlparse(url).netloc.lower().removeprefix("www.")


def limpar(url, generico=False):
    """Link limpo do produto, ou None se o link não for de uma página de produto conhecida.

    generico=True: para loja que não está na lista, mantém o link só sem os parâmetros de rastreio.
    Só vale para o destino final (depois dos redirecionamentos); antes disso pode ser um encurtador."""
    u = urlparse(url)
    host, path = _host(url), u.path

    if host.endswith("amazon.com.br"):
        m = re.search(r"/(?:dp|gp/product)/([A-Z0-9]{10})", path)
        return f"https://www.amazon.com.br/dp/{m.group(1)}" if m else None
    if host.endswith("kabum.com.br"):
        return f"https://www.kabum.com.br{path}" if path.startswith("/produto/") else None
    if host.endswith("pichau.com.br"):
        return f"https://www.pichau.com.br{path}" if len(path) > 1 else None
    if host.endswith("terabyteshop.com.br"):
        return f"https://www.terabyteshop.com.br{path}" if path.startswith("/produto/") else None
    if host.endswith("shopee.com.br"):
        m = re.search(r"/(?:product|[^/]+)/(\d+)/(\d+)", path) or re.search(r"-i\.(\d+)\.(\d+)", path)
        return f"https://shopee.com.br/product/{m.group(1)}/{m.group(2)}" if m else None
    if host.endswith("mercadolivre.com.br"):
        if re.search(r"/(p|up)/MLBU?\d+", path) or re.match(r"/MLB-?\d+", path):
            return f"https://{u.netloc}{path}"
        return None
    if host.endswith("aliexpress.com"):
        m = re.search(r"/item/(\d+)\.html", path)
        return f"https://pt.aliexpress.com/item/{m.group(1)}.html" if m else None
    # outras lojas: mantém o caminho e só tira os parâmetros de rastreio
    if generico and host and not any(e in host + path for e in ENCURTADORES):
        query = urlencode([(k, v) for k, v in parse_qsl(u.query) if not RASTREIO.match(k)])
        return urlunparse((u.scheme, u.netloc, path, "", query, ""))
    return None


ENCURTADORES = ("aoferta.net", "tidd.ly", "amzn.to", "link.amazon", "pruuu.me", "s.shopee", "meli.la", "promoby.me",
                "promobit.com.br", "a.aliexpress", "bit.ly", "linksynergy", "awin1.com", "mercadolivre.com/sec",
                "mercadolivre.com.br/social")


def _semelhanca(titulo, url):
    """Quanto do título aparece no endereço do anúncio (0 a 1). Termos de modelo (com número) valem 3x."""
    import unicodedata
    t = "".join(c for c in unicodedata.normalize("NFD", (titulo or "").lower()) if unicodedata.category(c) != "Mn")
    termos = set(re.findall(r"[a-z0-9]+", t.replace("-", "")))
    termos = {x for x in termos if len(x) >= 3 or any(c.isdigit() for c in x)}
    slug = re.sub(r"[^a-z0-9]", "", urlparse(url).path.lower())
    peso = lambda x: 3 if any(c.isdigit() for c in x) else 1
    total = sum(peso(x) for x in termos)
    return sum(peso(x) for x in termos if x in slug) / total if total else 0.0


def _produto_ml(pagina, titulo):
    """Página 'social' do afiliado no Mercado Livre: acha o anúncio que bate com o título da oferta."""
    links = dict.fromkeys(re.findall(r"https://(?:www|produto)\.mercadolivre\.com\.br/[^\"'\s<>]*?"
                                     r"(?:/p/MLB\d+|/up/MLBU\d+|/MLB-\d+[^\"'\s<>?#]*)", pagina))
    melhor, nota = None, 0.0
    for l in links:  # empate: fica o primeiro, que é o produto em destaque na página
        n = _semelhanca(titulo, l)
        if n > nota:
            melhor, nota = l, n
    return melhor if nota >= 0.6 else None


class Bloqueado(requests.RequestException):
    """O site bloqueou temporariamente por excesso de acessos."""


def resolver(url, titulo="", sessao=None, _saltos=0):
    """Link direto da loja, ou None. Lança requests.RequestException em erro de rede (para tentar depois)."""
    if not url:
        return None
    direto = limpar(url)
    if direto:
        return direto
    if _saltos >= 3:
        return None
    r = (sessao or requests).get(url, headers=HEADERS, timeout=15, allow_redirects=True)
    if r.status_code == 429 or (r.status_code in (403, 503) and re.search(r"limite de acessos|acesso bloqueado|"
                                                                           r"too many requests", r.text[:5000], re.I)):
        raise Bloqueado(_host(r.url))  # o site limitou a gente: tentar de novo mais tarde, não é "sem link"
    final = r.url
    direto = limpar(final, generico=True)
    if direto:
        return direto
    host = _host(final)
    if host.endswith("mercadolivre.com.br") and "/social/" in final:
        return limpar(_produto_ml(r.text, titulo) or "")
    if host.endswith("promobit.com.br"):  # página "você está sendo redirecionado... clique aqui"
        m = re.search(r'href="([^"]+)"[^>]*>\s*clique aqui', r.text, re.I)
        if m:
            return resolver(html.unescape(m.group(1)), titulo, sessao, _saltos + 1)
    return None
