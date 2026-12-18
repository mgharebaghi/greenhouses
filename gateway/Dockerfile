FROM node:22-alpine
WORKDIR /srv
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY gateway/server.cjs ./
USER node
EXPOSE 8787
CMD ["node","server.cjs"]
