FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY client.js ./
COPY public ./public
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
COPY package*.json ./
RUN npm install --omit=dev
COPY server.js ./
COPY --from=build /app/public ./public
EXPOSE 8080
CMD ["node", "server.js"]
