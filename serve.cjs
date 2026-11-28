const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const port = Number(process.env.SUMO_PORT || 8010);
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png'
};

http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  const type = types[path.extname(file)];
  if (request.method !== 'GET' || !/^[a-zA-Z0-9._-]+$/.test(file) || !type) return response.writeHead(404).end();
  fs.readFile(path.join(__dirname, 'dist', file), (error, bytes) => {
    if (error) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(bytes);
  });
}).listen(port, '127.0.0.1', () => console.log('Robot Sumo: http://127.0.0.1:' + port));
