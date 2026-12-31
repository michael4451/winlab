// Renders the app icons (needs Playwright).
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname; const b = await chromium.launch();
for (const s of [180, 192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<body style="margin:0"><svg width="${s}" height="${s}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0a1228"/><path d="M27 32 48 50 27 68" fill="none" stroke="#f4e07a" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><g fill="#86b3ff"><rect x="54" y="54" width="9" height="9" rx="1.500"/><rect x="65" y="54" width="9" height="9" rx="1.500"/><rect x="54" y="65" width="9" height="9" rx="1.500"/><rect x="65" y="65" width="9" height="9" rx="1.500"/></g></svg>`); await p.screenshot({ path: `${root}icons/icon-${s}.png` }); }
await b.close();
