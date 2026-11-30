# Radar de Promoções: estudo técnico

Documento pessoal para entender (e saber explicar) as escolhas técnicas do projeto.
Cada seção responde três perguntas: **o que é**, **onde está no projeto** e **por que foi escolhido**.
No fim há uma lista de perguntas comuns de entrevista com respostas curtas.

---

## 1. O projeto em 30 segundos

> "É um agregador de promoções de hardware. Um coletor lê canais públicos de promoção do Telegram,
> interpreta o texto de cada post (preço, cupom, loja, categoria) e guarda tudo no PostgreSQL. O site,
> em Next.js e React, deixa buscar e filtrar as ofertas, ver o histórico de preço de cada produto e
> montar um PC. Ele verifica a compatibilidade entre as peças pelo título dos anúncios e tem um
> montador automático que escolhe o PC mais forte que cabe no orçamento. Cada pessoa tem conta, e o
> carrinho e os alertas ficam salvos no banco. A primeira versão era em Python (Flask + SQLite). Eu
> reescrevi em TypeScript e conferi o resultado do parser contra a versão antiga em mais de 7 mil posts reais."

**Números para citar:**

| | |
|---|---|
| Tamanho | ~4.900 linhas de TypeScript/SQL/CSS |
| API | 17 rotas |
| Testes automatizados | 46 |
| Dados reais | 7.538 ofertas de 12 canais |
| Paridade com a versão em Python | 7.535 de 7.538 posts com resultado idêntico (os 3 restantes diferem por um caractere invisível no fim do título) |

---

## 2. Arquitetura

```
                 ┌──────────────────────────── Next.js (um processo Node) ─────────────────────────────┐
 Navegador       │                                                                                     │
 (React 19)  ──► │  page.tsx ──► componentes "use client" (Radar, Cartao, ProdutoModal, MeuPC...)      │
   │             │                                                                                     │
   │  fetch JSON │  app/api/*/route.ts  ──►  src/lib (regras)  ──►  pg (Pool)  ──►  PostgreSQL         │
   └───────────► │   comLogin() → sessão    parser, compat,                          ofertas, canais,  │
                 │                          montador, links...                      usuarios, sessoes,│
                 │   after() → coleta em segundo plano ──► t.me/s/<canal>           dados_usuario     │
                 └─────────────────────────────────────────────────────────────────────────────────────┘

 Processo separado:  npm run coletor -- --loop 15
   scripts/coletor.ts ──► src/lib/coletor.ts ──► t.me/s/<canal> (HTML público)
                                             └─► encurtadores/lojas (troca link de afiliado por link direto)
                                             └─► PostgreSQL
```

**Três camadas, com uma regra simples:** a lógica de negócio (`src/lib/parser.ts`, `compat.ts`,
`montador.ts`, `links.ts`) é **pura**: recebe dados e devolve dados, sem banco, sem rede e sem React.
As rotas da API e o coletor são a "casca" que busca dados, chama essa lógica e grava ou responde.
Por isso dá para testar as regras sem subir banco nem servidor.

**O coletor roda como um processo separado do site.** Coleta é um trabalho longo, periódico e que
fala com servidores externos. Se o site cai, o coletor continua, e o contrário também. É o mesmo
desenho de "worker + web" que se usa com filas em produção, só que em versão caseira (um laço com `setTimeout`).

### Mapa de pastas

| Pasta / arquivo | Papel |
|---|---|
| `src/app/page.tsx`, `layout.tsx` | entrada do site (App Router) |
| `src/app/api/**/route.ts` | API REST (Route Handlers) |
| `src/components/` | interface React |
| `src/lib/parser.ts` | texto do post → preço, cupom, loja, categoria, título, chave do produto |
| `src/lib/compat.ts` | specs pelo título + regras de compatibilidade |
| `src/lib/montador.ts` | montador automático (busca combinatória) |
| `src/lib/links.ts` | link de afiliado → link direto da loja |
| `src/lib/telegram.ts`, `coletor.ts` | leitura de `t.me/s` e coleta |
| `src/lib/auth.ts`, `api.ts`, `limite.ts` | contas, sessão, proteção das rotas, limite de tentativas |
| `db/schema.sql` | tabelas e índices |
| `scripts/` | migração, importação do SQLite, coletor |
| `tests/` | testes (Vitest) |

---

## 3. Tecnologias: o que é e por que foi escolhida

### Next.js 16 (App Router)
- **O que é:** framework React com servidor embutido. Num mesmo projeto ficam as páginas e a API (Route Handlers em `app/api/.../route.ts`).
- **No projeto:** 17 rotas de API e uma página. A interface é toda client-side (`"use client"`) e conversa com a API por JSON.
- **Por quê:**
  - Um só projeto, uma só linguagem (TypeScript) e um só deploy para front e back, em vez de um Express e um Vite separados.
  - Os tipos são compartilhados: o tipo da resposta do montador (`RespostaMontagem`) é importado com `import type` pela interface. Se a API muda, o front quebra na compilação, não em produção.
  - `after()` permite responder na hora e continuar um trabalho em segundo plano (primeira coleta de um canal novo, "Coletar todos").
- **Detalhe que vale citar:** nesta versão do Next, `cookies()` é assíncrono e as rotas GET que leem a requisição (cookies, URL) são dinâmicas automaticamente. Com `cacheComponents` ligado, o que não depende da requisição pode ser pré-renderizado.
- **Alternativas:** Express + Vite (mais peças para manter) ou Remix (também serviria). Escolhi Next pela integração front/back e pela popularidade no mercado.

### React 19
- **No projeto:** componentes de função com hooks (`useState`, `useEffect`, `useCallback`, `useMemo`, `useRef`, `useContext`).
- **Padrões usados:**
  - **Estado "levantado"** no componente `Site` (ofertas, filtros, Meu PC) e passado por props.
  - **Busca com debounce:** o hook `useAtrasado` espera 250ms depois da última tecla antes de buscar.
  - **Cancelamento de resposta antiga:** cada `useEffect` de busca usa a flag `vivo`. Se o filtro mudou antes da resposta chegar, a resposta velha é ignorada. Isso evita uma *race condition* em que uma busca antiga sobrescreve a nova.
  - **Context** para o botão Fechar acionar a animação de saída do painel em que ele está, sem passar props por vários níveis.
- **Lint do React:** a regra `react-hooks/set-state-in-effect` proíbe `setState` síncrono dentro de `useEffect`, porque isso causa renders em cascata. Os `setState` ficam em callbacks de `fetch`, `setTimeout` e `requestAnimationFrame`.

### TypeScript
- **Por quê:** o projeto tem muita estrutura de dados (oferta, peça, resultado de compatibilidade, montagem). Os tipos pegam erro de campo errado em tempo de compilação, e o editor autocompleta.
- **Exemplos para citar:**
  - **União discriminada:** `RespostaMontagem = { ok: true, ... } | { ok: false, erro }`. Depois de checar `r.ok`, o TypeScript sabe quais campos existem.
  - **Tipos de rota gerados pelo Next:** `RouteContext<"/api/canais/[id]">` tipa os parâmetros da URL.

### PostgreSQL
- **Por que trocar o SQLite:**
  - **Vários usuários escrevendo ao mesmo tempo:** o site e o coletor gravam juntos, e o SQLite trava o arquivo inteiro na escrita.
  - **Banco de servidor:** separado do processo da aplicação, com um caminho natural para hospedar.
  - **Recursos melhores:** `JSONB`, `DISTINCT ON`, índices parciais e funções de data.
- **Recursos usados:**

| Recurso | Para quê | Onde |
|---|---|---|
| `INSERT ... ON CONFLICT DO UPDATE` (*upsert*) | regravar o mesmo post sem duplicar; a coleta é **idempotente** | `salvarOferta` |
| Chave primária composta `(canal, msg_id)` | identidade natural de uma mensagem do Telegram | `ofertas` |
| Índice único em `lower(email)` / `lower(username)` | e-mail e canal sem diferenciar maiúscula | `usuarios`, `canais` |
| Índice parcial `WHERE link_direto IS NULL` | achar rápido só os links que faltam resolver | `ofertas_link_pendente` |
| `JSONB` | Meu PC, alertas e preferências: dados pequenos, por usuário, com formato que muda | `dados_usuario` |
| `DISTINCT ON (titulo)` | a foto mais recente de cada título | `/api/imagens` |
| `make_interval(days => $1)` | "últimos N dias" com parâmetro seguro | busca e montador |
| Transação + `LOCK TABLE` | o primeiro cadastro vira admin sem corrida entre dois cadastros simultâneos | `/api/auth/cadastro` |
| `ON DELETE CASCADE` / `SET NULL` | apagar o usuário leva as sessões e os dados dele; o canal só perde o "criado por" | `schema.sql` |

### node-postgres (`pg`), SQL escrito à mão, sem ORM
- **Por quê:**
  - As consultas são específicas: subconsultas correlacionadas para o histórico, `DISTINCT ON`, upsert com `CASE`. Escritas à mão, ficam claras e fáceis de otimizar com `EXPLAIN`.
  - Menos uma camada para aprender e depurar.
  - Toda consulta usa **parâmetros** (`$1, $2...`), então não existe SQL injection, mesmo montando o `WHERE` dinamicamente (`buscarOfertas`).
  - Um `Pool` único fica guardado em `globalThis` para o `next dev` não abrir conexões novas a cada recarga de módulo.
- **Trade-off honesto:** um ORM (Prisma, Drizzle) daria migrações versionadas e tipos gerados do banco. Aqui o `schema.sql` é idempotente (`CREATE ... IF NOT EXISTS`) e serve para um projeto deste tamanho.

### Cheerio
- **O que é:** um "jQuery no servidor": lê HTML e permite navegar com seletores CSS.
- **Por quê:** a prévia pública `t.me/s/<canal>` é HTML. Cheerio é leve e rápido, não abre navegador. Um Puppeteer seria desnecessário, porque a página não depende de JavaScript.

### bcryptjs
- **Por quê:** hash de senha lento de propósito, com *salt* embutido. O custo 11 deixa um ataque de força bruta caro. A versão em JS puro não precisa compilar nada nativo.

### Vitest + tsx
- **Vitest:** testes rápidos que entendem TypeScript e o alias `@/` sem configuração extra.
- **tsx:** roda os scripts em TypeScript direto (coletor, migração, importação), com `--env-file` para ler o `.env.local`.

### `node:sqlite` (nativo do Node 24)
- Usado só no script que importa o `ofertas.db` antigo, em modo **somente leitura**. Não precisou de nenhuma dependência extra para a migração.

### CSS puro com variáveis + tokens de movimento
- **Por quê não Tailwind ou CSS-in-JS:** o visual veio da versão anterior, já organizado em variáveis CSS (cores, espaçamentos, raios) com tema claro e escuro via `prefers-color-scheme`. Manter CSS puro foi a migração mais barata e sem dependência.
- **Animações:** seguem uma escala de *tokens* (durações, curvas, distâncias), por exemplo `--duration-fast: 250ms` e `--ease-smooth-out`. Tudo desliga com `prefers-reduced-motion` (acessibilidade).

---

## 4. Metodologias e decisões principais

### 4.1 Reescrita guiada por paridade
A reescrita de Python para TypeScript foi feita em três passos:
1. Portar os **testes** junto com o código. Os casos reais do Python viraram testes Vitest.
2. Rodar as duas versões nos **7.538 posts reais** e comparar campo a campo (preço, cupom, loja, categoria, specs). Isso é um *teste de caracterização*: a versão antiga define o comportamento esperado.
3. Rodar o montador nas duas versões com o mesmo orçamento e conferir que escolhem **as mesmas peças**.

**Armadilhas encontradas (boas para contar):**
- O `\w` e o `\b` do JavaScript só entendem ASCII. Um título começando com "Água" perdia o "Á". Troquei por classes Unicode (`\p{L}`) com a flag `u` onde o texto ainda tem acento.
- O `round()` do Python e o `Math.round` do JS arredondam diferente em alguns casos. Fiz uma função `arred` própria.
- O `splitlines()` do Python reconhece mais quebras de linha que o `split("\n")`. Escrevi um equivalente.

### 4.2 Lógica pura separada de I/O
O montador recebe uma **lista de ofertas**, não uma conexão de banco. Os testes montam essa lista com o próprio parser e conferem o resultado, sem Postgres. Mesma ideia em `resolver(url, titulo, buscar)`: a função de rede é injetada, e o teste passa uma falsa que falha se alguém tentar acessar a internet (*injeção de dependência* simples).

### 4.3 Parser por heurísticas (regex + tabelas)
- Os posts não têm formato padrão. O parser testa os formatos conhecidos em ordem de prioridade:
  - "De R$ X por R$ Y" ganha de um preço solto;
  - preço parcelado tem peso menor que o preço à vista;
  - vírgula como separador de milhar no formato americano ("R$ 4,537").
- A categoria é a **primeira regra que bate** numa lista ordenada. A ordem importa: "Kit CPU + placa" vem antes de "Processador".
- O **valor no cartão** vem do post quando ele informa. Senão é estimado pela loja (Pix ÷ 0,85 na KaBuM, Pichau e Terabyte), e a interface mostra "≈" quando é estimativa.
- A **chave do produto** agrupa o mesmo item ao longo do tempo: título sem acento, sem palavras vazias, primeiras 7 palavras. Com ela saem o histórico de preço e o selo "menor preço".
- **Trade-off:** heurística erra. Exemplos: "A620AM" não era reconhecido (corrigido) e alguns headsets caem como placa-mãe. A defesa é cobrir cada caso real com teste antes de mudar.

### 4.4 Compatibilidade de peças
- Extrai **specs** do título: socket, tipo de memória, formato (ITX, Micro-ATX, ATX), consumo da placa de vídeo, potência da fonte.
- Cruza com tabelas: chipset → socket/memória, consumo de cada GPU, Ryzens que vêm sem cooler.
- Devolve uma lista de `{nivel: erro | aviso | info | ok, msg, itens}`.
- **Fonte recomendada:** (CPU + GPU + 75W) × 1,5, arredondado para cima de 50 em 50W.
- **"Não sei" é diferente de "não encaixa":** quando o título não traz a informação, o resultado é `info` ("confira") em vez de um palpite. E o campo `falta` separa "falta uma peça" de "esta peça conflita".

### 4.5 Montador automático (busca combinatória com poda)
1. Pega o **menor preço de cada produto** no período.
2. Descarta **outliers**: preço abaixo de metade da mediana do mesmo modelo (ex.: "RTX 5070 Ti por R$ 9", erro de leitura).
3. **Poda:** para cada combinação de socket + memória + formato, fica só a placa-mãe mais barata. Memória, SSD, gabinete e cooler entram sempre pelo mais barato que serve. A busca de verdade fica só em processador × placa × placa de vídeo.
4. **Nota do PC:** média harmônica ponderada (70% GPU, 30% CPU). A média harmônica pune desequilíbrio: uma GPU forte com CPU fraca não ganha nota alta.
5. Fica a maior nota dentro do orçamento. No empate, a mais barata. Se nada cabe, informa quanto custaria o PC mais barato possível.
6. **Modo parcelado:** compara e limita pelo total no cartão em vez do Pix.

### 4.6 Coleta (scraping responsável)
- Usa a **prévia pública** `t.me/s/<canal>`, sem chave de API e sem login.
- **Incremental:** guarda o maior `msg_id` de cada canal e para de paginar quando alcança o que já tinha (`?before=<id>`).
- **Educado com o servidor:** 1,5s entre páginas, uma tentativa extra em falha de rede, e "um canal com erro não derruba os outros" (o erro fica gravado no canal e aparece na tela).
- **Idempotente:** coletar duas vezes não duplica nada, graças ao upsert.
- **Link direto:** segue os redirecionamentos do encurtador, tira os parâmetros de rastreio (`utm_*`, `tag`...) e normaliza o link por loja. Se a loja responde 429 ("muitos acessos"), para de insistir naquele domínio até a próxima rodada.
- **"Coletar todos":** a rota responde na hora e a coleta roda com `after()`. O progresso fica num objeto em memória e a tela consulta a cada 2 segundos (*polling*). Uma trava impede duas coletas gerais ao mesmo tempo.
- **Cadastro de canal pela tela:** antes de salvar, o site abre a prévia e mostra o que o parser entendeu. Ele recusa canal sem prévia pública (o Telegram responde com redirecionamento), canal repetido e canal sem nenhuma mensagem com preço. É validação com o usuário no circuito, em vez de aceitar qualquer link.

### 4.7 Autenticação e segurança
- **Sessão com token opaco em cookie, não JWT:**
  - No login é gerado um token aleatório de 32 bytes, que vai num cookie `httpOnly` (o JavaScript da página não lê, o que protege contra roubo por XSS).
  - No banco fica só o **SHA-256** do token. Se o banco vazar, os tokens não servem.
  - **Por que não JWT:** sessão no banco pode ser revogada na hora (o "sair" apaga a linha). JWT não tem revogação simples, e aqui não há vários serviços que precisariam validar o token sem consultar o banco.
- **Senhas:** bcrypt custo 11, mínimo de 8 caracteres.
- **Força bruta:** no máximo 10 tentativas de login por e-mail a cada 15 minutos.
- **Enumeração de e-mails:** o login responde a mesma coisa para e-mail inexistente e senha errada, e roda o bcrypt mesmo quando o e-mail não existe. Assim, o tempo de resposta também não denuncia quais e-mails têm conta.
- **CSRF:**
  - o cookie é `SameSite=Lax`, então o navegador não o envia em POST vindo de outro site;
  - além disso, toda rota que altera dados confere se o cabeçalho `Origin` é o próprio site.
- **Autorização:** quem adicionou um canal, ou o admin, pode editar e remover. O primeiro cadastro vira admin.
- **Entrada do usuário:**
  - SQL sempre parametrizado;
  - `%` e `_` escapados no `LIKE` da busca;
  - tamanho máximo nos dados salvos (200 KB) e no máximo 30 peças por verificação de compatibilidade;
  - React escapa todo texto. O post original vira links sem `dangerouslySetInnerHTML`: o texto é cortado nas URLs e cada pedaço vira um nó React.
- **Busca sem acento:** a coluna `titulo_busca` guarda o título em minúsculas e sem acento já na gravação. A alternativa seria a extensão `unaccent` do Postgres, que exige permissão de superusuário para instalar.

### 4.8 Interface e experiência
- **Mostrar na hora o que já se tem:** o modal do produto abre com os dados do card e completa com histórico e post quando a API responde. O carregamento usa um texto com brilho em vez de tela vazia.
- **Persistência por conta:** o que antes ficava no `localStorage` (Meu PC, alertas, filtros) vai para o Postgres via `PUT /api/usuario`. A "última visita" é marcada com `navigator.sendBeacon` ao sair da página, porque é o único envio que o navegador garante mesmo com a aba fechando.
- **Alertas:** Notifications API do navegador, com consulta a cada 2 minutos por ofertas novas desde a última avisada.
- **Animações:**
  - Abrir e fechar painel é uma pequena máquina de estados (entrando → aberto → fechando → desmonta). O componente só desmonta depois da animação de saída.
  - Para a transição de entrada funcionar, o estado inicial é pintado num quadro antes de virar "aberto" (dois `requestAnimationFrame`). Um `setTimeout` de reserva cobre a aba em segundo plano, onde o `requestAnimationFrame` pausa.
- **Acessibilidade:** `aria-label` nos botões de ícone, `role="dialog"`, foco visível, Esc fecha os painéis, e `prefers-reduced-motion` desliga as animações.

### 4.9 Testes
- **Unitários (Vitest, 46 testes):**
  - parser: 30 posts reais com o resultado esperado;
  - compatibilidade: regras e casos de chipset;
  - links: limpeza e página "social" do Mercado Livre;
  - montador: orçamento, período, outliers, parcelado;
  - leitura do HTML do Telegram.
- **Paridade:** comparação com a versão em Python nos dados reais (seção 4.1).
- **Manual no navegador:** cadastro, Meu PC salvo depois de recarregar, adicionar, coletar e remover canal, montador, modal do produto.
- **O que falta:** testes automáticos de ponta a ponta (Playwright) e testes das rotas com um banco de teste.

---

## 5. Limitações conhecidas (e o que eu faria a seguir)

Saber apontar limitações conta pontos numa entrevista.

| Limitação | Por que é assim hoje | Próximo passo |
|---|---|---|
| Limite de tentativas e progresso do "Coletar todos" ficam **em memória** | um único processo; simples | Redis ou tabela no Postgres, se houver mais de uma instância |
| Preço em `DOUBLE PRECISION` | os valores só são exibidos e comparados, não há contabilidade | `NUMERIC(12,2)` se houver cálculo financeiro de verdade |
| Schema sem migrações versionadas | `schema.sql` idempotente basta para o tamanho atual | ferramenta de migração (Drizzle Kit, node-pg-migrate) |
| Scraping depende do HTML do Telegram | não há API pública de leitura sem login | o modo com API oficial (Telethon na versão Python) como alternativa |
| Parser por heurística erra em títulos fora do padrão | os posts não têm formato | mais casos reais nos testes; talvez um classificador |
| Busca com `LIKE '%palavra%'` | rápida o bastante para ~10 mil ofertas | índice trigram (`pg_trgm`) ou busca full-text do Postgres |
| Sem paginação na API (limite de 500) | a tela mostra o que cabe | paginação por cursor (`data`, `msg_id`) |
| Coletor como laço com `setTimeout` | sem infraestrutura extra | agendador (cron, fila) em produção |

---

## 6. Perguntas prováveis e respostas curtas

**"Por que Next.js e não um back-end separado?"**
Um projeto só, com TypeScript de ponta a ponta e tipos compartilhados entre API e interface. Para o tamanho deste sistema, separar em dois serviços seria custo sem benefício. Se a API precisasse atender um app mobile, ela já é REST/JSON e poderia ser separada.

**"Por que PostgreSQL?"**
Vários usuários e o coletor escrevendo ao mesmo tempo, dados relacionais (ofertas, canais, usuários) e recursos que usei de fato: upsert para coleta idempotente, JSONB para preferências, `DISTINCT ON` e índice parcial.

**"Por que não usou ORM?"**
As consultas são específicas e eu queria ver o SQL. Todas usam parâmetros, então não há injection. Num time maior eu usaria Drizzle ou Prisma, pelas migrações versionadas e pelos tipos gerados.

**"Como funciona o login? Por que não JWT?"**
Token aleatório em cookie `httpOnly` e `SameSite=Lax`, com só o hash dele no banco. Sessão no banco pode ser revogada na hora e não exige gerenciar a expiração e a rotação de JWT. Senha em bcrypt, com limite de tentativas e resposta igual para e-mail inexistente e senha errada.

**"Como você protege contra CSRF e XSS?"**
CSRF: `SameSite=Lax` mais a conferência do `Origin` em toda rota que altera dados. XSS: React escapa o texto, nunca uso `dangerouslySetInnerHTML`, e o cookie de sessão é `httpOnly`.

**"Como garantiu que a reescrita não quebrou nada?"**
Portei os testes junto e rodei as duas versões nos 7.538 posts reais, comparando campo a campo. Deu 7.535 idênticos, e as 3 diferenças eram um caractere invisível. O montador escolheu exatamente as mesmas peças.

**"O que é idempotência e onde você usou?"**
Repetir a operação não muda o resultado além da primeira vez. A coleta usa `INSERT ... ON CONFLICT DO UPDATE` com a chave `(canal, msg_id)`: coletar o mesmo canal duas vezes não duplica oferta. O `schema.sql` também pode rodar várias vezes.

**"Explique o montador."**
É uma busca combinatória com poda. Reduzo as opções (placa mais barata por socket, memória e formato; peças de apoio sempre as mais baratas que servem), testo processador × placa × GPU, dou nota com média harmônica ponderada (penaliza desequilíbrio) e fico com a melhor dentro do orçamento. Antes, removo preços absurdos comparando com a mediana do modelo.

**"Qual foi o bug mais interessante?"**
1. O `\b` e o `\w` do JavaScript só conhecem ASCII: um título que começava com "Á" perdia a letra. Resolvi com classes Unicode.
2. O navegador devolvia a duração da animação como `.35s` e o código lia como 0,35 ms, então os painéis sumiam sem animar.
3. O leitor de chipset não reconhecia "A620AM". Corrigi e medi o ganho nos dados reais: mais 6 placas reconhecidas e nenhuma piora.

**"Como você lida com race conditions?"**
- **Na interface:** cada busca ignora a própria resposta se o filtro mudou antes dela chegar.
- **No cadastro:** transação com `LOCK TABLE` para dois cadastros simultâneos não virarem admin.
- **Na coleta:** uma trava em memória impede dois "Coletar todos" ao mesmo tempo.

**"O que você melhoraria?"**
Os itens da seção 5. Os três primeiros seriam: testes de ponta a ponta com Playwright, busca com `pg_trgm` e estado compartilhado (Redis) para rodar mais de uma instância.

**"Scraping não é problemático?"**
Leio só a prévia pública que o próprio Telegram oferece sem login, com intervalo entre páginas e parando quando já tenho as mensagens. É para uso pessoal. Se fosse um produto, o caminho seria a API oficial, com autorização dos canais.

---

## 7. Glossário rápido

| Termo | Em uma frase |
|---|---|
| App Router | sistema de rotas do Next em que pastas viram URLs (`app/api/canais/route.ts` → `/api/canais`) |
| Route Handler | função `GET`/`POST`... exportada de um `route.ts`; recebe `Request` e devolve `Response` |
| `"use client"` | marca o componente para rodar no navegador (tem estado e eventos) |
| Hook | função do React que dá estado ou efeito a um componente de função (`useState`, `useEffect`) |
| Debounce | esperar o usuário parar de digitar antes de agir |
| Upsert | inserir ou, se já existe, atualizar (`ON CONFLICT DO UPDATE`) |
| Idempotente | rodar de novo não muda o resultado |
| JSONB | coluna JSON binária do Postgres, indexável e consultável |
| Índice parcial | índice só das linhas que atendem uma condição |
| Token opaco | valor aleatório sem significado, que só o servidor sabe validar (o contrário do JWT) |
| `httpOnly` | cookie que o JavaScript da página não consegue ler |
| `SameSite=Lax` | o navegador não envia o cookie em POST vindo de outro site |
| CSRF | outro site fazer o seu navegador enviar uma ação para o meu site |
| XSS | injetar script na página de outra pessoa |
| Teste de caracterização | teste que registra o comportamento atual de um sistema antes de mudá-lo |
| Média harmônica | média que puxa para o menor valor; usada para punir desequilíbrio |
| Outlier | valor fora do padrão (aqui: preço absurdo por erro de leitura) |
| Polling | consultar de tempos em tempos se algo mudou |
| `sendBeacon` | envio que o navegador garante mesmo fechando a aba |
| `prefers-reduced-motion` | preferência do sistema para menos animação |
