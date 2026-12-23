# apps/web/Dockerfile
FROM node:22-alpine AS build
WORKDIR /repo

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN npm ci

COPY packages/shared packages/shared
COPY apps/web apps/web

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build -w packages/shared \
  && npm run build -w apps/web

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
ENV PORT=3005
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public

RUN addgroup -S jogos \
  && adduser -S jogos -G jogos \
  && chown -R jogos:jogos /app

USER jogos
EXPOSE 3005

CMD ["node", "apps/web/server.js"]