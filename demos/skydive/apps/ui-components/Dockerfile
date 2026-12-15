FROM node:24-bookworm-slim AS build
WORKDIR /ui
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
FROM node:24-bookworm-slim
WORKDIR /ui
ENV NODE_ENV=production PORT=3001 HOSTNAME=0.0.0.0
COPY --from=build /ui/.next/standalone ./
COPY --from=build /ui/.next/static ./.next/static
USER node
EXPOSE 3001
CMD ["node","server.js"]
