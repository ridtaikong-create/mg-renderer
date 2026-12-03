import {identity,matrix,multiply,inverse,transformIdentity,type Matrix} from './math.js';
import type {CompiledProject} from './compiler.js';
import type {AssetEntry,Keyframe,SceneObject,Transform} from './schema.js';
import type {AssetCatalog} from './graph.js';
import {requireCondition as check} from './errors.js';

function entryFor(item:SceneObject,assets:AssetCatalog):AssetEntry|undefined {
  return item.type==='asset'?assets[item.props.packageId].entries.find((entry)=>entry.id===item.props.entryId):undefined;
}
function getPath(target:unknown,path:string):number {
  return path.slice(1).split('/').reduce((value:any,key)=>value[key],target) as number;
}
function setPath(target:unknown,path:string,value:number) {
  const keys=path.slice(1).split('/'); const last=keys.pop()!;
  const parent=keys.reduce((value:any,key)=>value[key],target);
  parent[last]=value;
}
export function sample(keys:Keyframe[],frame:number,initial:number):number {
  if (frame<keys[0].frame) return initial;
  const index=keys.findIndex((key)=>key.frame>frame);
  if (index===-1) return keys.at(-1)!.value;
  const previous=keys[index-1]; const next=keys[index];
  if (previous.easing==='step') return previous.value;
  return previous.value+(next.value-previous.value)*(frame-previous.frame)/(next.frame-previous.frame);
}
function boneMatrices(entry:AssetEntry|undefined,item:SceneObject):Record<string,Matrix> {
  if (!entry) return {};
  const result:Record<string,Matrix>=Object.create(null);
  function visit(id:string):Matrix {
    if (result[id]) return result[id];
    const bone=entry!.bones.find((bone)=>bone.id===id)!;
    const transform=structuredClone(bone.transform);
    transform.rotation+=item.state.pose?.[id]?.rotation??0;
    return result[id]=multiply(bone.parentId?visit(bone.parentId):identity(),matrix(transform));
  }
  for (const bone of entry.bones) visit(bone.id);
  return result;
}
export type EvaluatedObject = {
  object:SceneObject;world:Matrix;screen:Matrix;opacity:number;visible:boolean;
  boneMatrices:Record<string,Matrix>;anchors:Record<string,Matrix>;
};
export type FrameState = {
  frame:number;camera:Matrix;shotId:string;
  objects:Record<string,EvaluatedObject>;drawOrder:string[];
};
export function evaluateFrame(plan:CompiledProject,frame:number):FrameState {
  check(Number.isInteger(frame)&&frame>=0&&frame<plan.document.composition.durationFrames,'FRAME_INVALID','/frame','Frame must be a global integer index');
  const document=structuredClone(plan.document);
  const items=Object.fromEntries(document.objects.map((item)=>[item.id,item]));
  const cameras=Object.fromEntries(document.cameras.map((item)=>[item.id,item]));
  for (const event of document.events.filter((event)=>event.frame<=frame).sort((a,b)=>a.frame-b.frame)) items[event.objectId].state.view=event.value;
  for (const track of plan.tracks) {
    const target=track.target.kind==='object'?items[track.target.id]:cameras[track.target.id];
    setPath(target,track.target.path,sample(track.keyframes,frame,getPath(target,track.target.path)));
  }
  const shot=document.shots.find((shot)=>shot.from<=frame&&frame<shot.to)!;
  const camera=cameras[shot.cameraId];
  const {width,height}=document.composition;
  const cameraTransform=transformIdentity();
  cameraTransform.position={x:width/2,y:height/2};
  cameraTransform.scale={x:camera.zoom,y:camera.zoom};
  cameraTransform.rotation=-camera.rotation;
  cameraTransform.pivot=camera.center;
  const cameraMatrix=matrix(cameraTransform);
  const localAnchors:Record<string,Record<string,Matrix>>=Object.create(null);
  const bones:Record<string,Record<string,Matrix>>=Object.create(null);
  for (const item of document.objects) {
    const entry=entryFor(item,plan.assets);
    bones[item.id]=boneMatrices(entry,item);
    localAnchors[item.id]=Object.create(null);
    for (const anchor of [...(entry?.anchors??[]),...item.anchors]) {
      const local:Transform={...transformIdentity(),position:anchor.position,rotation:anchor.rotation};
      localAnchors[item.id][anchor.id]=multiply(anchor.boneId?bones[item.id][anchor.boneId]:identity(),matrix(local));
    }
  }
  const interval=plan.intervals.find((item)=>item.from<=frame&&frame<item.to)!;
  const activeBindings=document.bindings.filter((binding)=>binding.from<=frame&&frame<binding.to);
  const result:Record<string,EvaluatedObject>=Object.create(null);
  for (const id of interval.order) {
    const item=items[id]; const parent=item.parentId?result[item.parentId]:undefined;
    let world=multiply(parent?.world??identity(),matrix(item.transform));
    const binding=activeBindings.find((binding)=>binding.source.objectId===id);
    if (binding) world=multiply(multiply(multiply(result[binding.target.objectId].world,
      localAnchors[binding.target.objectId][binding.target.anchor]),matrix(binding.offset)),inverse(localAnchors[id][binding.source.anchor]));
    const anchors=Object.fromEntries(Object.entries(localAnchors[id]).map(([name,local])=>[name,multiply(world,local)]));
    result[id]={object:item,world,screen:item.space==='world'?multiply(cameraMatrix,world):world,
      opacity:item.opacity*(parent?.opacity??1),visible:item.visible&&(parent?.visible??true)&&item.lifetime.from<=frame&&frame<item.lifetime.to,
      boneMatrices:bones[id],anchors};
  }
  const drawOrder:string[]=[];
  function drawChildren(parentId:string|null) {
    for (const item of document.objects.filter((item)=>item.parentId===parentId).sort((a,b)=>a.zIndex-b.zIndex||a.id.localeCompare(b.id,'en'))) {
      drawOrder.push(item.id); drawChildren(item.id);
    }
  }
  drawChildren(null);
  return {frame,camera:cameraMatrix,shotId:shot.id,objects:result,drawOrder};
}
