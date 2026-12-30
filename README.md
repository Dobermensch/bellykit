# Bellykit

Bellykit is a private browser toolbox. Images, PDFs, data, code, and everyday utilities run on the visitor's device.

## Stack

- React 19 + TypeScript
- Vite
- React Router
- CSS custom properties (no CSS framework)
- pdf-lib and pdfjs-dist for PDF work
- Canvas APIs for image processing
- JSZip, qrcode, jsQR, JsBarcode
- js-yaml and marked
- Web Crypto, Web Audio, MediaRecorder
- Vitest for unit tests
- Playwright for end-to-end tests

## Scripts

```bash
npm install
npm run dev
npm test
npm run build
npm run test:e2e
```

## Deploy

The app is a static Vite build. Vercel uses `npm run build` and serves `dist`. `vercel.json` rewrites client routes to `index.html`.
