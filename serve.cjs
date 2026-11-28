const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const files = {
  '/': ['index.html', 'text/html'],
  '/index.html': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/model.js': ['model.js', 'text/javascript'],
  '/match.js': ['match.js', 'text/javascript'],
  '/live.js': ['live.js', 'text/javascript'],
  '/orbit.webp': ['orbit.webp', 'image/webp']
};
http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (!Object.hasOwn(files, pathname)) return response.writeHead(404).end();
  const [file, type] = files[pathname];
  fs.readFile(path.join(__dirname, 'dist', file), (error, data) => {
    if (error) return response.writeHead(500).end();
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(data);
  });
}).listen(8010, '127.0.0.1', () => console.log('Robot Sumo: http://127.0.0.1:8010'));
