# 📡 Radar de Promoções

Junta as ofertas de vários canais de promoção do Telegram num site de busca só seu, com filtros, histórico de preço e um "carrinho" para montar o PC.

## Como rodar (primeira vez)

1. Instale o **Python 3.10+** (python.org). No Windows, marque "Add Python to PATH".
2. Descompacte esta pasta.
3. Dê dois cliques em **`iniciar.bat`** (Windows) ou rode `./iniciar.sh` (Mac/Linux).
   - Na primeira vez ele instala as dependências (1–2 min).
   - Abre uma janela do **coletor**, que busca ofertas a cada 15 minutos.
   - Abre o site em **http://localhost:5000**.

Deixe as duas janelas abertas enquanto quiser usar. Tudo fica no seu computador (`ofertas.db`).

## Seção Hardware e alertas

- A aba **🧩 Hardware** abre por padrão e mostra só peças de PC, separadas em fileiras: placa de vídeo, processador, kits, placa-mãe, memória, SSD, fonte, gabinete e cooler.
- Ofertas que chegaram depois da sua última visita ganham o selo **NOVO**. O número verde na aba conta quantas são.
- **🔔 Alertas:** escolha as categorias, um preço máximo para cada uma (opcional) e palavras-chave (ex.: `5060, ddr5`). Quando o coletor trouxer uma oferta que bata, o navegador mostra uma notificação. Clicar nela abre o link. Funciona enquanto a aba do site estiver aberta (pode ficar minimizada).
- Para mudar quais categorias contam como hardware, edite a lista `HARDWARE` em `app.py`.

## Compatibilidade de peças

Ao adicionar peças no **🖥️ Meu PC**, o site verifica automaticamente:

- processador × placa-mãe (socket AM4, AM5, LGA1700…) e avisos de BIOS
- memória × placa-mãe (DDR4/DDR5, memória de notebook)
- processador sem vídeo integrado e sem placa de vídeo
- processador que não vem com cooler
- fonte × consumo estimado (processador + placa de vídeo + resto)
- placa-mãe × tamanho do gabinete (ITX, Micro-ATX, ATX)

Nas ofertas aparecem etiquetas com as especificações (ex.: `AM5 · DDR5 · Micro-ATX`) e um selo
✅ / ⚠️ / ❌ em relação ao seu PC. Marque **"Só compatíveis com Meu PC"** para esconder o que não encaixa.

A verificação usa o título dos anúncios e as tabelas em `compat.py` (chipsets, processadores, consumo
das placas de vídeo). É uma ajuda, não garantia. Para adicionar um modelo novo, edite essas tabelas
e rode `python tests/test_compat.py`.

## Canais

Edite **`canais.json`** para adicionar ou remover canais. Basta o @ do canal público:

```json
{"username": "NomeDoCanal", "nome": "Nome bonito", "loja_padrao": null}
```

`loja_padrao` serve para canais oficiais de loja (ex.: `"Pichau"`), quando os links não deixam claro qual é a loja.

Já vêm configurados: Fraguas84, Pichau, Terabyte, KaBuM!, Peperaio Hardware, Promoções do Guiga e Promobit.

## Comandos úteis

```
python coletor.py                 # coleta uma vez
python coletor.py --paginas 30    # puxa mais histórico (≈ 600 mensagens por canal)
python coletor.py --loop 10       # coleta a cada 10 minutos
python app.py                     # só o site
python tests/test_parser.py       # testa o leitor de mensagens
```

## Modo API oficial (opcional)

O coletor padrão lê a prévia pública `t.me/s/<canal>`, que não precisa de login. Se algum canal não tiver prévia, ou se você quiser um histórico bem mais longo:

1. Entre em https://my.telegram.org → **API development tools** e crie um app (qualquer nome).
2. Renomeie `.env.exemplo` para `.env` e cole o `api_id` e o `api_hash`.
3. `pip install telethon` e rode `python coletor.py --telethon`.
   Na primeira vez ele pede seu número e o código que chega no Telegram. **Nunca compartilhe o `.env` nem o arquivo `sessao.session`**: eles dão acesso à sua conta.

## Como funciona

| Arquivo | O que faz |
|---|---|
| `coletor.py` | Busca as mensagens novas de cada canal e guarda no banco |
| `parser_ofertas.py` | Lê o texto e separa produto, preço, PIX/parcelado, cupom, loja e categoria |
| `banco.py` | Banco SQLite (`ofertas.db`); cada post vira uma linha, e isso forma o histórico de preço |
| `app.py` + `static/index.html` | O site de busca |

**Histórico de preço:** produtos com o mesmo nome (primeiras palavras do título) são agrupados. O selo "↓ menor preço visto" aparece quando a oferta está no menor valor já coletado.

**Se uma categoria vier errada:** ajuste a lista `CATEGORIAS` em `parser_ofertas.py`. Coloque um exemplo em `tests/test_parser.py` e rode o teste.

## Avisos

- Os preços vêm dos posts e **podem ter mudado**. Confira sempre no link antes de comprar.
- Os links desses canais costumam ser de afiliado. O canal ganha comissão, e o preço para você é o mesmo.
- Use só para consulta pessoal e com intervalos razoáveis (o padrão é 15 min), para não sobrecarregar o Telegram.
