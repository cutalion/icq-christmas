// Use the official SDK on the published /tg/ page. Only the native client is
// emulated. Collect bridge calls locally, never open a bot or send a message.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const origin = new URL(process.argv[2] || 'https://xmas.ctln.pw/').origin;
const browser=await chromium.launch();
try {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'es-MX'});
  const page=await context.newPage();
  page.setDefaultTimeout(11000);
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('requestfailed',req=>errors.push(req.url()+' '+req.failure().errorText));
  await page.addInitScript(()=>{
    // No init data or account information enters this test.
    window.requests=[];
    window.TelegramWebviewProxy={postEvent(kind,raw){
      window.requests.push({kind,...JSON.parse(raw||'{}')});
    }};
  });
  const event=(name,data={})=>page.evaluate(([name,data])=>Telegram.WebView.receiveEvent(name,data),[name,data]);
  const request=kind=>page.evaluate(kind=>window.requests.findLast(r=>r.kind===kind),kind);
  const response=await page.goto(origin+'/tg/#tgWebAppVersion=8.0&tgWebAppPlatform=android');
  assert.equal(response.status(),200);
  await page.locator('body.mini-app.ready').waitFor();
  assert.ok(await request('web_app_ready'));
  assert.ok(await request('web_app_expand'));
  assert.equal((await request('web_app_setup_swipe_behavior')).allow_vertical_swipe,false);
  assert.equal(await page.locator('html').getAttribute('lang'),'es');
  await event('viewport_changed',{width:390,height:844,is_state_stable:true,is_expanded:true});
  await event('safe_area_changed',{left:0,right:0,top:38,bottom:34});
  await event('content_safe_area_changed',{left:0,right:0,top:44,bottom:0});
  const bottom=await page.locator('#mobile-all').boundingBox();
  assert.ok(bottom.y+bottom.height<=811,'bottom home indicator clearance');
  await page.locator('#mobile-all').tap();
  assert.equal(await page.locator('.actor[aria-pressed="true"]').count(),9);
  assert.equal((await request('web_app_trigger_haptic_feedback')).type,'selection_change');
  await page.locator('#more').tap();
  await page.locator('#menu[open]').waitFor();
  assert.ok((await request('web_app_setup_back_button')).is_visible);
  await page.locator('#mobile-share').tap();
  const share=await request('web_app_open_tg_link');
  assert.ok(share);
  const path=new URL(share.path_full,'https://t.me');
  assert.equal(path.pathname,'/share/url');
  assert.equal(path.searchParams.get('url'),'https://t.me/icq_xmas_postcard_bot?startapp');
  assert.match(path.searchParams.get('text'),/renos/);
  assert.doesNotMatch(share.path_full,/tgWebApp/);
  await event('back_button_pressed');
  await page.locator('#menu').waitFor({state:'hidden'});
  assert.equal((await request('web_app_setup_back_button')).is_visible,false);
  await page.locator('#more').tap();
  await page.locator('#mobile-full').tap();
  assert.ok(await request('web_app_request_fullscreen'));
  await event('fullscreen_changed',{is_fullscreen:true});
  await page.locator('#restore').waitFor();
  assert.ok((await page.locator('#restore').boundingBox()).y>=82);
  await event('back_button_pressed');
  assert.ok(await request('web_app_exit_fullscreen'));
  await event('fullscreen_changed',{is_fullscreen:false});
  await page.locator('#mobile-ui').waitFor();
  await event('visibility_changed',{is_visible:false});
  await page.waitForTimeout(450);
  await event('visibility_changed',{is_visible:true});
  assert.equal(await page.locator('.actor[aria-pressed="true"]').count(),9);
  assert.deepEqual(errors,[]);
  console.log('PASS Telegram SDK, ready, expand, insets, haptics, back, fullscreen, share, minimize');
  await context.close();
  const fallback=await browser.newPage({locale:'fr-FR'});
  await fallback.route('https://telegram.org/**',route=>route.abort());
  await fallback.goto(origin+'/tg/');
  await fallback.locator('rect.actor').first().waitFor();
  assert.equal(await fallback.locator('html').getAttribute('lang'),'en');
  assert.equal(await fallback.locator('body.mini-app').count(),0);
  await fallback.locator('#ensemble').click();
  assert.equal(await fallback.locator('.actor[aria-pressed="true"]').count(),9);
  console.log('PASS Telegram unavailable, standalone fallback');
} finally { await browser.close(); }
