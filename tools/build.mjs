import {COPY} from '../src/locale.js';
// Build a portable file. Neither file:// nor an offline phone needs a server,
// JavaScript module loading, external fonts, or an internet connection.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)),'..');
const read = file => readFileSync(join(root,file),'utf8').trim();
const parts = ['locale','score','art','audio','camera','platform','main'].map(part => {
  const content = read('src/'+part+'.js').replace(/^import .*;\n?/gm,'').replace(/^export /gm,'');
  return '\n// '+part+'.js\n'+content;
});
const logic = '\n(() => {\n"use strict";\n'+parts.join('\n')+'\n})();\n';
new Function(logic);
const art = read('assets/art.svg');
const flower = art.match(/<g id="s48">(.+?)<\/g>/)[1];
const favicon = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-21 -22 44 44" fill-rule="evenodd">'+flower+'</svg>');
const output = read('src/page.html')
  .replace('/* STYLE */',() => read('src/style.css'))
  .replace('<!-- ART -->',() => art)
  .replace('<!-- LETTERING -->',() => read('assets/lettering.svg'))
  .replace('<!-- SCENERY -->',() => read('src/winter.svg'))
  .replace('__FAVICON__',() => favicon)
  .replace('__APPLE__',() => readFileSync(join(root,'assets/icon-180.png')).toString('base64'))
  .replace('__PCM__',() => readFileSync(join(root,'assets/audio.pcm')).toString('base64'))
  .replace('__SCENE__',() => read('assets/scene.json'))
  .replace('/* SCRIPT */',() => logic);
writeFileSync(join(root,'index.html'), output+'\n');
console.log('index.html  '+(Buffer.byteLength(output)/1024/1024).toFixed(2)+' MB');

// An explicit publish list keeps the SWF, local tools and test fixtures private.
const publish = (...path) => join(root,'dist',...path);
mkdirSync(publish('tg'),{recursive:true});
const site = process.env.CARD_ORIGIN || 'https://xmas.ctln.pw';
const origin = new URL(site).origin;
const social = `<meta property="og:type" content="website">
<meta property="og:title" content="ICQ · Merry Christmas!">
<meta property="og:description" content="${COPY.en.description}">
<meta property="og:image" content="${origin}/share.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="720">
<meta property="og:image:alt" content="Santa and the eight singing reindeer on the roof in the ICQ holiday card from 2002">
<meta name="twitter:card" content="summary_large_image">`;
const web = output.replace(/href="data:image\/png;base64,[^"]+"/, 'href="/icon-180.png"');
for (const telegram of [false,true]) {
  const extra = telegram
    ? '<script src="https://telegram.org/js/telegram-web-app.js?65"></script>'
    : '<link id="local-manifest" rel="manifest" href="/manifest.webmanifest">';
  writeFileSync(publish(telegram?'tg':'','index.html'),web.replace('<!-- HOSTED -->',social+'\n'+extra)+'\n');
}
const manifest = JSON.parse(read('assets/manifest.webmanifest'));
for (const [lang,strings] of Object.entries(COPY)) {
  const name = 'manifest'+(lang==='en'?'':'-'+lang)+'.webmanifest';
  const localized = {...manifest, lang, name:'ICQ · '+strings.greeting,description:strings.description};
  writeFileSync(publish(name),JSON.stringify(localized,null,2)+'\n');
}
for (const file of ['share.jpg','icon-180.png','icon-192.png','icon-512.png','lettering-license.txt']) {
  copyFileSync(join(root,'assets',file),publish(file));
}
for (const file of ['cover.gif','cover.jpg']) {
  copyFileSync(join(root,'telegram',file),publish('tg',file));
}
console.log('dist/       web + Telegram Mini App');
