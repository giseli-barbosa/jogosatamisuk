# apps/server/Dockerfile
FROM node:22-alpine AS build
WORKDIR /repo

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN npm ci

COPY packages/shared packages/shared
COPY apps/server apps/server

RUN npm run build -w packages/shared \
  && npm run build -w apps/server \
  && npx prisma generate --schema apps/server/prisma/schema.prisma

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app/apps/server

COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/package.json /app/package.json
COPY --from=build /repo/packages/shared/package.json /app/packages/shared/package.json
COPY --from=build /repo/packages/shared/dist /app/packages/shared/dist
COPY --from=build /repo/apps/server/package.json /app/apps/server/package.json
COPY --from=build /repo/apps/server/dist /app/apps/server/dist
COPY --from=build /repo/apps/server/prisma /app/apps/server/prisma

RUN addgroup -S jogos \
  && adduser -S jogos -G jogos \
  && mkdir -p /data \
  && chown -R jogos:jogos /data /app

USER jogos
EXPOSE 3006

CMD ["sh", "-c", "npx prisma migrate deploy --schema prisma/schema.prisma && node dist/index.js"]