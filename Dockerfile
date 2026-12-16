# 阶段 1：构建前端与后端 TypeScript
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY server/package.json server/package-lock.json ./server/
RUN npm --prefix server ci

COPY . .
RUN npm run build && npm --prefix server run build

# 阶段 2：轻量生产镜像
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/server/data

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/server/package.json ./server/package.json
COPY --from=builder /app/server/package-lock.json ./server/package-lock.json
RUN npm --prefix server ci --omit=dev

COPY --from=builder /app/server/dist ./server/dist

RUN mkdir -p /app/server/data/uploads

EXPOSE 3001
CMD ["node", "server/dist/index.js"]
