/**
 * Build the full manual PDF WITH dashboard screenshots embedded (simulating
 * the browser environment), then verify images actually made it in.
 * Run: bun scripts/test-manual-pdf-images.ts
 */
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { extname } from 'path';

const PORT = 8787;

// Serve public/ so loadImage's relative fetches can resolve, mirroring the
// browser (global fetch with a base). Prepends the origin for relative URLs.
const server = createServer(async (req, res) => {
  try {
    const path = (req.url ?? '/').split('?')[0];
    const file = `/home/z/my-project/public${path}`;
    const data = await readFile(file);
    const types: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise<void>((r) => server.listen(PORT, r));

const origFetch = globalThis.fetch.bind(globalThis);
(globalThis as unknown as { fetch: unknown }).fetch = (url: string, init?: RequestInit) =>
  origFetch(typeof url === 'string' && url.startsWith('/') ? `http://127.0.0.1:${PORT}${url}` : url, init);

const { buildManualPdf } = await import('../src/lib/manual/pdf-export');
const { writeFileSync } = await import('fs');

const pdf = await buildManualPdf({ scope: 'full', portal: 'customer' });
const buf = Buffer.from(pdf.output('arraybuffer'));
writeFileSync('/tmp/render/manual-with-images.pdf', buf);

// Every documented page embeds its screenshot — count the embedded images.
const imageCount = (buf.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length;
console.log(`PDF with images: ${pdf.getNumberOfPages()} pages, ${(buf.length / 1024).toFixed(0)} KB, ${imageCount} embedded images`);
server.close();
// 64+ embedded JPEG screenshots (~60-100 KB each) push the manual to 60+
// pages and roughly 4-8 MB. Tiny page counts or missing images are failures.
if (imageCount < 64 || pdf.getNumberOfPages() < 60 || buf.length < 3_000_000 || buf.length > 9_000_000) {
  console.error(`FAIL: expected 64+ embedded images / 60+ pages / 3-9 MB — got ${imageCount} images, ${pdf.getNumberOfPages()} pages, ${(buf.length / 1024).toFixed(0)} KB`);
  process.exit(1);
}
console.log('PASS: every page screenshot embedded at a sane size');
