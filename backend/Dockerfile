# --- build stage ---
FROM node:22-slim AS builder
WORKDIR /app

# libssl necessario pro Prisma engine em debian slim
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
COPY prisma ./prisma
# --legacy-peer-deps: @rekog/mcp-nest declares a peer on @nestjs/platform-fastify
# (v11), which this project doesn't use (we're on platform-express, NestJS v10) -
# npm's default resolver treats that as unresolvable and fails the build without
# this flag, even though nothing here actually needs fastify.
RUN npm install --legacy-peer-deps

COPY . .
RUN npx prisma generate
RUN npm run build

# --- runtime stage ---
FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install --omit=dev --legacy-peer-deps

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

EXPOSE 3000
CMD ["node", "dist/main.js"]
