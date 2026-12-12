# ─────────────────────────────────────────────────────────────────────────────
# Bluetick — Client Dockerfile
# Used by Coolify for the frontend/static service
# Build context: ./client
# ─────────────────────────────────────────────────────────────────────────────

# Stage 1: Build the React app
FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --prefer-offline && npm cache clean --force

COPY . .

# VITE_API_URL is passed as a build argument from Coolify environment variables
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL

ARG VITE_TURNSTILE_SITE_KEY
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY

RUN npm run build

# Stage 2: Serve with nginx (tiny, battle-tested static server)
FROM nginx:alpine AS production

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy our custom nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf

# nginx forwards /sitemap*.xml and /store/*/llms.txt to the API server: point it at this build's API
ARG VITE_API_URL
RUN API_ORIGIN="$(echo "${VITE_API_URL:-https://api.onedash.cloud}" | sed 's#/*$##')" \
    && sed -i "s#__API_ORIGIN__#${API_ORIGIN}#g" /etc/nginx/conf.d/default.conf \
    && nginx -t

# Copy built React app
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

# Container health check: busybox wget (shipped in nginx:alpine) against the static root (#55).
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
