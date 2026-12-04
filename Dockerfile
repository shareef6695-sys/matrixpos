# MatrixPOS as a container, for a self-hosted site such as the Riyadh (GCC) site in deploy/gcc.
# The UK site runs on Vercel and doesn't use this file.
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
# Baked in at build time too, so pages rendered during the build know which site they belong to.
ARG MATRIXPOS_REGION=GCC
ENV MATRIXPOS_REGION=$MATRIXPOS_REGION NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ARG MATRIXPOS_REGION=GCC
ENV NODE_ENV=production MATRIXPOS_REGION=$MATRIXPOS_REGION NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
# Applies any new database migrations, encrypts card machine keys saved in plain text, then starts the site.
ENTRYPOINT ["tini", "--"]
CMD ["sh", "-c", "npx prisma migrate deploy && node scripts/encrypt-secrets.mjs && npx next start -p ${PORT}"]
