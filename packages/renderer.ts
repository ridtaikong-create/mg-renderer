import {bundle} from '@remotion/bundler';
import {openBrowser,renderMedia,renderStill,selectComposition} from '@remotion/renderer';
import {mkdir,copyFile,writeFile,readFile,readdir,rm,rename} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {compile} from './compiler.js';
import {loadAssetPack,sha256,type LoadedPack} from './assets.js';
import type {AssetLock} from './schema.js';
import {requireCondition as check} from './errors.js';
export async function prepareProject(documentPath:string,packDirectories:string[],lockPath?:string) {
  check(packDirectories.length===0||lockPath,'ASSET_LOCK_MISSING','/lock','Asset packages require a resource lock');
  const lock=lockPath?JSON.parse(await readFile(lockPath,'utf8')) as AssetLock:undefined;
  const packs:LoadedPack[]=[];
  for(const directory of packDirectories) packs.push(await loadAssetPack(directory,lock!));
  check(new Set(packs.map((pack)=>pack.manifest.packageId)).size===packs.length,'DUPLICATE_ID','/packages','Duplicate package ID');
  const input=JSON.parse(await readFile(documentPath,'utf8'));
  const plan=compile(input,Object.fromEntries(packs.map((pack)=>[pack.manifest.packageId,pack.manifest])));
  return {plan,packs};
}
export async function renderProject(options:{documentPath:string;packDirectories:string[];lockPath?:string;outputDirectory:string;frames?:number[]}) {
  const {plan,packs}=await prepareProject(options.documentPath,options.packDirectories,options.lockPath);
  const duration=plan.document.composition.durationFrames;
  const frames=[...new Set(options.frames??[0,Math.floor(duration/2),duration-1])];
  check(frames.every((frame)=>Number.isInteger(frame)&&frame>=0&&frame<duration),'FRAME_INVALID','/frames','Requested frames must be within project duration');
  const output=path.resolve(options.outputDirectory);
  await mkdir(output,{recursive:true});
  await rm(path.join(output,'provenance.json'),{force:true});
  const publicDir=path.join(output,'public');
  await mkdir(publicDir,{recursive:true});
  const urls:Record<string,Record<string,string>>={};
  for(const pack of packs) {
    urls[pack.manifest.packageId]={};
    for(const [id,file] of Object.entries(pack.manifest.files)) {
      const extension=path.extname(file.path);const name=file.sha256+extension;
      await copyFile(path.join(pack.root,file.path),path.join(publicDir,name));
      check(sha256(await readFile(path.join(publicDir,name)))===file.sha256,'ASSET_INTEGRITY_FAILED','/staged-assets','Asset changed during staging');
      urls[pack.manifest.packageId][id]=name;
    }
  }
  const serveUrl=await bundle({entryPoint:fileURLToPath(new URL('./Composition.js',import.meta.url)),publicDir,outDir:path.join(output,'bundle'),enableCaching:false});
  const browser=await openBrowser('chrome',{browserExecutable:process.env.P0_BROWSER??'/usr/bin/chromium'});
  const inputProps={plan,urls};
  try {
    const composition=await selectComposition({serveUrl,id:'Scene',inputProps,puppeteerInstance:browser});
    await renderMedia({serveUrl,composition,inputProps,puppeteerInstance:browser,codec:'h264',concurrency:2,
      crf:18,pixelFormat:'yuv420p',outputLocation:path.join(output,'video.rendering.mp4')});
    for(const frame of frames) {
      check(frame<plan.document.composition.durationFrames,'FRAME_INVALID','/frames','Requested frame exceeds duration');
      await renderStill({serveUrl,composition,inputProps,puppeteerInstance:browser,frame,imageFormat:'png',output:path.join(output,`frame-${frame}.png`)});
    }
  } finally {await browser.close({silent:true});}
  await rename(path.join(output,'video.rendering.mp4'),path.join(output,'video.mp4'));
  const engineDirectory=fileURLToPath(new URL('./',import.meta.url));
  const engineFiles=(await readdir(engineDirectory)).filter((name)=>name.endsWith('.js'));
  const engineHashes=Object.fromEntries(await Promise.all(engineFiles.map(async(name)=>[name,sha256(await readFile(path.join(engineDirectory,name)))])));
  const provenance={engineVersion:'0.1.0',engineHashes,node:process.version,protocolVersion:plan.document.protocolVersion,documentSha256:sha256(await readFile(options.documentPath)),
    assetLockSha256:options.lockPath?sha256(await readFile(options.lockPath)):null,packages:packs.map((pack)=>({packageId:pack.manifest.packageId,version:pack.manifest.version,manifestSha256:pack.manifestHash})),
    composition:plan.document.composition,videoSha256:sha256(await readFile(path.join(output,'video.mp4')))};
  await writeFile(path.join(output,'provenance.json'),JSON.stringify(provenance,null,2)+'\n');
  return provenance;
}
