import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import sharp from 'sharp';
import {openBrowser,renderStill,selectComposition} from '@remotion/renderer';
import {prepareProject} from '../dist/renderer.js';
import {compile} from '../dist/compiler.js';
import {evaluateFrame} from '../dist/core.js';
import {point,matrix,multiply} from '../dist/math.js';
import {sha256} from '../dist/assets.js';
import type {DirectorDocument} from '../packages/schema.js';
const root='artifacts/p1';
const caseReports=[];
for(const name of ['a','b','landscape','illustrated']) {
 const directory=`${root}/${name}`;
 const media=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',`${directory}/video.mp4`],{encoding:'utf8'}));
 const stream=media.streams.find((stream:any)=>stream.codec_type==='video');
 const document:DirectorDocument=JSON.parse(await readFile(`artifacts/p1-input/${name}.json`,'utf8'));
 assert.equal(stream.width,document.composition.width);assert.equal(stream.height,document.composition.height);
 assert.equal(stream.r_frame_rate,'30/1');assert.equal(Number(stream.nb_read_frames),120);assert.equal(stream.codec_name,'h264');
 assert.ok(Math.abs(Number(media.format.duration)-4)<0.05);
 const provenance=JSON.parse(await readFile(`${directory}/provenance.json`,'utf8'));
 assert.equal(provenance.documentSha256,sha256(await readFile(`artifacts/p1-input/${name}.json`)));
 for(const [file,hash] of Object.entries(provenance.engineHashes)) assert.equal(sha256(await readFile('dist/'+file)),hash);
 execFileSync('ffmpeg',['-v','error','-y','-i',`${directory}/video.mp4`,'-vf','select=eq(n\\,90)','-frames:v','1',`${directory}/decoded-90.png`]);
 const raw=await sharp(`${directory}/frame-90.png`).removeAlpha().raw().toBuffer();
 const video=await sharp(`${directory}/decoded-90.png`).removeAlpha().raw().toBuffer();
 let totalError=0;for(let i=0;i<raw.length;i++) totalError+=Math.abs(raw[i]-video[i]);
 const meanError=totalError/raw.length;assert.ok(meanError<4,`${name} decoded video differs`);
 caseReports.push({name,width:stream.width,height:stream.height,fps:30,frames:120,durationSeconds:Number(media.format.duration),decodedMeanError:meanError,engineHashesMatch:true,videoSha256:provenance.videoSha256});
 await writeFile(`${directory}/ffprobe.json`,JSON.stringify(media,null,2)+'\n');
}
const config={packDirectories:['examples/asset-pack','.cache/mg-assets-pack'],lockPath:'artifacts/p1-input/assets.lock.json'};
const {plan:a}=await prepareProject('artifacts/p1-input/a.json',config.packDirectories,config.lockPath);
const {plan:b}=await prepareProject('artifacts/p1-input/b.json',config.packDirectories,config.lockPath);
const backgroundA=a.document.objects.find((object)=>object.id==='background');
const backgroundB=b.document.objects.find((object)=>object.id==='background');
assert.deepEqual(backgroundA,backgroundB);
// A matched camera isolates the effect of object data from the different camera in B.
const controlDocument=structuredClone(b.document);controlDocument.cameras=structuredClone(a.document.cameras);
const control=compile(controlDocument,b.assets);
const urls=Object.fromEntries(Object.entries(a.assets).map(([id,manifest])=>[id,Object.fromEntries(Object.entries(manifest.files).map(([fileId,file])=>[fileId,file.sha256+path.extname(file.path)]))]));
const browser=await openBrowser('chrome',{browserExecutable:process.env.P0_BROWSER??'/usr/bin/chromium'});
try {
 const serveUrl=path.resolve('artifacts/p1/b/bundle');
 const inputProps={plan:control,urls};const composition=await selectComposition({serveUrl,id:'Scene',inputProps,puppeteerInstance:browser});
 await renderStill({serveUrl,composition,inputProps,puppeteerInstance:browser,frame:90,imageFormat:'png',output:`${root}/matched-camera-b.png`});
 const repeatProps={plan:a,urls};
 const repeatComposition=await selectComposition({serveUrl,id:'Scene',inputProps:repeatProps,puppeteerInstance:browser});
 await Promise.all([0,1].map((worker)=>renderStill({serveUrl,composition:repeatComposition,inputProps:repeatProps,puppeteerInstance:browser,
  frame:60,imageFormat:'png',output:`${root}/parallel-60-${worker}.png`})));
} finally {await browser.close({silent:true});}
async function differences(a:string,b:string,region:{left:number;top:number;width:number;height:number}) {
 const first=await sharp(a).extract(region).removeAlpha().raw().toBuffer();
 const second=await sharp(b).extract(region).removeAlpha().raw().toBuffer();
 let changed=0;for(let i=0;i<first.length;i+=3) if(Math.abs(first[i]-second[i])+Math.abs(first[i+1]-second[i+1])+Math.abs(first[i+2]-second[i+2])>20) changed++;
 return changed;
}
const unchangedBackground=await differences(`${root}/a/frame-90.png`,`${root}/matched-camera-b.png`,{left:0,top:0,width:1080,height:500});
assert.equal(unchangedBackground,0);
const changedLayout=await differences(`${root}/a/frame-90.png`,`${root}/matched-camera-b.png`,{left:80,top:600,width:920,height:900});
assert.ok(changedLayout>30000);
const state=evaluateFrame(b,90);const actor=state.objects.actor;
const entry=b.assets['renderer-test-art'].entries.find((entry)=>entry.id==='person')!;
const head=entry.layers.find((layer)=>layer.id==='back')!;
const headMatrix=multiply(actor.screen,matrix(head.transform));
const corners=[point(headMatrix,{x:0,y:0}),point(headMatrix,{x:100,y:0}),point(headMatrix,{x:0,y:110}),point(headMatrix,{x:100,y:110})];
const headRegion={left:Math.floor(Math.min(...corners.map((p)=>p.x))),top:Math.floor(Math.min(...corners.map((p)=>p.y))),
 width:Math.ceil(Math.max(...corners.map((p)=>p.x)))-Math.floor(Math.min(...corners.map((p)=>p.x))),height:Math.ceil(Math.max(...corners.map((p)=>p.y)))-Math.floor(Math.min(...corners.map((p)=>p.y)))};
const changedView=await differences(`${root}/b/frame-60.png`,`${root}/b/frame-90.png`,headRegion);assert.ok(changedView>1000);
const repeat=await sharp(`${root}/a/frame-60.png`).raw().toBuffer();
for(const worker of [0,1]) assert.ok(repeat.equals(await sharp(`${root}/parallel-60-${worker}.png`).raw().toBuffer()));
const report={status:'passed',stage:'P1',core:JSON.parse(await readFile(`${root}/core-tests.json`,'utf8')),cases:caseReports,
 visualChecks:{sameBackgroundObject:true,matchedCameraUnchangedBackgroundPixels:unchangedBackground,matchedCameraChangedLayoutPixels:changedLayout,headViewChangedPixels:changedView,parallelRepeatPixelMatches:2,
  actualAssetSource:'ridtaikong-create/mg-assets@83d6e63fd5f96545370b49514e70a94ba85a0189'},
 formalArt:{status:'pending',observedGaps:['mg-assets illustrated shoulders, elbows and knees have visible assembly seams','Source grip is wrist-adjacent; natural grasp is pending calibration','Technical fixture front/left/back is for view execution tests only'],approved:false},
 limits:['P1 linear/step numeric tracks; exact fps/duration clips','Snap binding only; complete pickup/release and IK remain P3','No P2–P5 implementation claimed']};
await writeFile(`${root}/quality-report.json`,JSON.stringify(report,null,2)+'\n');
await mkdir('evidence/p1',{recursive:true});
for(const name of ['a','b','landscape','illustrated']) {
 await copyFile(`${root}/${name}/video.mp4`,`evidence/p1/${name}.mp4`);
 await copyFile(`${root}/${name}/provenance.json`,`evidence/p1/${name}-provenance.json`);
 const width=name==='landscape'?480:270;const height=name==='landscape'?270:480;
 const tiles=[];
 for(const [i,frame] of [0,60,90].entries()) tiles.push({input:await sharp(`${root}/${name}/frame-${frame}.png`).resize(width,height).png().toBuffer(),left:i*width,top:0});
 await sharp({create:{width:width*3,height,channels:3,background:'#f1e7d6'}}).composite(tiles).png().toFile(`evidence/p1/${name}-frames.png`);
}
await copyFile(`${root}/quality-report.json`,'evidence/p1/quality-report.json');
await copyFile('.cache/mg-assets-pack/conversion-report.json','evidence/p1/asset-conversion.json');
console.log(JSON.stringify(report,null,2));
