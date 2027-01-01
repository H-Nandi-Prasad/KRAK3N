'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const port = Number(process.env.JOB_DESK_PORT || 4179);
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
const dir = path.join(__dirname, 'private');
const filename = path.join(dir, 'job-desk.json');
const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/app.css', 'app.css'],
  ['/filters.js','filters.cjs'], ['/lib.js','lib.js'], ['/app.js','app.js'], ['/local.js','local.js'],
  ['/vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.min.mjs'],
  ['/vendor/pdfjs/pdf.worker.min.mjs','vendor/pdfjs/pdf.worker.min.mjs']
]);
const types = { '.html':'text/html', '.js':'text/javascript', '.cjs':'text/javascript', '.mjs':'text/javascript', '.css':'text/css' };
let version = randomUUID();
const discovery = require('./search.cjs');
const server = http.createServer(async (req,res) => {
  const end = (code,msg) => {res.statusCode = code; res.end(msg);};
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; form-action 'none'");
  res.setHeader('Referrer-Policy','no-referrer');
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) return end(403);
  try {
    if (req.url === '/search' || req.url === '/details' || req.url === '/company') {
      if (req.method!=='POST' || req.headers.origin!==origin || req.headers['x-job-desk']!=='local') return end(403);
      res.setHeader('Content-Type','application/json');
      const chunks=[];
      let bytes=0;
      for await(const chunk of req){
        bytes+=chunk.length;
        if(bytes>8192)return end(413);
        chunks.push(chunk);
      }
      const params=JSON.parse(Buffer.concat(chunks));
      const result=req.url==='/company' ? await discovery.company(params) : req.url==='/search'? await discovery.search(params,process.env.BRAVE_SEARCH_API_KEY):await discovery.details(params);
      return end(200,JSON.stringify(result));
    }
    if (req.url === '/records') {
      if (req.headers['x-job-desk'] !== 'local') return end(403);
      res.setHeader('Content-Type', 'application/json');
      if (req.method === 'GET') {
        const data = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, '')) : {app:'job-desk',me:{},jobs:[],resumes:[],companies:[],searches:[]};
        return end(200,JSON.stringify({version,data}));
      }
      if (req.method !== 'PUT' || req.headers.origin !== origin) return end(403);
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 100 * 1024 * 1024) return end(413);
        chunks.push(chunk);
      }
      if (req.headers['if-match'] !== version) return end(409);
      const body = Buffer.concat(chunks);
      const value = JSON.parse(body);
      if (value.app !== 'job-desk' || !Array.isArray(value.jobs) || !Array.isArray(value.resumes) || !value.me) return end(400);
      fs.mkdirSync(dir, {recursive:true});
      const temp = filename + '.tmp';
      fs.writeFileSync(temp, body, {flush:true});
      fs.renameSync(temp, filename);
      version = randomUUID();
      return end(200,JSON.stringify({version}));
    }
    const file = files.get(req.url);
    if (req.method !== 'GET' || !file) return end(404);
    res.setHeader('Content-Type',types[path.extname(file)] + '; charset=utf-8');
    end(200,fs.readFileSync(path.join(__dirname,file)));
  } catch (error) {
    if(req.url==='/search'&&error.message?.startsWith('Invalid '))return end(400);
    console.error('Local request error',error.code || error.name);
    end(500);
  }
});
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? 'Port in use. If Kraken is already open, use its existing window at ' + origin : e.message);
  process.exitCode = 1;
});
server.listen(port,'127.0.0.1', () => {
  console.log('Kraken is running at ' + origin + '\nKeep this window open. Press Ctrl+C to stop.');
  if (process.argv.includes('--open') && process.platform === 'win32') {
    spawn('explorer.exe', [origin + '/'], {windowsHide:true}).on('error', () => console.log('Open ' + origin + ' in your browser.'));
  }
});
