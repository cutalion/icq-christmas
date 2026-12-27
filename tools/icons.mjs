// Rasterize the original vector flower for phone home screen icons.
// Re-run only if the artwork changes.
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const assets = new URL('../assets/',import.meta.url);
const flower = readFileSync(new URL('art.svg',assets),'utf8').match(/<g id="s48">(.+?)<\/g>/)[1];
const browser = await chromium.launch();
try {
  for (const size of [180,192,512]) {
    const page = await browser.newPage({viewport:{width:size,height:size}});
    const html = '<!doctype html><style>*{margin:0}svg{display:block;width:100%;height:100%;background:linear-gradient(145deg,#365daf,#142960)}</style>'+
      '<svg viewBox="-28 -29 58 58" xmlns="http://www.w3.org/2000/svg" fill-rule="evenodd">'+flower+'</svg>';
    await page.setContent(html);
    await page.screenshot({path:fileURLToPath(new URL('icon-'+size+'.png',assets))});
    await page.close();
  }
} finally { await browser.close(); }
