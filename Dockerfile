# Waka server. Mount a persistent volume at /data (WAKA_DATA_DIR) or trips are lost on restart.
FROM node:22-alpine
WORKDIR /app
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev
COPY server ./server
ENV NODE_ENV=production WAKA_DATA_DIR=/data PORT=3000
VOLUME /data
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
USER node
CMD ["node", "server/src/server.js"]
