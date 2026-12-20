FROM node:24-bookworm-slim
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional

COPY server.js ./
COPY src/ ./src/
COPY db/ ./db/
COPY scripts/ ./scripts/
RUN npm run openapi

ENV HOST=0.0.0.0
USER node
EXPOSE 3000
CMD ["node", "server.js"]
