import {Ajv2020} from 'ajv/dist/2020.js';
import {DirectorSchema,type DirectorDocument,type SceneObject,type Track} from './schema.js';
import {assetEntry,topological,uniqueIds,type AssetCatalog} from './graph.js';
import {requireCondition as check} from './errors.js';
import {matrix,inverse} from './math.js';
import {assertManifest} from './assets.js';
const validate=new Ajv2020({strict:true,allErrors:true}).compile(DirectorSchema);
export type CompiledProject = {
  document:DirectorDocument; assets:AssetCatalog;
  intervals:{from:number;to:number;order:string[]}[];
  tracks:Track[];
};
function freeze<T>(value:T):T {
  if (value&&typeof value==='object') {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
export function compile(input:unknown,assets:AssetCatalog):CompiledProject {
  check(validate(input),'SCHEMA_INVALID',validate.errors?.[0]?.instancePath??'/',JSON.stringify(validate.errors));
  const document:DirectorDocument=structuredClone(input as DirectorDocument);
  const catalog=structuredClone(assets);
  for (const [id,manifest] of Object.entries(catalog)) {
    check(id===manifest.packageId,'ASSET_ID_MISMATCH','/assets','Catalog key must equal packageId');
    assertManifest(manifest);
  }
  const duration=document.composition.durationFrames;
  const area=document.composition.safeArea;
  check(area.left+area.right<document.composition.width&&area.top+area.bottom<document.composition.height,'SAFE_AREA_INVALID','/composition/safeArea','Safe area must leave visible space');
  const lookup=new Map(document.objects.map((item)=>[item.id,item]));
  topological(document.objects,(item)=>item.parentId?[item.parentId]:[],'/objects');
  for (const name of ['tracks','events','actions','bindings','cameras','shots'] as const) uniqueIds(document[name],'/'+name);
  function checkRange(from:number,to:number,location:string) {
    check(from<to&&to<=duration,'TIME_RANGE_INVALID',location,'Invalid half-open interval');
  }
  for (const item of document.objects) {
    checkRange(item.lifetime.from,item.lifetime.to,'/objects/'+document.objects.indexOf(item)+'/lifetime');
    inverse(matrix(item.transform));
    uniqueIds(item.anchors,'/objects/'+document.objects.indexOf(item)+'/anchors');
    check(item.anchors.every((anchor)=>anchor.boneId===null),'CAPABILITY_UNSUPPORTED','/objects/'+document.objects.indexOf(item)+'/anchors','Object anchors are local; asset bone anchors belong in the manifest');
    if (item.parentId) {
      const parent=lookup.get(item.parentId)!;
      check(parent.space===item.space&&parent.lifetime.from<=item.lifetime.from&&parent.lifetime.to>=item.lifetime.to,'PARENT_INVALID','/objects/'+document.objects.indexOf(item),'Parent must cover lifetime and share space');
    }
    if (item.type==='asset') {
      const entry=assetEntry(catalog,item.props.packageId,item.props.entryId);
      check(entry.type!=='font','CAPABILITY_UNSUPPORTED','/objects/'+document.objects.indexOf(item),'Font entry cannot be drawn as an asset');
      check(entry.views.some((view)=>view.id===item.state.view),'ASSET_VIEW_MISSING','/objects/'+document.objects.indexOf(item)+'/state/view','Explicit supported view required');
      item.state.pose??={};
      for (const bone of entry.bones) item.state.pose[bone.id]={rotation:item.state.pose[bone.id]?.rotation??0};
      check(Object.keys(item.state.pose).every((id)=>entry.bones.some((bone)=>bone.id===id)),'REFERENCE_MISSING','/objects/'+document.objects.indexOf(item)+'/state/pose','Unknown pose bone');
      const assetAnchors=new Set(entry.anchors.map((anchor)=>anchor.id));
      check(item.anchors.every((anchor)=>!assetAnchors.has(anchor.id)),'DUPLICATE_ID','/objects/'+document.objects.indexOf(item)+'/anchors','Object anchor shadows asset anchor');
    } else check(!item.state.view&&!item.state.pose,'CAPABILITY_UNSUPPORTED','/objects/'+document.objects.indexOf(item)+'/state','View and pose require an asset');
    if (item.type==='text') {
      const file=catalog[item.props.fontPackage]?.files[item.props.fontFile];
      check(file?.mime==='font/otf','FONT_MISSING','/objects/'+document.objects.indexOf(item)+'/props','Pinned font required');
      check(item.space==='screen','CAPABILITY_UNSUPPORTED','/objects/'+document.objects.indexOf(item),'P1 text requires screen space');
    }
  }
  for (const event of document.events) {
    const item=lookup.get(event.objectId);
    check(item?.type==='asset','REFERENCE_MISSING','/events/'+document.events.indexOf(event),'View event requires asset object');
    check(event.frame>=item.lifetime.from&&event.frame<item.lifetime.to,'TIME_RANGE_INVALID','/events/'+document.events.indexOf(event),'Event outside object lifetime');
    check(assetEntry(catalog,item.props.packageId,item.props.entryId).views.some((view)=>view.id===event.value),'ASSET_VIEW_MISSING','/events/'+document.events.indexOf(event),'Unavailable view');
  }
  const eventWrites=document.events.map((event)=>event.objectId+':'+event.path+':'+event.frame);
  check(new Set(eventWrites).size===eventWrites.length,'PROPERTY_CONFLICT','/events','Conflicting same-frame events');
  const tracks=structuredClone(document.tracks);
  for (const action of document.actions) {
    const item=lookup.get(action.objectId);
    check(item?.type==='asset','REFERENCE_MISSING','/actions/'+document.actions.indexOf(action),'Action target missing');
    const entry=assetEntry(catalog,item.props.packageId,item.props.entryId);
    const clip=entry.actions.find((clip)=>clip.id===action.actionId);
    check(clip,'ACTION_MISSING','/actions/'+document.actions.indexOf(action),'Unavailable action');
    checkRange(action.from,action.to,'/actions/'+document.actions.indexOf(action));
    check(action.from>=item.lifetime.from&&action.to<=item.lifetime.to,'TIME_RANGE_INVALID','/actions/'+document.actions.indexOf(action),'Action outside object lifetime');
    check(clip.fps===document.composition.fps&&action.to-action.from===clip.durationFrames,'ACTION_TIME_INCOMPATIBLE','/actions/'+document.actions.indexOf(action),'P1 requires exact clip duration/fps');
    for (const track of clip.tracks) tracks.push({id:action.id+'/'+track.boneId,target:{kind:'object',id:item.id,path:'/state/pose/'+track.boneId+'/rotation'},
      keyframes:track.keyframes.map((key)=>({...key,frame:key.frame+action.from}))});
  }
  function trackPath(track:Track) {
    const index=document.tracks.findIndex((item)=>item.id===track.id);
    if(index>=0) return '/tracks/'+index;
    return '/actions/'+document.actions.findIndex((action)=>track.id.startsWith(action.id+'/'));
  }
  const writes=new Set<string>();
  for (const track of tracks) {
    const key=JSON.stringify(track.target);
    check(!writes.has(key),'PROPERTY_CONFLICT',trackPath(track),'P1 supports one track per property');
    writes.add(key);
    check(track.keyframes.every((key,i,all)=>key.frame<=duration&&(i===0||key.frame>all[i-1].frame)),'TIME_RANGE_INVALID',trackPath(track),'Keys must increase and stay in project bounds');
    if (track.target.kind==='camera') {
      check(document.cameras.some((camera)=>camera.id===track.target.id),'REFERENCE_MISSING',trackPath(track),'Camera missing');
      check(/^\/(center\/(x|y)|zoom|rotation)$/.test(track.target.path),'CAPABILITY_UNSUPPORTED',trackPath(track),'Unsupported camera property');
      if (track.target.path==='/zoom') check(track.keyframes.every((key)=>key.value>0),'VALUE_INVALID',trackPath(track),'Zoom must be positive');
    } else {
      const item=lookup.get(track.target.id);
      check(item,'REFERENCE_MISSING',trackPath(track),'Object missing');
      check(track.keyframes.every((key)=>key.frame>=item.lifetime.from&&key.frame<=item.lifetime.to),'TIME_RANGE_INVALID',trackPath(track),'Track keys outside object lifetime');
      const basic=/^\/(transform\/(position\/(x|y)|scale\/(x|y)|rotation)|opacity)$/.test(track.target.path);
      const pose=/^\/state\/pose\/([^/]+)\/rotation$/.exec(track.target.path);
      check(basic||(pose&&item.state.pose?.[pose[1]]),'CAPABILITY_UNSUPPORTED',trackPath(track),'Unsupported object property');
      if (track.target.path==='/opacity') check(track.keyframes.every((key)=>key.value>=0&&key.value<=1),'VALUE_INVALID',trackPath(track),'Opacity outside [0,1]');
      if (track.target.path.startsWith('/transform/scale/')) {
        const values=[item.transform.scale[track.target.path.endsWith('/x')?'x':'y'],...track.keyframes.map((key)=>key.value)];
        check(values.every((value)=>value!==0)&&values.every((value)=>Math.sign(value)===Math.sign(values[0])),'TRANSFORM_SINGULAR',trackPath(track),'Scale cannot cross zero');
      }
    }
  }
  for (let i=0;i<document.shots.length;i++) {
    const shot=document.shots[i];
    checkRange(shot.from,shot.to,'/shots/'+document.shots.indexOf(shot));
    check(shot.from===(i===0?0:document.shots[i-1].to),'TIME_RANGE_INVALID','/shots/'+document.shots.indexOf(shot),'Shots must cover project without gaps or overlaps');
    check(document.cameras.some((camera)=>camera.id===shot.cameraId),'REFERENCE_MISSING','/shots/'+document.shots.indexOf(shot),'Camera missing');
  }
  check(document.shots.at(-1)!.to===duration,'TIME_RANGE_INVALID','/shots','Shots must end with project');
  function anchorExists(item:SceneObject,name:string) {
    return item.anchors.some((anchor)=>anchor.id===name)||(item.type==='asset'&&assetEntry(catalog,item.props.packageId,item.props.entryId).anchors.some((anchor)=>anchor.id===name));
  }
  for (const binding of document.bindings) {
    checkRange(binding.from,binding.to,'/bindings/'+document.bindings.indexOf(binding));
    const source=lookup.get(binding.source.objectId); const target=lookup.get(binding.target.objectId);
    check(source&&target&&source.space===target.space,'REFERENCE_MISSING','/bindings/'+document.bindings.indexOf(binding),'Binding endpoints must exist in the same space');
    for (const [item,anchor] of [[source,binding.source.anchor],[target,binding.target.anchor]] as const) {
      check(anchorExists(item,anchor),'ANCHOR_MISSING','/bindings/'+document.bindings.indexOf(binding),`Missing ${item.id}/${anchor}`);
      check(item.lifetime.from<=binding.from&&item.lifetime.to>=binding.to,'TIME_RANGE_INVALID','/bindings/'+document.bindings.indexOf(binding),'Binding exceeds lifetime');
    }
    check(!tracks.some((track)=>track.target.kind==='object'&&track.target.id===source.id&&track.target.path.startsWith('/transform/')),'PROPERTY_CONFLICT','/bindings/'+document.bindings.indexOf(binding),'Binding owns source transform');
    inverse(matrix(binding.offset));
  }
  const boundaries=[...new Set([0,duration,...document.bindings.flatMap((item)=>[item.from,item.to])])].sort((a,b)=>a-b);
  const intervals=boundaries.slice(0,-1).map((from,i)=>{
    const active=document.bindings.filter((binding)=>binding.from<=from&&from<binding.to);
    check(new Set(active.map((binding)=>binding.source.objectId)).size===active.length,'PROPERTY_CONFLICT','/bindings','Multiple owners for one object');
    return {from,to:boundaries[i+1],order:topological(document.objects,(item)=>[
      ...(item.parentId?[item.parentId]:[]),...active.filter((binding)=>binding.source.objectId===item.id).map((binding)=>binding.target.objectId),
    ],'/bindings')};
  });
  return freeze({document,assets:catalog,intervals,tracks});
}
