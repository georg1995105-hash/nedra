import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  dir: { type: 'string', default: '.' }, port: { type: 'string', default: '4173' },
} });
const root = resolve(values.dir);
const mime = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml', '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg',
};

createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://127.0.0.1');
    const pathname = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    const path = resolve(root,'.' + pathname);
    if (!path.startsWith(root+sep) || pathname.split('/').some(part => part.startsWith('.'))) {
      res.writeHead(404).end();
      return;
    }
    const file = await stat(path);
    if (!file.isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200,{ 'Content-Type':mime[extname(path)] ?? 'application/octet-stream',
      'Content-Length':file.size, 'Cache-Control':'no-store' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(path).on('error',() => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
}).listen(Number(values.port),'127.0.0.1',() => console.log(`NEDRA at http://127.0.0.1:${values.port}`));
