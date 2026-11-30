# Front (Vite) compilado e servido pelo Caddy, que também faz o HTTPS automático
# e encaminha /api para a API.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2.8
COPY --from=build /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
