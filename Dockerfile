FROM node:26.15.0-alpine3.25 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM node:26.15.0-alpine3.25 AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:26.15.0-alpine3.25 AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
ENV SUPABASE_URL=https://cnfzkmtraitcpxnckrlf.supabase.co
RUN node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > .session-secret && chown app:app .session-secret
USER app
EXPOSE 3000
CMD ["node", "server.js"]
