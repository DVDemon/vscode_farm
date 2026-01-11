# Stage 1: Build
FROM node:20-alpine AS builder

WORKDIR /app

# Копирование файлов зависимостей
COPY package.json package-lock.json* ./

# Установка зависимостей
# Используем npm install вместо npm ci, так как package-lock.json может отсутствовать
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

# Копирование исходного кода
COPY . .

# Создание директории public, если её нет (для Next.js)
RUN mkdir -p public

# Сборка приложения
RUN npm run build

# Stage 2: Production
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Создание пользователя для приложения
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Копирование собранного приложения
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json

# Копируем public директорию (она уже создана в builder stage)
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs

# Открытие порта
EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3000/api/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Запуск приложения
CMD ["node", "server.js"]
