# syntax=docker/dockerfile:1.7
FROM node:20-alpine

RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

COPY . .
RUN npm run build

EXPOSE 1337

VOLUME ["/app/public/uploads"]

CMD ["npm", "start"]
