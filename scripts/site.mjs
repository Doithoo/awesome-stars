import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { siteFiles } from './site-files.mjs';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
};

async function readAsset(file) {
  const path = join(root, file);
  if (!/^[\w./-]+$/.test(file) || file.split('/').includes('..') || await realpath(path) !== path) {
    throw new Error('Expected a regular site path for ' + file);
  }
  return readFile(path);
}

export async function buildSite(output) {
  await rm(output, { recursive: true, force: true });
  for (const file of siteFiles) {
    const bytes = await readAsset(file);
    const destination = join(output, file);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes);
  }
}

export function previewServer() {
  return createServer(async (request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    }
    const path = request.url.split('?')[0];
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (!path.startsWith('/') || !siteFiles.has(file)) return response.writeHead(404).end();
    try {
      const bytes = await readAsset(file);
      response.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': types[extname(file)],
        'Content-Length': bytes.length,
      }).end(bytes);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const target = process.argv[2];
  if (target === 'build') {
    await buildSite(join(root, 'dist'));
    console.log('Built ' + siteFiles.size + ' files in dist/');
  } else {
    const port = Number(target);
    previewServer().listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
  }
}
