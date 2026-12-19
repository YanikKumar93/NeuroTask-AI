import 'dotenv/config';
import { app } from './app.js';

if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'YOUR_API_KEY_HERE') {
  console.warn('[NeuroTask AI] GEMINI_API_KEY is not configured. AI features will remain unavailable; the API server will continue running.');
}

const port = Number(process.env.PORT ?? 3001);
const server = app.listen(port, () => {
  console.log(`NeuroTask API listening on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
