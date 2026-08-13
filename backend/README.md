# CASEFILE: UMBRA — backend

Case management com RAG. Fantasia: dossiês investigados por um investigador humano + 3 sistemas
parceiros (ECHO, VERITAS, RETINA no front). Stack: NestJS + Postgres/pgvector + BullMQ + Gemini (LLM,
embeddings, TTS, audio understanding).

## Passo a passo local (rodar nessa ordem)

```bash
npm install
cp .env.example .env        # preencher GEMINI_API_KEY
docker compose -f docker-compose.dev.yml up -d   # sobe postgres+pgvector e redis local

npx prisma generate
npx prisma migrate dev --name init
```

Depois de rodar a primeira migration, rode o SQL abaixo manualmente (Prisma não cria índice de
similaridade vetorial sozinho — isso não existe na linguagem do schema.prisma):

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE INDEX IF NOT EXISTS evidence_embedding_idx
ON "Evidence"
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100);
```

(`lists = 100` é um chute razoável pra poucos milhares de linhas — não precisa afinar isso agora,
só se o volume de evidências crescer muito.)

```bash
npm run start:dev
```

## ⚠️ Não testado neste ambiente

Não consegui rodar `prisma generate` / `prisma migrate` no sandbox onde montei isso — o Prisma CLI
baixa os binários de engine de `binaries.prisma.sh`, que não está liberado na rede desse container.
`npm install` rodou limpo (438 pacotes). O schema e o código foram revisados à mão, mas o primeiro
`npx prisma generate` + `npx prisma migrate dev` na sua máquina é o teste real — se der erro de
sintaxe no `schema.prisma`, é ali que vai aparecer.

## Decisões de arquitetura (o "porquê")

- **`embedding Unsupported("vector(768)")`**: o Prisma não tem tipo nativo pra pgvector. Isso
  significa que o Prisma Client normal não lê/escreve esse campo — todo acesso a ele é via SQL raw
  (`$executeRaw`/`$queryRaw`), ver `EvidenceService.saveEmbedding` e `.semanticSearch`.
- **768 dimensões**: `gemini-embedding-001` gera 3072 por padrão, mas suporta Matryoshka
  Representation Learning — pedir `outputDimensionality: 768` trunca sem perder muita qualidade e
  deixa o índice mais leve.
- **Um provider só (Gemini)**: LLM, embeddings e TTS saem todos da mesma API key. A transcrição do
  áudio gerado usa o "audio understanding" nativo da Gemini em vez de um Whisper separado — um
  processo a menos rodando na VPS.
- **Fila por etapa (`generation`, `echo`, `indexing`)**: cada etapa do pipeline é um job BullMQ
  separado, igual ao padrão que você já usa no Nexus Dispatch. Isso é o que permite a UI mostrar
  progresso ao vivo por Socket.IO e o usuário "acionar o ECHO" evidência por evidência, em vez de
  tudo travar numa única request longa.
- **Evidência de imagem não passa por fila manual**: o RETINA no front é decorativo (zoom/scanline
  em CSS), não tem processamento real de imagem no MVP — o "laudo" é gerado e indexado
  automaticamente assim que o caso nasce, sem ação do investigador. Só o áudio precisa de clique
  manual, porque só ali tem uma etapa de IA (TTS) que faz sentido custar dinheiro sob demanda.
- **`hasPlantedInconsistency` / `plantedInconsistencyEvidenceId`**: gabarito interno gerado junto
  com a narrativa sintética. Não é exposto pro investigador — serve pra você validar depois se o
  VERITAS realmente aponta a contradição certa (métrica de qualidade do RAG, não só demo bonita).

## Próximos passos (seguindo seu fluxo)

1. `npm install` + `prisma generate` + `prisma migrate dev` local ✅ (você faz agora)
2. `npm run build` local pra garantir que compila
3. Testar os endpoints manualmente (Postman/Insomnia/curl) com uma `GEMINI_API_KEY` de teste
4. Deploy na VPS (EasyPanel, reaproveitando Postgres/Redis compartilhados — mas atenção: esse
   Postgres precisa ter a extensão `vector` disponível, então talvez precise trocar a imagem do
   serviço compartilhado por `pgvector/pgvector:pgXX` ou instalar a extensão manualmente)
5. Teste na VPS
6. Front (Next.js) — Dockerfile separado quando chegar nessa etapa
