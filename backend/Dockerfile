FROM node:24-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Dev dependencies stay: the Prisma CLI is needed at start-up to apply migrations.
RUN npx prisma generate && npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/data ./data
COPY --from=build /app/package.json ./
# Run unprivileged; the uploads volume inherits this ownership the first time it is created.
RUN mkdir -p uploads && chown -R node:node /app/uploads
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
