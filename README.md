# 📡 Radar de Promoções (Next.js + PostgreSQL)

Junta as ofertas de vários canais de promoção do Telegram num site de busca, com filtros, histórico de preço, o carrinho "Meu PC" com verificação de compatibilidade e o montador automático.

> **Versão 1 em Python:** o projeto começou em Python (Flask + SQLite). Essa versão está guardada na tag
> [`v1-python`](../../tree/v1-python). A reescrita em TypeScript foi conferida contra ela: nos 7.538 posts reais,
> o parser dá o mesmo resultado em 7.535, e o montador escolhe as mesmas peças.
> Os detalhes estão em [`docs/ESTUDO-TECNICO.md`](docs/ESTUDO-TECNICO.md).

O que mudou em relação à versão em Python:

- **Acesso aberto**: qualquer um vê as ofertas, o histórico, o montador e o Meu PC sem entrar. Para visitante, o Meu PC, os alertas e as preferências ficam no navegador.
- **Contas com login** (e-mail e senha), pedidas só para adicionar e gerenciar canais. Com conta, o Meu PC, os alertas e as preferências ficam salvos no Postgres; ao entrar, o que o visitante montou no navegador vai para a conta (sem sobrescrever o que já estava lá).
- **Tela de Canais** (botão 📡 Canais): você cola o link de um canal do Telegram, vê uma prévia do que o site consegue ler e adiciona o canal ao catálogo. O canal vale para todas as contas.
- **PostgreSQL** no lugar do SQLite.

## Como rodar

Você precisa do **Node.js 22+** e de um **PostgreSQL** rodando.

1. Crie o banco: `createdb radar_promo`
2. Copie `.env.exemplo` para `.env.local` e ajuste o `DATABASE_URL`.
3. Rode `./iniciar.sh` (Linux/Mac) ou dê dois cliques em `iniciar.bat` (Windows).
   - Ele instala as dependências, cria as tabelas (com os 12 canais iniciais), gera o build e sobe o **site** em http://localhost:3000 e o **coletor**, que busca ofertas a cada 15 minutos.
4. Abra o site e clique em **Criar conta**. A **primeira conta criada vira administradora**.

Para desenvolver, rode cada parte num terminal:

```bash
npm run dev                       # site em http://localhost:3000, recarrega sozinho
npm run coletor -- --loop 15      # coletor
npm test                          # testes (parser, compatibilidade, links, montador, leitura do Telegram)
```

### Trazer as ofertas da versão em Python

```bash
npm run db:importar -- ofertas.db
```

O `ofertas.db` nunca foi versionado (ele está no `.gitignore`), então use a cópia local que a v1 gerou. O script só lê o arquivo SQLite, e pode rodar de novo sem duplicar nada.

## Canais do Telegram

- Aceita `https://t.me/canal`, `t.me/s/canal` ou `@canal`.
- Antes de salvar, o site abre `t.me/s/<canal>` e mostra quantas das últimas mensagens viraram oferta com preço. Ele não adiciona:
  - canal sem prévia pública
  - canal repetido
  - canal em que nenhuma mensagem tem preço
- Logo depois de adicionar, roda uma primeira coleta (~100 mensagens) em segundo plano. Daí em diante, o coletor cuida dele.
- **Loja padrão**: para canais de uma loja só (ex.: Pichau Ofertas), é a loja usada quando o link do post não deixa claro de onde é.
- **Quem pode mexer**: quem adicionou o canal, ou o admin, pode renomear, pausar e remover. Ao remover, dá para apagar também as ofertas (e o histórico de preço) que vieram dele. Qualquer conta pode clicar em "Coletar" para buscar as mensagens mais recentes na hora. Visitantes veem a lista, mas não coletam nem veem quem adicionou cada canal.

## Cupons

A aba **Cupons** mostra cada código uma vez só, com botão para copiar, a loja, o desconto (quando algum canal postou o cupom sozinho, ex.: "30% OFF acima de R$ 159, limite R$ 55"), em quantas ofertas ele apareceu e até 4 produtos que usam o cupom. Cupons que o canal marcou como encerrados aparecem apagados. Os filtros de loja, canal e período valem também aqui; a busca acha pelo produto, pela loja ou pelo código.

## Coletor

```bash
npm run coletor                       # coleta uma vez
npm run coletor -- --paginas 20       # vai mais fundo no histórico (20 páginas ≈ 400 mensagens/canal)
npm run coletor -- --loop 15          # fica rodando, coletando a cada 15 minutos
npm run coletor -- --links-diretos    # só troca os links de afiliado que faltam pelo link direto da loja
```

### Tag de associado da Amazon

Com `AMAZON_PARTNER_TAG` (no `.env.local` e nas variáveis de ambiente do Vercel), os links diretos da Amazon que o site mostra levam essa tag. São os links `amazon.com.br/dp/...` que o coletor limpou a partir dos posts dos canais. A tag entra na hora de mostrar, e o banco continua com o link limpo, então trocar a tag não exige mexer nas ofertas. Link que já tem tag, como o da Creators API, fica como está.

Para chegar ao link da Amazon, o coletor segue os encurtadores (`amzn.to` e outros) e as páginas intermediárias: o botão da loja nas páginas do meupc.net e o link dentro das páginas do afiliadoflow. A tag de quem postou sai, e a do site entra na hora de mostrar. Vale também para páginas da Amazon que não são de produto, como promoções. Quando as regras de `links.ts` mudam, o workflow roda uma vez `npm run coletor -- --refazer-links`, que refaz os links que não tinham sido resolvidos.

### Ofertas direto da Amazon

Além do Telegram, o coletor pode buscar ofertas na **Creators API** da Amazon (a sucessora da PA-API 5, que foi desligada). Ele só faz isso quando encontra `AMAZON_CLIENT_ID`, `AMAZON_CLIENT_SECRET` e `AMAZON_PARTNER_TAG` (no `.env.local` ou nos secrets do GitHub Actions).

- As credenciais são criadas no Associates Central, em *Ferramentas → Creators API*. A Amazon só libera a API para contas com 10 vendas qualificadas nos últimos 30 dias, e corta o acesso depois de 30 dias sem venda pela API.
- A cada rodada, ele faz as buscas de `AMAZON_BUSCAS` (por padrão, 12 buscas de peças de PC) pedindo só produtos novos, em estoque e com pelo menos `AMAZON_DESCONTO_MINIMO`% de desconto (padrão 10). Cada busca é uma chamada, uma por segundo. São cerca de 1.150 por dia a cada 15 minutos, dentro do limite inicial de 8.640.
- As ofertas aparecem como "API da Amazon" no lugar do canal (`amazon-api` no filtro). Um produto só ganha uma linha nova quando o preço muda, então o histórico de preço e os alertas funcionam como nos canais.
- O link é o que a API devolve, com a sua tag de associado: os termos da Amazon pedem isso para o conteúdo que vem da API.
- `npm run coletor -- --amazon` roda só essa parte.

### Ofertas antigas

As ofertas completas (texto do post, imagem, links) ficam **60 dias** no banco. No fim de cada rodada, o coletor apaga as mais antigas e guarda o menor preço de cada produto por dia, canal e loja na tabela `historico_precos`. Essa tabela é pequena, então o gráfico de preço e o selo de "menor preço" continuam enxergando o passado. O coletor também ignora posts mais antigos que o prazo. Para mudar o prazo, use a variável `PRAZO_OFERTAS_DIAS` (no `.env.local` e no workflow). Os filtros de período da interface vão até "60 dias".

Em produção, o coletor roda no GitHub Actions a cada 15 minutos (`.github/workflows/coletor.yml`, com o secret `DATABASE_URL`). O agendamento do próprio GitHub atrasa e às vezes nem dispara, então quem garante os 15 minutos é o `pg_cron` do Supabase, que chama o "Run workflow" pela API: rode uma vez o `db/agendar-coletor.sql` no SQL Editor do Supabase (as instruções estão no arquivo).

## Painel de admin

Em `/admin` (botão **Admin** no topo, só para administradores):

- **Uso dos planos grátis**: tamanho do banco em relação ao limite (500 MB, ou `LIMITE_BANCO_MB`), com previsão de quando enche, espaço por tabela, conexões e a hora da última coleta.
- **Coletor no GitHub**: últimas execuções, botão **Rodar agora** e **Reativar** (o GitHub desliga o agendamento depois de 60 dias sem commit). Precisa da variável `GITHUB_TOKEN`: um token fine-grained só deste repositório, com a permissão *Actions: Read and write*. No Vercel o repositório é detectado sozinho; fora dele, informe `GITHUB_REPO=dono/repo`.
- **Acessos**: visitantes (IPs distintos) por dia, visitas, chamadas à API e bloqueios pelo limite; de onde vêm (site de origem e país) e os últimos acessos com IP, conta, cidade, navegador e as rotas mais usadas. Fica uma linha por dia + IP + conta na tabela `acessos`, guardada por 90 dias. Cidade e país vêm dos cabeçalhos de geolocalização do Vercel.
- **Usuários**: última visita, sessões, Meu PC e canais de cada conta; dar ou tirar admin, encerrar sessões e excluir a conta.

## Onde fica cada coisa

| Arquivo | O que faz |
|---|---|
| `src/lib/parser.ts` | lê preço, cupom, loja e categoria do texto do post |
| `src/lib/compat.ts` | compatibilidade entre as peças (tabelas de chipset e de consumo das placas de vídeo) |
| `src/lib/montador.ts` | montador automático (tabelas `DESEMPENHO_GPU`, `DESEMPENHO_CPU` e `PRECO_MINIMO`) |
| `src/lib/links.ts` | troca o link de afiliado pelo link direto da loja |
| `src/lib/telegram.ts`, `src/lib/coletor.ts` | leitura da prévia `t.me/s` e coleta |
| `src/lib/auth.ts` | contas e sessões (cookie httpOnly; no banco fica só o hash do token) |
| `src/app/api/*` | API usada pela página |
| `src/components/*` | interface (React) |
| `db/schema.sql` | tabelas do Postgres |
| `db/banlist-hardware.json` | termos que tiram uma oferta da seção Hardware (celular com "Processador" no título, headset com nome de chipset…) |

Para adicionar um modelo novo de peça, edite as tabelas em `compat.ts`/`montador.ts` e rode `npm test`.

O `recategorizar` também relê o título de cada oferta a partir do texto do post (útil quando o parser muda, ex.: posts que começam com o nome da loja).

Se aparecer na seção Hardware algo que não é peça de PC, adicione um termo em `db/banlist-hardware.json` (as instruções estão no próprio arquivo). As ofertas novas já saem na categoria certa; para corrigir as que já estão no banco, rode `npm run recategorizar` (só mostra o que muda) e depois `npm run recategorizar -- --aplicar`. No banco de produção: `npx tsx --env-file=.env.supabase scripts/recategorizar.ts --aplicar`.

## Segurança

- Senhas guardadas com bcrypt. Cada e-mail tem no máximo 10 tentativas de login a cada 15 minutos.
- Limite por IP em todas as rotas da API (300 chamadas/minuto no total, e menos nas rotas pesadas: por exemplo, 60/min em ofertas e 10/min no montador). Passou disso, a resposta é 429 com `Retry-After`. A contagem fica na memória de cada instância do servidor, então segura abuso, mas não é um número exato no Vercel. Os limites ficam em cada `route.ts` (`{ limite: [máximo, segundos] }`).
- O cookie de sessão é `Secure` quando roda com `npm start`. Se você abrir o site pelo IP da rede (ex.: `http://192.168.0.10:3000`) sem HTTPS, o login não grava o cookie. Para uso só na rede de casa, coloque `COOKIE_INSEGURO=1` no `.env.local`.
- Para colocar na internet, use HTTPS (proxy reverso) e um Postgres com senha.
