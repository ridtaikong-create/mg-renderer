import {Ajv2020} from 'ajv/dist/2020.js';
import {createHash} from 'node:crypto';
import {readFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {ManifestSchema,LockSchema,type Manifest,type AssetLock,type AssetEntry} from './schema.js';
import {requireCondition as check,RendererError} from './errors.js';
export const sha256 = (data:Buffer|string) => createHash('sha256').update(data).digest('hex');
const ajv = new Ajv2020({strict:true,allErrors:true});
const validateManifest = ajv.compile(ManifestSchema);
const validateLock = ajv.compile(LockSchema);
export type LoadedPack = {root:string;manifest:Manifest;manifestHash:string};
import {uniqueIds,topological} from './graph.js';
export type {AssetCatalog} from './graph.js';
export function assertManifest(value:unknown):asserts value is Manifest {
  check(validateManifest(value),'ASSET_SCHEMA_INVALID',validateManifest.errors?.[0]?.instancePath??'/',JSON.stringify(validateManifest.errors));
  const data:Manifest=value as Manifest;
  check(Object.keys(data.files).length>0,'ASSET_MISSING','/files','At least one file required');
  uniqueIds(data.entries,'/entries');
  for (const entry of data.entries) {
    const location=`/entries/${data.entries.indexOf(entry)}`;
    topological(entry.bones,(bone)=>bone.parentId?[bone.parentId]:[],location+'/bones');
    for (const collection of ['layers','anchors','views','actions'] as const) uniqueIds(entry[collection],location+'/'+collection);
    const hasBone=(id:string|null)=>id===null||entry.bones.some((bone)=>bone.id===id);
    for (const layer of entry.layers) {
      check(hasBone(layer.boneId),'REFERENCE_MISSING',location+'/layers','Missing bone');
      const file=data.files[layer.fileId];
      check(file&&file.mime.startsWith('image/'),'ASSET_MISSING',location+'/layers',`Missing image ${layer.fileId}`);
      check(file.width&&file.height,'ASSET_GEOMETRY_MISSING',location+'/layers','Image dimensions required');
      if (layer.sourceRect) {
        const r=layer.sourceRect;
        check(r.x+r.width<=file.width&&r.y+r.height<=file.height,'ASSET_CROP_INVALID',location+'/layers','Crop exceeds source image');
      }
    }
    for (const anchor of entry.anchors) check(hasBone(anchor.boneId),'REFERENCE_MISSING',location+'/anchors','Missing bone');
    for (const view of entry.views) check(view.layerIds.every((id)=>entry.layers.some((layer)=>layer.id===id)),'REFERENCE_MISSING',location+'/views','Missing view layer');
    if (entry.type!=='font') check(entry.layers.length&&entry.views.length,'ASSET_VIEW_MISSING',location,'Drawable asset requires layers and views');
    for (const action of entry.actions) {
      check(action.rigId===entry.rig.id&&action.rigVersion===entry.rig.version,'ACTION_INCOMPATIBLE',location+'/actions','Exact rig ID/version required');
      uniqueIds(action.tracks.map((track)=>({id:track.boneId})),location+'/actions');
      for (const track of action.tracks) {
        check(hasBone(track.boneId),'REFERENCE_MISSING',location+'/actions','Missing action bone');
        check(track.keyframes.every((key,i,all)=>key.frame<=action.durationFrames&&(i===0||key.frame>all[i-1].frame)),'TIME_RANGE_INVALID',location+'/actions','Invalid action keys');
      }
    }
    if (entry.artwork.status==='approved'&&entry.type==='character') {
      check(['front','left','right','back'].every((id)=>entry.views.some((view)=>view.id===id))&&entry.artwork.evidence.length,'ART_REVIEW_REQUIRED',location,'Four views and actual review evidence required');
    }
  }
}
export async function loadAssetPack(rootDirectory:string,lock:AssetLock):Promise<LoadedPack> {
  check(validateLock(lock),'ASSET_LOCK_INVALID','/',JSON.stringify(validateLock.errors));
  const root=await realpath(rootDirectory);
  const manifestBytes=await readFile(path.join(root,'manifest.json'));
  const manifest:unknown=JSON.parse(manifestBytes.toString());
  assertManifest(manifest);
  check(new Set(lock.packages.map((item)=>item.packageId)).size===lock.packages.length,'DUPLICATE_ID','/packages','Duplicate locked package');
  const pinned=lock.packages.find((item)=>item.packageId===manifest.packageId);
  check(pinned&&pinned.version===manifest.version,'ASSET_LOCK_MISMATCH','/packages','Missing exact asset version');
  check(pinned.manifestSha256===sha256(manifestBytes),'ASSET_INTEGRITY_FAILED','/manifest','Manifest hash mismatch');
  check(JSON.stringify(Object.keys(pinned.files).sort())===JSON.stringify(Object.keys(manifest.files).sort()),'ASSET_LOCK_MISMATCH','/files','Lock file set differs');
  for (const [id,file] of Object.entries(manifest.files)) {
    const resolved=await realpath(path.resolve(root,file.path));
    check(resolved.startsWith(root+path.sep),'ASSET_PATH_ESCAPE','/files/'+id,'Asset escapes package root');
    const bytes=await readFile(resolved);
    check(bytes.length===file.bytes&&sha256(bytes)===file.sha256&&pinned.files[id]===file.sha256,'ASSET_INTEGRITY_FAILED','/files/'+id,'Resource checksum mismatch');
    if(file.mime.startsWith('image/')) {
      const dimensions=await sharp(bytes).metadata();
      check(dimensions.width===file.width&&dimensions.height===file.height,'ASSET_GEOMETRY_MISMATCH','/files/'+id,'Image dimensions differ from manifest');
    }
  }
  return {root,manifest,manifestHash:sha256(manifestBytes)};
}
