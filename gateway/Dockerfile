FROM node:22-alpine AS deps
WORKDIR /srv
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
FROM node:22-alpine
WORKDIR /srv
COPY --from=deps /srv/node_modules/next/dist/compiled/ws ./node_modules/next/dist/compiled/ws
COPY gateway/server.cjs gateway/pairing.cjs ./
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.cjs"]
