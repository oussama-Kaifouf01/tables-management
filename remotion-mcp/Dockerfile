FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
  ffmpeg libnss3 libdbus-1-3 libatk1.0-0 libgbm-dev libasound2 libxrandr2 \
  libxkbcommon-dev libxfixes3 libxcomposite1 libxdamage1 libatk-bridge2.0-0 \
  libpango-1.0-0 libcairo2 libcups2 unzip zip git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY src ./src
ENV DATA_DIR=/data/remotion-projects PORT=3000 NODE_ENV=production
RUN mkdir -p /data/remotion-projects
EXPOSE 3000
CMD ["npm","start"]
