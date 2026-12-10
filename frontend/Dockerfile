FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node package*.json ./
COPY --chown=node:node server.js ./server.js
COPY --chown=node:node index.html styles.css app.js ./
USER node
EXPOSE 5500
CMD ["npm", "start"]
