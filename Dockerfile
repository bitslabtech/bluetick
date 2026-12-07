# ─────────────────────────────────────────────────────────────────────────────
# Stage 1: Build React frontend
# ─────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS frontend-builder

WORKDIR /app/client

# Install dependencies first (cached layer)
COPY client/package*.json ./
RUN npm ci --prefer-offline

# Copy source and build
COPY client/ ./

# Frontend build arguments
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL

ARG VITE_TURNSTILE_SITE_KEY
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY

RUN npm run build

# ─────────────────────────────────────────────────────────────────────────────
# Stage 2: Production server
# ─────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS production

WORKDIR /app

# Install only production server dependencies
COPY server/package*.json ./
RUN npm ci --omit=dev --prefer-offline

# Copy server source
COPY server/ ./

# Copy built frontend dist into server so Express can serve it
COPY --from=frontend-builder /app/client/dist ./public/dist

# Create writable directories that the app needs at runtime, then drop root: hand the app
# to the unprivileged `node` user (uid 1000, built into the image) so the container does not
# run as root (#55).
RUN mkdir -p uploads logs public/uploads plugins \
    && chown -R node:node /app
USER node

# Expose port (Railway injects $PORT at runtime, default 5000)
EXPOSE 5000

# Container health check: hits the lightweight /health route (no DB). Node 22 has global fetch.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Start the server
CMD ["node", "index.js"]
