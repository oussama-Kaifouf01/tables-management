# Ordevo POS Recorder

Cross-platform localhost companion used by the web POS to record a LAN RTSP camera. The browser never handles RTSP directly.

## macOS development

```bash
cd apps/pos-recorder
npm install
ORDEVO_RECORDER_API_KEY=choose-a-local-secret npm start
```

FFmpeg is installed with the package on macOS and Windows; Homebrew is not required.

The service listens on `127.0.0.1:17871`, records one order at a time, and stops 30 seconds after submission. Configure the same URL and key in Ordevo Network. Recordings are saved outside containers and served only through this authenticated localhost service.

For a web POS on another device, run the agent on the camera LAN using `ORDEVO_RECORDER_HOST=0.0.0.0`, firewall the port to the POS devices, and use HTTPS through a trusted local reverse proxy. Do not expose this port to the public internet.
