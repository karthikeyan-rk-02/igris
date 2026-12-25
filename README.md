# IGRIS — The Shadow Commander

A ChatGPT-inspired AI assistant powered by server-side Gemini API integration, built with React, TypeScript, Tailwind CSS, Express, IndexedDB, and full Progressive Web App (PWA) support.

## Features

- **Real Server-Side AI Integration**: Streams live responses via the official `@google/genai` SDK Interactions API (`/api/chat`) with multi-turn context, automatic title generation (`/api/title`), request cancellation, rate limiting, and structured error handling.
- **Branded Model Selector**: Exposes **Recommended** (balanced speed and quality for everyday conversations, writing, and coding) and **Reasoning** (deeper analysis for complex problems). Internal model identifiers remain strictly server-side.
- **Multimodal Image Upload & Optional Image Creation**: Attach PNG, JPEG, or WebP images directly from the **Command IGRIS** composer (`+` menu, drag-and-drop, or clipboard paste) for real visual analysis in chat. Includes a **Create image** composer mode (aspect ratios `1:1`, `16:9`, `9:16`, `4:3`, `3:4`) backed by `/api/images/generate`; when `ENABLE_IMAGE_GENERATION=true` is not configured with a billing-enabled API key, the endpoint honestly reports setup required with no fake images.
- **ChatGPT-Style Interface**: Collapsible desktop sidebar and mobile slide-over drawer, date-grouped history, search, inline rename, delete confirmation, model selector, auto-resizing **Command IGRIS** composer, copy buttons, edit latest message, regenerate response, and scroll-to-bottom control.
- **Typography**: `Inter` for body text, `Manrope` for display headings and the `IGRIS` wordmark, and `JetBrains Mono` for code blocks, with system fallbacks.
- **Safe Markdown & Syntax Highlighting**: Supports headings, lists, blockquotes, GFM tables, inline code, and fenced code blocks with `highlight.js` syntax highlighting and one-click code copy.
- **Local Persistence**: Conversations, drafts, and settings persist in browser IndexedDB behind a clean repository interface ready for future cloud sync. Legacy model preferences are automatically migrated. Export history as JSON anytime.
- **Progressive Web App (PWA)**: Valid `manifest.webmanifest`, transparent knight-crest favicon and icon suite (`favicon.ico`, `favicon.svg`, `favicon-16x16.png`, `favicon-32x32.png`, `favicon-48x48.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, plus safe-zone `icon-512-maskable.png`), Workbox service worker (`NetworkOnly` for `/api/*` so private chats are never cached), offline fallback page (`/offline.html`), offline banner, and in-app install UI with iOS Safari guidance.
- **Themes**: Shadow Navy (default), Midnight, and Daylight light mode with reduced-motion support.

## Project Structure

```
server.ts               # Express + Vite full-stack entry point
server/
  config.ts             # Public model definitions, server-side mapping, limits
  gemini.ts             # Shared @google/genai client & error classifier
  rateLimiter.ts        # Sliding-window IP rate limiter
  validation.ts         # Payload validation, image uploads, Interactions API mapping
public/
  favicon.ico           # Transparent multi-size favicon (16/32/48)
  favicon.svg           # Transparent vector knight crest favicon
  favicon-*.png         # Transparent tab favicons (16/32/48)
  apple-touch-icon.png  # Transparent Apple Touch icon (180x180)
  icon-*.png            # PWA icons (192/512 transparent + maskable safe-zone)
  offline.html          # Offline fallback page
src/
  components/           # Modular UI components
  hooks/                # useChatApp, useOnlineStatus, usePWAInstall
  services/             # IndexedDB repository & SSE API client
  types/                # Shared TypeScript interfaces
  utils/                # Date grouping, search, formatting, URL validation
```

## Configuration

1. Copy `.env.example` to `.env` for local development (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
2. Set your server-side API key and optional model mapping:
   ```env
   GEMINI_API_KEY="your_gemini_api_key"
   RECOMMENDED_MODEL="gemini-3.5-flash-lite"   # optional server-side mapping for Recommended
   REASONING_MODEL="gemini-helium"             # optional server-side mapping for Reasoning

   # Optional: set to "true" only when GEMINI_API_KEY has billing enabled for image generation
   ENABLE_IMAGE_GENERATION="false"
   IMAGE_GENERATION_MODEL="gemini-3.1-flash-lite-image"
   ```
   In Google AI Studio, configure `GEMINI_API_KEY` via **Settings > Secrets**. Never prefix this key with `VITE_`.

## Development

```bash
npm install
npm run dev
```

The Express + Vite server runs on `http://localhost:3000`.

## Testing & Linting

```bash
npm test      # Run Node unit tests for server validation, rate limiter, and chat helpers
npm run lint  # TypeScript check
```

## Production Build & Deployment

```bash
npm run build   # Builds frontend into dist/ and server into dist-server/server.js
npm start       # Serves API + built static app + SPA fallback on PORT (default 3000)
```

Deploy behind **HTTPS** (such as Google Cloud Run, Render, Fly.io, or Railway) so service worker registration and PWA installation work across desktop and mobile browsers.

### Verifying the PWA

1. Open the app over `https://` or `http://localhost:3000`.
2. In Chrome/Edge DevTools, check **Application > Manifest** and **Application > Service Workers** to confirm icons, `manifest.webmanifest`, and an active service worker.
3. Toggle **Offline** in DevTools Network tab: cached app shell and previously saved conversations remain accessible, and sending a message displays an offline notice instead of a fake response.
4. Click **Install Igris** in the sidebar (or Settings > App & PWA) to install on desktop/Android, or follow the guided **Add to Home Screen** steps on iOS Safari.
