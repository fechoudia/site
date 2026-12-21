ARG NODE_VERSION=22

# Build: static site in dist/.
FROM node:${NODE_VERSION}-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Runtime: nginx (non-root, uid 101) serving only the built files.
FROM nginxinc/nginx-unprivileged:1.30-alpine-slim
ENV NGINX_ENTRYPOINT_QUIET_LOGS=1
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1:8080/healthz || exit 1
