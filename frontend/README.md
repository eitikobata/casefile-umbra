# CASEFILE: UMBRA — frontend

Next.js 14 (App Router), sem Tailwind — CSS Modules + design tokens manuais, porque a estética é
muito específica (CRT ciano fosforescente, referência direta às telas do Blade Runner 2049) pra
depender de utilities genéricas.

## Passo a passo local

```bash
npm install
cp .env.example .env   # aponta pro backend (local ou VPS)
npm run dev
```

Abre `http://localhost:3001` (ou a porta que o Next escolher se 3000 já estiver ocupada pelo
backend).

## ⚠️ Não testado neste ambiente

`npm run build` não rodou completo no sandbox onde montei isso — o Next tenta baixar `VT323` e
`IBM Plex Mono` de `fonts.googleapis.com` no build, e esse domínio não está liberado na rede do
sandbox. Testei o resto (TypeScript, JSX, todas as páginas e componentes) trocando temporariamente
as fontes por um stub — compilou limpo, zero erro de tipo. Então o único ponto não validado de
verdade é o download das fontes em si, que deve funcionar normal na sua máquina/CI com internet
normal.

## Decisões de design (o "porquê")

- **Sem Tailwind.** A referência visual é muito específica (CRT antigo, ciano fosforescente
  dessaturado, tipografia rústica) — CSS Modules com design tokens em `globals.css` dá controle
  fino sem lutar contra classes utilitárias genéricas.
- **`VT323` pro display, `IBM Plex Mono` pro corpo.** VT323 é literalmente desenhada simulando
  fósforo de CRT pixelado — é a peça "antiga/rústica" que você pediu. IBM Plex Mono cobre texto
  longo (depoimentos, resposta do VERITAS) sem cansar a leitura.
- **RETINA não faz zoom numa foto real.** Como o backend não guarda foto de verdade (só o laudo em
  texto, decisão que já tínhamos tomado), o efeito é um "scanner" com frames de grid/ruído
  avançando rápido (`components/RetinaViewer.tsx`) até revelar o laudo, letra por letra — mesma
  linguagem visual do scanner do 2049, adaptada pro que existe de verdade no dado.
- **Socket por página, não global.** `useCaseSocket` conecta só quando você tá numa página de
  caso específico e desconecta ao sair — evita conexões penduradas na lista de casos.
- **Toda atualização de socket dispara um refetch completo** do `GET /cases/:id`, em vez de tentar
  aplicar o payload do evento direto no estado. Mais simples, menos bug de estado dessincronizado —
  o volume de dados é pequeno o suficiente que isso não pesa.

## 🔊 Áudio

`lib/audioSync.ts` é o utilitário central: analisa a energia RMS de qualquer clipe **no navegador**
(Web Audio API, `decodeAudioData`), acha os picos reais (os "clacks"/beats de verdade do som), e
dispara callbacks nesses timestamps exatos. Isso significa que trocar qualquer arquivo de som não
exige recalcular nada no código — a análise roda de novo sozinha a cada load.

Arquivos em `public/sounds/`:
- **`zoom-in.mp3`** (2.4s, ~22 clacks) — usado no `RetinaViewer`, cada clack avança um frame do
  scanner
- **`select-lines.mp3`** (80ms) — toca uma vez ao passar o mouse numa linha da lista de casos, sem
  sincronização (curto demais pra precisar)
- **`select-travel.mp3`** → **`select-arrive.mp3`** → **`select-confirm.mp3`** — sequência
  encadeada ao clicar num caso (`components/CaseRow.tsx`): o botão pisca sincronizado com os picos
  do `select-confirm.mp3`, e só navega pra `/cases/[id]` depois que a sequência termina. `Esc`
  cancela a sequência em andamento.
- **`ambient-hum.mp3`** — loop de fundo, controlado pelo botão `SYS AUDIO` fixo no canto (
  `components/AmbientToggle.tsx`). Existe como botão, e não autoplay, porque **navegador nenhum
  deixa áudio tocar sem interação do usuário** — o clique no botão já é essa interação.

Se mandar um som novo pra outro efeito, não precisa de análise manual de novo — só troca o arquivo
em `public/sounds/` e aponta pra ele em `playWithPeakSync()`, a sincronização se resolve sozinha.

## Próximos passos

1. `npm install` + `npm run build` local (você valida o download das fontes) ✅
2. `npm run dev` e testar contra o backend rodando local
3. Testar contra o backend já em produção (troca só o `.env` pra apontar pra VPS)
4. Deploy na VPS — `Dockerfile` já separado do backend, como pedido
5. Configurar `umbra.eitikobata.com` apontando pro serviço do front no EasyPanel
6. Som do projetor, quando você mandar o arquivo
