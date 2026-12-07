# ─────────────────────────────────────────────────────────────────────────────
# Bluetick — Server Dockerfile
# Used by Coolify for the API/backend service
# Build context: ./server
# ─────────────────────────────────────────────────────────────────────────────
FROM node:22-alpine

# Install dumb-init for proper signal handling in Docker
RUN apk add --no-cache dumb-init

WORKDIR /app

# Install dependencies (production only for smaller image)
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

# Copy server source
COPY . .

# Create writable runtime directories, then hand ownership of the whole app to the
# unprivileged `node` user (uid 1000, built into the image) and drop root. The container
# no longer runs as root (#55). If LOG_DIR / uploads are mounted on a volume, make that
# volume writable by uid 1000.
RUN mkdir -p logs public/uploads plugins \
    && chown -R node:node /app
USER node

# Expose port (Coolify injects $PORT at runtime, default 5000)
EXPOSE 5000

# Container health check: hits the lightweight /health route (no DB). Node 22 has global fetch.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Use dumb-init as PID 1 for proper signal handling
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "index.js"]
