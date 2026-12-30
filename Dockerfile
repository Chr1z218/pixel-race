FROM node:22-alpine
WORKDIR /app
COPY index.html fit-assets.js catalog-assets.js build.mjs server.mjs ./
COPY netlify/lib/room-core.mjs ./netlify/lib/room-core.mjs
RUN node build.mjs && gzip -k -6 public/index.html public/fit-assets.js public/catalog-assets.js
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.mjs"]
