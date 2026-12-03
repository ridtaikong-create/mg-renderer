import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {execFileSync} from 'node:child_process';
import {assertManifest,sha256} from './assets.js';
import {transformIdentity} from './math.js';
import type {Manifest} from './schema.js';

export async function importLegacyAssets(source:string,destination:string,expectedCommit:string,manifestPaths:string[]) {
const commit=execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(commit!==expectedCommit) throw new Error('Unexpected source commit');
await mkdir(destination,{recursive:true});
const files:Manifest['files']={};
const entries:Manifest['entries']=[];
for(const manifestPath of manifestPaths) {
  if(path.isAbsolute(manifestPath)||manifestPath.split(/[\\/]/).includes('..')) throw new Error('Invalid manifest path');
  const original=JSON.parse(await readFile(path.join(source,manifestPath),'utf8'));
  const allowedLayerFields=new Set(['id','path','sourceRect','pivot','z','position','scale','parent','mirrored','rotation']);
  for(const layer of original.layers) {
    if(Object.keys(layer).some((key)=>!allowedLayerFields.has(key))) throw new Error('LEGACY_LAYER_UNSUPPORTED: unrecognized rendering field');
  }
  const fileIds:Record<string,string>={};
  for(const reference of original.files) {
    if(path.isAbsolute(reference.path)||reference.path.split(/[\\/]/).includes('..')) throw new Error('Invalid asset path');
    const bytes=await readFile(path.join(source,reference.path));
    if(sha256(bytes)!==reference.sha256) throw new Error('Upstream asset hash mismatch '+reference.path);
    const id=sha256(bytes);const filename=id+path.extname(reference.path);
    const metadata=await sharp(bytes).metadata();
    files[id]={path:filename,mime:reference.path.endsWith('.svg')?'image/svg+xml':'image/png',bytes:bytes.length,
      sha256:id,width:metadata.width!,height:metadata.height!};
    await writeFile(path.join(destination,filename),bytes);fileIds[reference.path]=id;
  }
  const t=(x=0,y=0)=>({...transformIdentity(),position:{x,y}});
  const hasRig=original.layers.every((layer:any)=>Array.isArray(layer.position));
  const layers=original.layers.map((layer:any)=>{
    const fileId=fileIds[layer.path];const file=files[fileId];
    const rectangle=layer.sourceRect??[0,0,file.width,file.height];
    const transform=t();
    if(hasRig) {
      const scale=layer.scale??1;
      transform.scale={x:layer.mirrored?-scale:scale,y:scale};
      transform.pivot={x:layer.pivot[0],y:layer.pivot[1]};
    }
    return {id:layer.id,fileId,boneId:hasRig?layer.id:null,transform,zIndex:layer.z,
      width:rectangle[2],height:rectangle[3],sourceRect:{x:rectangle[0],y:rectangle[1],width:rectangle[2],height:rectangle[3]}};
  });
  if(!hasRig&&original.layers.length>1) throw new Error('LEGACY_ASSEMBLY_UNSUPPORTED: layered parts require explicit positions');
  const bones=hasRig?original.layers.map((layer:any)=>({id:layer.id,parentId:layer.parent??null,length:null,
    transform:{...t(layer.position[0],layer.position[1]),rotation:layer.rotation??0}})):[];
  const anchors=original.anchors.map((anchor:any)=>{
    const layer=original.layers.find((layer:any)=>layer.id===anchor.layer);
    let [x,y]=anchor.position;
    if(layer&&hasRig) {x=(x-layer.pivot[0])*(layer.mirrored?-layer.scale:layer.scale);y=(y-layer.pivot[1])*layer.scale;}
    return {id:anchor.id,boneId:layer&&hasRig?layer.id:null,position:{x,y},rotation:0};
  });
  const entry:Manifest['entries'][number]={id:original.id,type:hasRig?'character':original.category==='scenes'?'image':'prop',
    width:original.dimensions[0],height:original.dimensions[1],rig:{id:original.id,version:original.version},bones,layers,anchors,
    views:[{id:original.view,layerIds:layers.map((layer:any)=>layer.id),mirrorAllowed:false}],actions:[],
    artwork:{status:'unreviewed',evidence:[]}};
  if(original.animation) {
    entry.actions=[{id:'source-arm-study',rigId:entry.rig.id,rigVersion:entry.rig.version,fps:30,
      durationFrames:Math.round(original.animation.duration*30),
      tracks:original.animation.tracks.map((track:any)=>{
        if(track.property!=='rotation') throw new Error('Unsupported legacy action property');
        return {boneId:track.layer,keyframes:track.keyframes.map(([seconds,value]:number[])=>({frame:Math.round(seconds*30),value,easing:'linear'}))};
      })}];
  }
  entries.push(entry);
}
const manifest:Manifest={formatVersion:'1.0.0',packageId:'mg-assets-exchange',version:'0.1.0',
  coordinates:{unit:'design-pixel',xDirection:'right',yDirection:'down',positiveRotation:'clockwise'},files,entries,
  license:'Source mg-assets licenses and publicDistribution pending; internal integration test',
  attribution:'ridtaikong-create/mg-assets @ '+commit};
assertManifest(manifest);
await writeFile(path.join(destination,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
await copyFile(path.join(source,'docs/licenses.md'),path.join(destination,'SOURCE-LICENSES.md'));
const lock={formatVersion:'1.0.0',packages:[{packageId:manifest.packageId,version:manifest.version,manifestSha256:sha256(await readFile(path.join(destination,'manifest.json'))),files:Object.fromEntries(Object.entries(files).map(([id,file])=>[id,file.sha256]))}]};
await writeFile(path.join(destination,'assets.lock.json'),JSON.stringify(lock,null,2)+'\n');
await writeFile(path.join(destination,'conversion-report.json'),JSON.stringify({sourceRepository:'https://github.com/ridtaikong-create/mg-assets',sourceCommit:commit,sourceReview:'Source artwork pending independent review',
  mapping:'Legacy parent frames carry translation/rotation only; image leaf scale/pivot mapped explicitly. Atlas rectangles remain source-local.',
  applied:['exact source file SHA-256','all declared layers and anchors','source animation rotation tracks','explicit three-quarter view'],
  gaps:['Unknown bone lengths retained as null; IK unavailable','Public distribution and formal art review pending','Separated kits missing calibrated assembly excluded from this consumer fixture','States, compatibleAssets, rendererCapabilities and limitations remain source metadata; no unsupported runtime capability inferred'],
  entries:entries.map((entry)=>entry.id)},null,2)+'\n');
return {manifest,lock,commit};
}
