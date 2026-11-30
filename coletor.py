"""Coletor de ofertas dos canais do Telegram.

Modo padrão (sem chave nenhuma): lê a prévia pública t.me/s/<canal>, que todo canal público tem.
Modo --telethon: usa a API oficial (precisa de TELEGRAM_API_ID e TELEGRAM_API_HASH no arquivo .env).
Serve para canais sem prévia pública e pega o histórico mais longo.

Exemplos:
  python coletor.py                  # coleta uma vez, todos os canais de canais.json
  python coletor.py --paginas 20     # vai mais fundo no histórico (20 páginas ≈ 400 mensagens/canal)
  python coletor.py --loop 15        # fica rodando, coletando a cada 15 minutos
  python coletor.py --telethon       # usa a API oficial do Telegram
  python coletor.py --links-diretos  # só troca os links de afiliado que faltam pelo link direto da loja
"""
import argparse
import json
import re
import sys
import time
from datetime import timezone
from pathlib import Path

import requests
from bs4 import BeautifulSoup

import banco
import links
from parser_ofertas import interpretar

PASTA = Path(__file__).parent
HEADERS = {"User-Agent": "Mozilla/5.0 (RadarPromo; uso pessoal)"}


def carregar_canais():
    return json.loads((PASTA / "canais.json").read_text(encoding="utf-8"))


# ------------------------------------------------------------ modo web (t.me/s)
def ler_pagina_html(html: str):
    """Extrai as mensagens de uma página t.me/s/<canal>. Retorna lista de dicts."""
    sopa = BeautifulSoup(html, "html.parser")
    msgs = []
    for div in sopa.select("div.tgme_widget_message[data-post]"):
        msg_id = int(div["data-post"].rsplit("/", 1)[-1])
        corpo = div.select_one(".tgme_widget_message_text")
        if not corpo:
            continue
        for br in corpo.find_all("br"):
            br.replace_with("\n")
        texto = corpo.get_text()
        links = [a["href"] for a in corpo.find_all("a", href=True) if a["href"].startswith("http")]
        t = div.select_one("time[datetime]")
        data = t["datetime"] if t else None
        imagem = None
        foto = div.select_one(".tgme_widget_message_photo_wrap[style]")
        if foto:
            m = re.search(r"url\('([^']+)'\)", foto["style"])
            imagem = m.group(1) if m else None
        msgs.append({"id": msg_id, "texto": texto, "links": links, "data": data, "imagem": imagem})
    return msgs


def coletar_web(con, canal, loja_padrao, paginas):
    ultimo = banco.ultimo_id(con, canal)
    antes, novas = None, 0
    for _ in range(paginas):
        url = f"https://t.me/s/{canal}" + (f"?before={antes}" if antes else "")
        r = requests.get(url, headers=HEADERS, timeout=20)
        r.raise_for_status()
        msgs = ler_pagina_html(r.text)
        if not msgs:
            break
        for m in msgs:
            if m["data"] and re.search(r"R\$", m["texto"]):
                dados = interpretar(m["texto"], m["links"], loja_padrao)
                if dados["preco"]:
                    banco.salvar(con, canal, m["id"], m["data"], m["texto"], dados, m["imagem"])
                    novas += m["id"] > ultimo
        con.commit()
        menor = min(m["id"] for m in msgs)
        if menor <= ultimo or menor == antes:
            break  # já chegamos no que tinha sido coletado antes
        antes = menor
        time.sleep(1.5)  # educação com o servidor
    return novas


# ------------------------------------------------------------ modo Telethon (API oficial)
def ler_env():
    env = {}
    arq = PASTA / ".env"
    if arq.exists():
        for linha in arq.read_text(encoding="utf-8").splitlines():
            if "=" in linha and not linha.strip().startswith("#"):
                k, v = linha.split("=", 1)
                env[k.strip()] = v.strip()
    return env


def coletar_telethon(con, canais, limite):
    from telethon.sync import TelegramClient  # pip install telethon

    env = ler_env()
    if not env.get("TELEGRAM_API_ID") or not env.get("TELEGRAM_API_HASH"):
        sys.exit("Preencha TELEGRAM_API_ID e TELEGRAM_API_HASH no arquivo .env (veja o LEIA-ME).")
    with TelegramClient(str(PASTA / "sessao"), int(env["TELEGRAM_API_ID"]), env["TELEGRAM_API_HASH"]) as cli:
        for c in canais:
            ultimo, novas = banco.ultimo_id(con, c["username"]), 0
            for msg in cli.iter_messages(c["username"], limit=limite, min_id=ultimo):
                texto = msg.message or ""
                if "R$" not in texto:
                    continue
                links = [e.url for e in (msg.entities or []) if getattr(e, "url", None)]
                dados = interpretar(texto, links, c.get("loja_padrao"))
                if dados["preco"]:
                    data = msg.date.astimezone(timezone.utc).isoformat()
                    banco.salvar(con, c["username"], msg.id, data, texto, dados)
                    novas += 1
            con.commit()
            print(f"  {c['username']}: {novas} ofertas novas")


# ------------------------------------------------------------ links diretos
def resolver_links(con, limite=None):
    """Troca o link de afiliado pelo link direto da loja. Quando não dá, guarda o próprio link original
    (para não tentar de novo). Erro de rede deixa para a próxima coleta."""
    pendentes = banco.links_pendentes(con, limite)
    if not pendentes:
        return
    ses, feitos, diretos, bloqueados = requests.Session(), 0, 0, set()
    for p in pendentes:
        dominio = links._host(p["link"])
        if dominio in bloqueados:
            continue
        try:
            direto = links.resolver(p["link"], p["titulo"], ses)
        except links.Bloqueado:
            bloqueados.add(dominio)  # para de insistir nesse site até a próxima coleta
            print(f"  {dominio} limitou os acessos; o resto fica para a próxima coleta")
            continue
        except requests.RequestException:
            continue
        banco.gravar_link_direto(con, p["link"], direto or p["link"])
        feitos += 1
        diretos += bool(direto)
        if feitos % 20 == 0:
            con.commit()
        time.sleep(2 if "promob" in dominio else 0.3)  # a Promobit bloqueia quem acessa rápido
    con.commit()
    print(f"  links diretos: {diretos} de {feitos} resolvidos" + (f" ({len(pendentes) - feitos} ficaram para depois)"
                                                                if feitos < len(pendentes) else ""))


# ------------------------------------------------------------ principal
def rodar(args):
    con = banco.conectar()
    canais = carregar_canais()
    print(time.strftime("[%d/%m %H:%M]"), "coletando...")
    if args.telethon:
        coletar_telethon(con, canais, args.paginas * 20)
    else:
        for c in canais:
            try:
                n = coletar_web(con, c["username"], c.get("loja_padrao"), args.paginas)
                print(f"  {c['username']}: {n} ofertas novas")
            except Exception as e:  # um canal com problema não derruba os outros
                print(f"  {c['username']}: erro ({e})")
    resolver_links(con, limite=300)  # aos poucos, para não atrasar a próxima coleta
    total = con.execute("SELECT COUNT(*) FROM ofertas").fetchone()[0]
    print(f"  total no banco: {total}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Coleta ofertas dos canais do Telegram")
    ap.add_argument("--paginas", type=int, default=5, help="páginas por canal (cada uma ≈ 20 mensagens)")
    ap.add_argument("--loop", type=int, default=0, help="repetir a cada N minutos")
    ap.add_argument("--telethon", action="store_true", help="usar a API oficial do Telegram")
    ap.add_argument("--links-diretos", action="store_true", help="só resolver todos os links diretos que faltam")
    a = ap.parse_args()
    if a.links_diretos:
        sys.exit(resolver_links(banco.conectar()))
    rodar(a)
    while a.loop:
        time.sleep(a.loop * 60)
        rodar(a)
