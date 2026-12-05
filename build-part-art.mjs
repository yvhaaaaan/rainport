import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {build} from 'esbuild';

const root=path.dirname(fileURLToPath(import.meta.url));
const output=process.argv[2]?path.resolve(process.argv[2]):root;
const run=promisify(execFile);
async function browserPath(){
  if(process.env.CHROME_PATH)return process.env.CHROME_PATH;
  const paths=process.platform==='win32'?
    [process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA]
      .filter(Boolean).map(dir=>path.join(dir,'Google','Chrome','Application','chrome.exe')):
    ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
  for(const file of paths){try{await fs.access(file);return file;}catch{}}
  throw Error('Set CHROME_PATH to a Chromium browser with WebGL2 support.');
}

// The offline catalogue and the interactive parts viewer both use the studio's camera
// and the car's actual geometry. Browser WebP encoding preserves a transparent backdrop.
const entry=`
import {renderPartView} from './part-studio.mjs';
import {partStyles,partCondition} from './part-styles.mjs';
import {models} from './physics.mjs';
import {CAR_TYPES} from './car-types.mjs';
import {carTypeName} from './car-selection.mjs';
import {frameName} from './frame-designs.mjs';
const target=document.querySelector('#capture');
try{
  const width=450,height=270,label=42,margin=12,gap=6;
  const thumb=document.createElement('canvas');thumb.width=width*2;thumb.height=height*2;
  const check=document.createElement('canvas');
  check.width=width;check.height=height;const read=check.getContext('2d',{willReadFrequently:true});
  read.imageSmoothingEnabled=true;read.imageSmoothingQuality='high';
  function gallery(columns,rows){
    const sheet=document.createElement('canvas');
    sheet.width=width*columns+margin*2+gap*(columns-1);
    sheet.height=(height+label)*rows+margin*2+gap*(rows-1);
    const c=sheet.getContext('2d');
    c.fillStyle='#161d20';c.fillRect(0,0,sheet.width,sheet.height);
    return {sheet,c};
  }
  function tile(c,column,row,title,detail){
    const x=margin+column*(width+gap),y=margin+row*(height+label+gap);
    const surface=c.createLinearGradient(x,y,x+width*.2,y+height+label);
    surface.addColorStop(0,'#414b4d');surface.addColorStop(.65,'#323a3c');surface.addColorStop(1,'#242d30');
    c.fillStyle=surface;c.fillRect(x,y,width,height+label);
    c.drawImage(check,x,y);
    c.textBaseline='middle';c.fillStyle='#f2ede1';c.textAlign='left';
    c.font='600 18px "Microsoft YaHei","Noto Sans CJK SC",sans-serif';c.fillText(title,x+17,y+height+label*.44);
    c.textAlign='right';c.fillStyle='#c4ceca';c.font='15px "Microsoft YaHei","Noto Sans CJK SC",sans-serif';
    c.fillText(detail,x+width-17,y+height+label*.44);
  }
  const frames=gallery(2,2),hardware=gallery(3,models.length-1);
  const parts=[],unique=new Set();
  for(let model=0;model<models.length;model++){
    const row=[];parts.push(row);
    for(let variant=0;variant<(model===0?CAR_TYPES.length:3);variant++){
      const type=model===0?CAR_TYPES[variant]:'gt';
      if(!renderPartView(thumb,model,model?variant:0,0,false,type,model>=3))throw Error('Failed to render '+model+'/'+variant);
      read.clearRect(0,0,width,height);read.drawImage(thumb,0,0,width,height);const rgba=read.getImageData(0,0,width,height).data;
      let ink=0,clear=0;
      for(let i=3;i<rgba.length;i+=4){if(rgba[i]>80)ink++;if(rgba[i]===0)clear++;}
      if(ink<width*height*.015||clear<width*height*.08)throw Error('Missing geometry or transparency for '+model+'/'+variant);
      const uri=check.toDataURL('image/webp',.93);
      if(!uri.startsWith('data:image/webp;base64,')||unique.has(uri))throw Error('Invalid or duplicate thumbnail for '+model+'/'+variant);
      row.push(uri);unique.add(uri);
      if(model===0)tile(frames.c,variant%2,Math.floor(variant/2),carTypeName(type),frameName(type));
      else{
        const condition=partCondition(model,variant);
        tile(hardware.c,variant,model-1,partStyles[model][variant]+(condition?' · '+condition:''),models[model]);
      }
    }
  }
  target.textContent=JSON.stringify({parts,frames:frames.sheet.toDataURL('image/jpeg',.92),sheet:hardware.sheet.toDataURL('image/jpeg',.92)});
}catch(error){target.textContent=JSON.stringify({error:String(error.stack||error)});}
`;
const browser=await browserPath(),scratch=await fs.mkdtemp(path.join(os.tmpdir(),'rainport-bake-parts-'));
try{
  await build({stdin:{contents:entry,resolveDir:root,sourcefile:'bake-parts.mjs'},
    bundle:true,format:'iife',target:'es2020',charset:'utf8',outfile:path.join(scratch,'bake.js')});
  const page=path.join(scratch,'bake.html');
  await fs.writeFile(page,'<!doctype html><meta charset="utf-8"><pre id="capture"></pre><script src="bake.js"></script>');
  const args=['--headless=new','--no-first-run','--disable-extensions','--use-angle=swiftshader',
    '--enable-unsafe-swiftshader','--disable-gpu-watchdog','--force-device-scale-factor=1',
    '--user-data-dir='+path.join(scratch,'profile'),'--dump-dom',pathToFileURL(page).href];
  const {stdout}=await run(browser,args,{windowsHide:true,timeout:120000,maxBuffer:12*1024*1024});
  const capture=stdout.match(/<pre id="capture">([^<]+)<\/pre>/)?.[1];
  if(!capture)throw Error('Chromium exited without baking the catalogue.');
  const result=JSON.parse(capture);
  if(result.error)throw Error(result.error);
  const {parts,sheet,frames}=result;
  const jpeg=uri=>Buffer.from(uri.slice('data:image/jpeg;base64,'.length),'base64');
  const evidence=path.join(output,'evidence','part-models');await fs.mkdir(evidence,{recursive:true});
  const source='// Generated from the installed part geometry by build-part-art.mjs.\n'+
    'export const partRenders=[\n'+parts.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n];\n';
  await fs.writeFile(path.join(output,'part-renders.mjs'),source);
  await fs.writeFile(path.join(evidence,'preview.jpg'),jpeg(sheet));
  await fs.writeFile(path.join(evidence,'frames.jpg'),jpeg(frames));
  console.log('Baked '+parts.flat().length+' transparent part views and two catalogue sheets.');
}finally{
  await fs.rm(scratch,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
