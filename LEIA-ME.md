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

## Montador automático

O botão **⚙️ Montar** no topo monta um PC sozinho com as ofertas coletadas. Você informa:

- **orçamento máximo** (R$)
- **período**: usa só as ofertas dos últimos N dias (1 a 60)
- **incluir placa de vídeo**: sem ela, só entram processadores com vídeo integrado

Ele testa todas as combinações de processador + placa-mãe (ou kit) + placa de vídeo e completa cada uma com
a memória (mínimo 16GB, até 2 pentes), o SSD (mínimo 480GB), a fonte (a potência recomendada para o conjunto),
o gabinete (que caiba a placa-mãe) e o cooler (quando o processador não vem com um) **mais baratos** do período.
Fica com o **PC de maior desempenho** que não passa do orçamento. Se der empate, escolhe o mais barato.
"Usar no Meu PC" copia o resultado para a lista do Meu PC.

- O desempenho vem das tabelas `DESEMPENHO_GPU` e `DESEMPENHO_CPU` em `montador.py` (RTX 4060 = 100 e
  Ryzen 5 5600 = 100). Modelos fora dessas tabelas não entram. Para adicionar um modelo, acrescente nelas e
  rode `python tests/test_montador.py`.
- Cada peça entra pelo **menor preço visto no período**. Essas ofertas podem já ter acabado, então confira os links.
- Preços absurdos (ex.: placa de vídeo por R$ 9, erro de leitura do post) são descartados. Os limites ficam em `PRECO_MINIMO`.

## Preço parcelado

Cada oferta mostra também o valor **no cartão** ("ou R$ X no cartão em 10x"). Quando o post informa o parcelado
("R$ 3830 em 10x sem juros", "Ou Parcelado R$ 352,93", "12x de R$ 67,65"), vale o valor do post. Quando não informa,
o valor aparece com **≈** e é uma estimativa: na KaBuM, Pichau e Terabyte o cartão costuma ser o Pix ÷ 0,85
(15% de desconto no Pix); nas outras lojas, o mesmo preço. A tabela fica em `DESCONTO_PIX`, em `parser_ofertas.py`.

- No **⚙️ Montar**, marque **"Vou parcelar"** para o orçamento e a escolha das peças usarem o total no cartão.
- O **🖥️ Meu PC** mostra os dois totais: à vista/Pix e no cartão.

## Links diretos (sem afiliado)

Depois de cada coleta, o coletor segue os links encurtados dos posts (aoferta.net, amzn.to, pruuu.me, meli.la,
promoby.me, s.shopee...) até a página do produto e tira os parâmetros de afiliado e rastreio. Lojas tratadas:
KaBuM, Amazon, Pichau, Terabyte, Shopee, Mercado Livre, AliExpress e Promobit (que leva para outra loja).
No Mercado Livre, o link leva à página do afiliado, com vários produtos. O coletor escolhe o anúncio cujo
endereço bate com o título da oferta. Quando não tem certeza, fica o link original.

Para não atrasar a coleta, ele resolve no máximo 300 links por vez. Para resolver todos de uma vez, rode `python coletor.py --links-diretos`.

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
python coletor.py --links-diretos # troca de uma vez todos os links de afiliado que faltam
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
| `links.py` | Troca o link de afiliado do post pelo link direto do produto na loja |
| `banco.py` | Banco SQLite (`ofertas.db`); cada post vira uma linha, e isso forma o histórico de preço |
| `compat.py` | Lê as specs pelo título e verifica a compatibilidade entre as peças |
| `montador.py` | Montador automático (melhor PC dentro do orçamento) |
| `app.py` + `static/index.html` | O site de busca |

**Histórico de preço:** produtos com o mesmo nome (primeiras palavras do título) são agrupados. O selo "↓ menor preço visto" aparece quando a oferta está no menor valor já coletado.

**Se uma categoria vier errada:** ajuste a lista `CATEGORIAS` em `parser_ofertas.py`. Coloque um exemplo em `tests/test_parser.py` e rode o teste.

## Avisos

- Os preços vêm dos posts e **podem ter mudado**. Confira sempre no link antes de comprar.
- Os links desses canais costumam ser de afiliado. O canal ganha comissão, e o preço para você é o mesmo.
  O botão **Ver oferta** usa o **link direto da loja** quando o coletor consegue descobrir qual é (veja abaixo). O link original
  continua em **"link do canal"**, embaixo de cada oferta. Use esse link se a promoção só aparecer por ele (às vezes acontece
  no Mercado Livre e na Shopee) ou se quiser dar a comissão ao canal.
- Use só para consulta pessoal e com intervalos razoáveis (o padrão é 15 min), para não sobrecarregar o Telegram.
