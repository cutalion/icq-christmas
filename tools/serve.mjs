// Tiny optional static server. No directory listing and no access to the SWF
// or sources. Phone mode listens on just one private IPv4 interface and uses
// a fresh capability URL for this process.
import {createServer} from 'node:http';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {networkInterfaces} from 'node:os';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';

const root = new URL('../',import.meta.url);
const read = file => readFileSync(new URL(file,root));
const phone = process.argv.includes('--phone');
const option = name => process.argv.slice(2).find(s=>s.startsWith('--'+name+'='))?.split('=')[1];
const minutes = Number(option('minutes') || 0);
const port = Number(option('port') ?? (phone ? 0 : 8080));
const isPrivate = ip => /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip);
const address = () => {
  const names = Object.entries(networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|tun|tap|utun|wg|tailscale|virbr|vmnet)/i.test(name))
    .sort(([a],[b])=> Number(/^wl|wi-fi/i.test(b))-Number(/^wl|wi-fi/i.test(a)));
  for (const [,addresses] of names) {
    const found = addresses.find(a=>a.family==='IPv4' && !a.internal && isPrivate(a.address));
    if (found) return found.address;
  }
};
const host = phone ? address() : '127.0.0.1';
if (!host) {
  console.error('Подключите компьютер и телефон к одной сети Wi-Fi и повторите запуск.');
  process.exit(1);
}
const route = phone ? '/'+randomBytes(15).toString('base64url')+'/' : '/';
const page = read('index.html').toString()
  .replace('<!-- HOSTED -->', '<link rel="manifest" href="manifest.webmanifest">')
  .replace(/href="data:image\/png;base64,[^"]+"/, 'href="icon-180.png"');
const resources = new Map([
  [route,['text/html; charset=utf-8',Buffer.from(page)]],
  [route+'manifest.webmanifest',['application/manifest+json',read('assets/manifest.webmanifest')]],
  ...[180,192,512].map(n=>[route+'icon-'+n+'.png',['image/png',read('assets/icon-'+n+'.png')]])
]);
const compressed = gzipSync(page);
const server = createServer((req,res)=>{
  const resource = resources.get(req.url.split('?')[0]);
  if (!resource || (req.method!=='GET' && req.method!=='HEAD') ||
      (phone && !isPrivate(req.socket.remoteAddress))) {
    res.writeHead(404,{'Content-Type':'text/plain','Cache-Control':'no-store'});
    return res.end();
  }
  const [type,data] = resource;
  const zip = data.length > compressed.length && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const payload = zip ? compressed : data;
  res.writeHead(200, {
    'Content-Type':type, 'Content-Length':payload.length,
    'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
    'Cache-Control':'private, max-age=0, must-revalidate',
    'Vary':'Accept-Encoding', ...(zip && {'Content-Encoding':'gzip'})
  });
  res.end(req.method==='GET' ? payload : undefined);
});
server.on('error', err=>{
  console.error('Не удалось запустить игру.',err.message);
  process.exitCode = 1;
});
server.listen(port,host,()=>{
  const url='http://'+host+':'+server.address().port+route;
  console.log(url);
  if (phone) {
    console.log('Откройте ссылку или снимите QR-код камерой телефона в той же сети Wi-Fi.');
    try {
      const png = execFileSync('qrencode',['-t','PNG','-l','M','-s','10','-m','4','-o','-',url]);
      const path = new URL('phone-qr.png',root);
      writeFileSync(path,png,{mode:0o600});
      console.log('QR-код сохранён в '+fileURLToPath(path));
      if (process.stdout.isTTY) execFileSync('qrencode',['-t','UTF8','-m','2',url],{stdio:'inherit'});
    } catch { console.log('Для QR-кода нужна утилита qrencode. Ссылка работает и без неё.'); }
  }
  console.log('Для остановки нажмите Ctrl+C.');
  if (minutes > 0) {
    console.log('Сервер отключится через '+minutes+' мин.');
    setTimeout(()=>server.close(),minutes*60000).unref();
  }
});
