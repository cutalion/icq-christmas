// Render a silent, looping Telegram card from the SWF poses. No capture of
// live playback, network services or GUI controls is involved.
import {chromium} from 'playwright';
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>readFileSync(join(root,file),'utf8');
const js=name=>read('src/'+name+'.js').replace(/^import .*;\n?/gm,'').replace(/^export /gm,'');
const destination=join(root,'telegram');
mkdirSync(destination,{recursive:true});
const scratch=mkdtempSync(join(tmpdir(),'icq-postcard-'));
const accents=[
  [-45,-13,.63],[-12,25,.91],[-30,89,1.08],[17,93,.51],[-8,146,.68],[-46,178,.48],
  [536,-18,.65],[517,27,.84],[544,60,.67],[518,110,1.10],[487,84,.55],[548,153,.54],
  [-27,242,.67],[533,221,.75]
].map(([x,y,k],i)=>'<use href="#s67" transform="translate('+x+' '+y+') scale('+k+') rotate('+(i*41%72)+')"/>').join('');
const source=`<!DOCTYPE html><html lang="en"><meta charset="utf-8">
<style>body{margin:0;background:#233d87}svg{display:block;width:100%}
small{position:absolute;bottom:3px;right:7px;color:white;text-shadow:0 1px 2px #09152c;
font:9px Tahoma,Arial,sans-serif}</style>
<svg viewBox="-62 -44 624 351" xmlns="http://www.w3.org/2000/svg" fill-rule="evenodd" stroke-linecap="round" stroke-linejoin="round">
${read('assets/art.svg')}${read('src/winter.svg')}${accents}
<g id="stage"></g></svg><small>Copyright © 2002 ICQ Inc. All Rights Reserved</small>
<script>${js('score')}\n${js('art')}
let seed=49;
const random=()=>(seed=seed*16807%2147483647)/2147483647;
const data=${read('assets/scene.json')};
const art=new Artwork(document.getElementById('stage'),data);
const score=new Score(data,random);
score.ensemble();
const stars=[[3,22],[130,-105],[-105,-91],[-181,-44],[164,-75],[191,-24],[-218,-112],[-80,-120],[28,-107],[-175,20]];
// Fit each performer's flourish and a whole number of steps into 108 ticks.
// The opening frame catches the tip of the moon at the top of Santa's jump.
function poster(n) {
  score.advance((192+n)/FPS);
  const a=score.actors;
  const cycle=k=>(n+k+108)%108;
  const span=(at,len,first,count,times=1)=>first+Math.floor(at*count*times/len)%count;
  const moon=cycle(25), santa=cycle(24), bells=cycle(3), singer=cycle(39);
  a.deer2.frame=a.deer3.frame=tapFrame(108+cycle(84));
  a.santa.frame=santa<45 ? 77+santa : span(santa-45,63,5,62);
  a.deer6.frame=moon<20 ? Math.min(61,51+moon) : moon<50 ? 62+moon-20 : span(moon-50,58,4,46);
  a.deer1.frame=singer<32 ? 55+singer : span(singer-32,76,6,47,2);
  a.deer4.frame=bells<35 ? 62+bells : span(bells-35,73,11,47,2);
  a.deer7.frame=span(cycle(33),108,13,51,2);
  a.deer7.hand=span(cycle(4),108,1,15,7);
  score.stars=stars.map(([x,y],i)=>({x,y,frame:span(cycle(13*i),108,1,113)}));
  art.paint(score);
}
window.poster=poster;
poster(0);
</script></html>`;
const browser=await chromium.launch();
try{
  const large=await browser.newPage({viewport:{width:640,height:360},deviceScaleFactor:2,offline:true});
  await large.setContent(source);
  await large.locator('g[data-actor="deer6"] use[href="#s106"]').waitFor();
  await large.screenshot({path:join(root,'assets/share.jpg'),type:'jpeg',quality:94});
  await large.close();
  const page=await browser.newPage({viewport:{width:640,height:360},offline:true});
  page.on('pageerror',e=>{throw e});
  await page.setContent(source);
  await page.locator('g[data-actor="deer6"] use[href="#s106"]').waitFor();
  await page.screenshot({path:join(destination,'cover.jpg'),type:'jpeg',quality:97});
  for (let i=0;i<108;i++) {
    await page.evaluate(n=>window.poster(n),i);
    await page.screenshot({path:join(scratch,String(i).padStart(3,'0')+'.png')});
  }
  execFileSync('ffmpeg',['-y','-v','error','-framerate','24','-i',join(scratch,'%03d.png'),
    '-filter_complex','split[all][anim];[all]palettegen=reserve_transparent=1[palette];[anim][palette]paletteuse=dither=none:diff_mode=rectangle',
    '-gifflags','+transdiff','-loop','0',join(destination,'cover.gif')]);
  console.log('Rendered cover.jpg and cover.gif in telegram/');
}finally{
  await browser.close();
  rmSync(scratch,{recursive:true,force:true});
}
