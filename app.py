"""Site de busca do Radar de Promoções.  Rode:  python app.py  e abra http://localhost:5000"""
import json
import unicodedata
from flask import Flask, jsonify, request, send_from_directory

import banco
import montador
from compat import nivel_com, resumo_specs, verificar
from parser_ofertas import estimar_parcelado

app = Flask(__name__, static_folder="static")

# Categorias que entram na seção "Hardware" (na ordem em que aparecem no site)
HARDWARE = ["Placa de vídeo", "Processador", "Kit CPU + placa", "Placa-mãe", "Memória RAM",
            "SSD / HD", "Fonte", "Gabinete", "Cooler"]


def sem_acento(s):
    if s is None:
        return ""
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def db():
    con = banco.conectar()
    con.create_function("sa", 1, sem_acento)
    return con


@app.get("/")
def index():
    return send_from_directory("static", "index.html")


@app.get("/api/ofertas")
def ofertas():
    a = request.args
    where, params = ["preco IS NOT NULL"], []
    for palavra in sem_acento(a.get("q", "")).split():
        where.append("sa(titulo) LIKE ?")
        params.append(f"%{palavra}%")
    if a.get("grupo") == "hardware":
        where.append(f"categoria IN ({','.join('?' * len(HARDWARE))})")
        params.extend(HARDWARE)
    if a.get("desde"):  # só o que chegou depois deste momento (usado pelos alertas)
        where.append("julianday(data) > julianday(?)"); params.append(a["desde"])
    for campo in ("categoria", "loja", "canal"):
        if a.get(campo):
            where.append(f"{campo} = ?")
            params.append(a[campo])
    if a.get("min"):
        where.append("preco >= ?"); params.append(float(a["min"]))
    if a.get("max"):
        where.append("preco <= ?"); params.append(float(a["max"]))
    if a.get("dias"):
        where.append("julianday(data) >= julianday('now', ?)"); params.append(f"-{int(a['dias'])} days")
    ordem = {"preco": "preco ASC", "desconto": "(preco_antigo - preco) DESC"}.get(a.get("ordem"), "data DESC")

    sql = f"""
      SELECT o.*,
             (SELECT MIN(preco) FROM ofertas h WHERE h.chave = o.chave) AS menor_historico,
             (SELECT COUNT(*)   FROM ofertas h WHERE h.chave = o.chave) AS vezes
      FROM ofertas o WHERE {' AND '.join(where)}
      ORDER BY {ordem} LIMIT ?"""
    params.append(min(int(a.get("limite", 120)), 500))
    linhas = [dict(r) for r in db().execute(sql, params)]
    pc = _ler_pc(a.get("pc"))
    for r in linhas:
        r.pop("texto", None)
        r["preco_parcelado"], r["parcelado_estimado"] = estimar_parcelado(
            r["preco"], r["forma_pagamento"], r["loja"], r["preco_parcelado"])
        r["specs"] = resumo_specs(r["titulo"] or "", r["categoria"] or "")
        # compatibilidade com as peças do "Meu PC" (quando a página manda a lista)
        r["compat"] = nivel_com(pc, {"titulo": r["titulo"], "categoria": r["categoria"]}) if pc else None
    if pc and a.get("so_compat"):
        linhas = [r for r in linhas if r["compat"] != "erro"]
    return jsonify(linhas)


def _ler_pc(bruto):
    try:
        itens = json.loads(bruto) if bruto else []
        return [{"titulo": str(i.get("titulo", "")), "categoria": str(i.get("categoria", ""))} for i in itens][:30]
    except (ValueError, AttributeError):
        return []


@app.post("/api/compat")
def compat():
    itens = _ler_pc(json.dumps((request.get_json(silent=True) or {}).get("itens", [])))
    return jsonify({"resultado": verificar(itens),
                    "specs": [resumo_specs(i["titulo"], i["categoria"]) for i in itens]})


@app.post("/api/imagens")
def imagens():
    """Foto mais recente de cada título (para peças do Meu PC salvas antes de guardarmos a imagem)."""
    titulos = [str(t) for t in (request.get_json(silent=True) or {}).get("titulos", [])][:30]
    con, mapa = db(), {}
    for t in titulos:
        r = con.execute("SELECT imagem FROM ofertas WHERE titulo = ? AND imagem IS NOT NULL ORDER BY data DESC LIMIT 1",
                        (t,)).fetchone()
        if r:
            mapa[t] = r[0]
    return jsonify(mapa)


@app.get("/api/montar")
def montar():
    a = request.args
    try:
        orcamento, dias = float(a.get("orcamento", 0)), int(a.get("dias", 7))
    except ValueError:
        return jsonify({"ok": False, "erro": "Orçamento ou período inválido."}), 400
    if orcamento <= 0 or not 1 <= dias <= 365:
        return jsonify({"ok": False, "erro": "Informe um orçamento e um período entre 1 e 365 dias."}), 400
    return jsonify(montador.montar(db(), orcamento, dias, com_gpu=a.get("gpu", "1") == "1",
                                   parcelado=a.get("parcelado") == "1"))


@app.get("/api/historico")
def historico():
    chave = request.args.get("chave", "")
    sql = "SELECT data, preco, loja, canal, link, link_direto, cupom FROM ofertas WHERE chave = ? ORDER BY data"
    return jsonify([dict(r) for r in db().execute(sql, (chave,))])


@app.get("/api/filtros")
def filtros():
    con = db()
    def contar(campo):
        sql = f"SELECT {campo} AS v, COUNT(*) AS n FROM ofertas WHERE {campo} IS NOT NULL GROUP BY {campo} ORDER BY n DESC"
        return [dict(r) for r in con.execute(sql)]
    ultimo = con.execute("SELECT MAX(data) FROM ofertas").fetchone()[0]
    return jsonify({"hardware": HARDWARE, "categoria": contar("categoria"), "loja": contar("loja"),
                    "canal": contar("canal"), "ultima_oferta": ultimo})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
