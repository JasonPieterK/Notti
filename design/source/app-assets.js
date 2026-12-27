// Makes the pictures, icons and font files that the app uses. Run: npm run assets
const fs=require('fs'),{chromium}=require('playwright');
const src=fs.readFileSync('build.js','utf8').split('\n(async')[0]; // the same drawings as the mockups
const {A,wob}=new Function('require',src+`;return{A:{trip:fuji(),recipe:nasi,cat,rain,plant,shopping:bag,study:books,idea:sketch},
wob:'<svg width="0" height="0" style="position:absolute"><filter id="wob"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="3.5"/></filter></svg>',S:{egg,star,heart,leaf}}`)(require);
const O='../../app/web/';
const icons=`arrow-u-up-left arrow-u-up-right calendar-blank camera caret-left caret-right check check-square copy dots-three-vertical download-simple eraser file-plus file-text folder folder-plus funnel-simple gear-six highlighter-circle image keyboard link list-bullets list-numbers magnifying-glass microphone minus note-pencil pencil-simple-line pen-nib play pause plus push-pin quotes ruler share-network smiley-sticker squares-four stop table tag text-aa text-b text-h text-italic text-strikethrough text-t text-underline trash upload-simple x arrow-counter-clockwise info`.split(' ');
(async()=>{
 fs.writeFileSync(O+'icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+icons.map(n=>fs.readFileSync(`node_modules/@phosphor-icons/core/assets/bold/${n}-bold.svg`,'utf8').replace(/<svg[^>]*>/,`<symbol id="${n}" viewBox="0 0 256 256" fill="currentColor">`).replace('</svg>','</symbol>')).join('\n')+'</svg>\n');
 for(const s of ['latin','latin-ext'])fs.copyFileSync(`node_modules/@fontsource-variable/rubik/files/rubik-${s}-wght-normal.woff2`,O+`fonts/rubik-${s}.woff2`);
 fs.copyFileSync('node_modules/@fontsource-variable/rubik/LICENSE',O+'fonts/LICENSE-Rubik.txt');fs.copyFileSync('node_modules/@phosphor-icons/core/LICENSE',O+'LICENSE-Phosphor.txt');
 const b=await chromium.launch(),g=await b.newPage({viewport:{width:900,height:900}});
 for(const [n,svg] of Object.entries(A)){const h=n=='rain'?1000:620;
  await g.setContent(`<style>body{margin:0}#x{width:720px;height:${h}px}.art{width:100%;height:100%;display:block}</style>${wob}<div id="x">${svg}</div>`);await g.setViewportSize({width:900,height:1010});
  const png=await g.locator('#x').screenshot();
  const webp=await g.evaluate(async d=>{const i=new Image;i.src='data:image/png;base64,'+d;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;c.getContext('2d').drawImage(i,0,0);return c.toDataURL('image/webp',.86).split(',')[1]},png.toString('base64'));
  fs.writeFileSync(O+`art/${n}.webp`,Buffer.from(webp,'base64'));}
 await b.close()})()
