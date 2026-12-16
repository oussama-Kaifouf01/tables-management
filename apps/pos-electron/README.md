# Ordevo POS Electron

This is the desktop shell for the shared web POS. It loads `terminal.html` and
exposes the same `__ORDEVO_NATIVE__` printer bridge used by the Android APK.

Network receipts are sent directly from Electron with Node TCP sockets to the
configured printer, normally port `9100`. Discovery probes the active `/24`
private LAN for raw ESC/POS endpoints. No browser companion is needed.

```sh
npm install
npm run build
npm start
```

Set `ORDEVO_POS_URL` when testing another deployed POS URL. The Electron shell
must be rebuilt/released when its native bridge changes; web-only POS changes
can continue to ship through the normal web deployment.
