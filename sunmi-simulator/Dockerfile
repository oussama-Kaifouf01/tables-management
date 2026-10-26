FROM eclipse-temurin:17-jdk-jammy AS printer-apk

ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV PATH=${ANDROID_SDK_ROOT}/cmdline-tools/latest/bin:${ANDROID_SDK_ROOT}/platform-tools:${ANDROID_SDK_ROOT}/build-tools/35.0.0:${PATH}

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl unzip zip \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p "${ANDROID_SDK_ROOT}/cmdline-tools" \
    && curl -fsSL https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip -o /tmp/android-tools.zip \
    && unzip -q /tmp/android-tools.zip -d /tmp/android-tools \
    && mv /tmp/android-tools/cmdline-tools "${ANDROID_SDK_ROOT}/cmdline-tools/latest" \
    && rm -rf /tmp/android-tools /tmp/android-tools.zip \
    && yes | sdkmanager --sdk_root="${ANDROID_SDK_ROOT}" --licenses >/dev/null \
    && sdkmanager --sdk_root="${ANDROID_SDK_ROOT}" "platforms;android-35" "build-tools;35.0.0" "platform-tools"

WORKDIR /build
COPY printer/ ./printer/
RUN bash printer/build-apk.sh

FROM node:20-bookworm-slim AS app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl unzip libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /opt/android-sdk \
    && curl -fsSL https://dl.google.com/android/repository/platform-tools-latest-linux.zip -o /tmp/platform-tools.zip \
    && unzip -q /tmp/platform-tools.zip -d /opt/android-sdk \
    && rm /tmp/platform-tools.zip

ENV PATH=/opt/android-sdk/platform-tools:${PATH}
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY client.js ./
COPY public/ ./public/
RUN npm run build && npm prune --omit=dev
COPY server.js ./
COPY --from=printer-apk /build/out/sunmi-virtual-printer.apk ./sunmi-virtual-printer.apk

EXPOSE 3000
CMD ["node", "server.js"]
