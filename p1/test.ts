import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,cp,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {compile} from '../packages/compiler.js';
import {evaluateFrame,sample} from '../packages/core.js';
import {loadAssetPack,assertManifest} from '../packages/assets.js';
import {matrix,point,transformIdentity} from '../packages/math.js';
import {schemas} from '../packages/schema.js';
import type {DirectorDocument,Manifest} from '../packages/schema.js';
const a:DirectorDocument=JSON.parse(await readFile('examples/p1/a.json','utf8'));
const b:DirectorDocument=JSON.parse(await readFile('examples/p1/b.json','utf8'));
const lock=JSON.parse(await readFile('examples/asset-pack.lock.json','utf8'));
const pack=await loadAssetPack('examples/asset-pack',lock);
const catalog={[pack.manifest.packageId]:pack.manifest};
const tests:{name:string;status:string}[]=[];
function test(name:string,run:()=>void) {run();tests.push({name,status:'passed'});}
const plan=compile(a,catalog);
for(const [file,definition] of Object.entries(schemas)) {
 const published=JSON.parse(await readFile('schemas/'+file,'utf8'));delete published.$schema;delete published.$id;
 test('published Schema matches typed source '+file,()=>assert.deepEqual(published,JSON.parse(JSON.stringify(definition))));
}
test('schema accepts explicit manual A/B documents',()=>{compile(b,catalog);});
test('closed schema rejects unknown commands',()=>{assert.throws(()=>compile({...a,unsupportedCommand:true},catalog),/additionalProperties/);});
test('frozen plan survives caller mutation',()=>{
 const input=structuredClone(a);const compiled=compile(input,catalog);input.objects[1].transform.position.x=999;
 assert.notEqual(evaluateFrame(compiled,0).objects.actor.world[4],999);assert.ok(Object.isFrozen(compiled.document.objects[0].transform));
});
test('timeline linear, step, before and after boundary',()=>{
 const keys=[{frame:10,value:20,easing:'linear' as const},{frame:20,value:40,easing:'step' as const}];
 assert.equal(sample(keys,9,5),5);assert.equal(sample(keys,10,5),20);assert.equal(sample(keys,15,5),30);assert.equal(sample(keys,99,5),40);
 assert.equal(sample([{frame:0,value:2,easing:'step'},{frame:10,value:4,easing:'linear'}],9,0),2);
});
test('parent rotation, scale and opacity propagate',()=>{
 const data=structuredClone(a);data.bindings=[];data.actions=[];data.tracks=[];
 data.objects.push({id:'container',type:'group',parentId:null,space:'world',lifetime:{from:0,to:120},
  transform:{...transformIdentity(),position:{x:100,y:200},scale:{x:2,y:2},rotation:90},opacity:0.5,visible:true,zIndex:4,anchors:[],state:{},props:{}});
 data.objects[1].parentId='container';data.objects[1].transform.position={x:10,y:0};
 const state=evaluateFrame(compile(data,catalog),0).objects.actor;
 assert.ok(Math.abs(state.world[4]-100)<0.001&&Math.abs(state.world[5]-220)<0.001);assert.equal(state.opacity,0.5);
});
test('camera applies world inverse and leaves screen text stable',()=>{
 const data=structuredClone(a);data.cameras[0].rotation=90;data.cameras[0].zoom=2;
 const state=evaluateFrame(compile(data,catalog),0);const center=point(state.camera,data.cameras[0].center);
 assert.ok(Math.abs(center.x-540)<0.001&&Math.abs(center.y-960)<0.001);
 assert.deepEqual(state.objects.caption.screen,state.objects.caption.world);
});
test('binding grip positions match while articulated arm moves',()=>{
 for(const frame of [0,30,60,90,119]) {
  const state=evaluateFrame(plan,frame);
  const hand=point(state.objects.actor.anchors.grip,{x:0,y:0});const phone=point(state.objects.phone.anchors.grip,{x:0,y:0});
  assert.ok(Math.hypot(hand.x-phone.x,hand.y-phone.y)<0.002);
 }
});
test('asset action really changes the articulated pose',()=>{
 const first=evaluateFrame(plan,0);const middle=evaluateFrame(plan,60);
 assert.notDeepEqual(first.objects.actor.boneMatrices.lower,middle.objects.actor.boneMatrices.lower);
});
test('view event changes visible layer set at exact boundary',()=>{
 const compiled=compile(b,catalog);assert.equal(evaluateFrame(compiled,69).objects.actor.object.state.view,'left');
 assert.equal(evaluateFrame(compiled,70).objects.actor.object.state.view,'back');
});
test('lifecycle half-open interval controls visibility',()=>{
 const data=structuredClone(a);data.bindings=[];data.objects[2].lifetime.to=60;
 const compiled=compile(data,catalog);assert.equal(evaluateFrame(compiled,59).objects.phone.visible,true);assert.equal(evaluateFrame(compiled,60).objects.phone.visible,false);
});
for(const [name,mutate] of [
 ['parent cycle',(d:DirectorDocument)=>{d.objects[0].parentId='actor';d.objects[1].parentId='background';}],
 ['missing parent',(d:DirectorDocument)=>{d.objects[1].parentId='missing';}],
 ['missing anchor',(d:DirectorDocument)=>{d.bindings[0].target.anchor='missing';}],
 ['binding cycle',(d:DirectorDocument)=>{d.bindings.push({...d.bindings[0],id:'cycle',source:{objectId:'actor',anchor:'grip'},target:{objectId:'phone',anchor:'grip'}});}],
 ['two owners',(d:DirectorDocument)=>{d.bindings.push({...d.bindings[0],id:'owner2'});}],
 ['duplicate ID',(d:DirectorDocument)=>{d.objects[1].id='background';}],
 ['unsupported track',(d:DirectorDocument)=>{d.tracks[0].target.path='/props/implicitLayout';}],
 ['overlapping shot',(d:DirectorDocument)=>{d.shots.push({...d.shots[0],id:'overlap'});}],
 ['zero-crossing scale',(d:DirectorDocument)=>{d.tracks[0].target.path='/transform/scale/x';d.tracks[0].keyframes[1].value=-1;}],
 ['unknown view',(d:DirectorDocument)=>{d.objects[1].state.view='not-a-view';}],
] as const) test('rejects '+name,()=>{const data=structuredClone(a);mutate(data);assert.throws(()=>compile(data,catalog));});
test('manifest rejects incompatible rig action',()=>{
 const data=structuredClone(pack.manifest);data.entries[0].actions[0].rigVersion='2.0.0';assert.throws(()=>assertManifest(data),/Exact rig/);
});
test('manifest rejects bone and layer reference errors',()=>{
 const data=structuredClone(pack.manifest);data.entries[0].layers[0].boneId='missing';assert.throws(()=>assertManifest(data));
});
const shuffled=Array.from({length:120},(_,i)=>i).sort((a,b)=>(a*73%127)-(b*73%127));
for(const document of [a,b]) {
 test(document.projectId+' deterministic random seek and reordered object declarations',()=>{
  const compiled=compile(document,catalog);const expected=Array.from({length:120},(_,f)=>evaluateFrame(compiled,f));
  const reordered=structuredClone(document);reordered.objects.reverse();const other=compile(reordered,catalog);
  for(const f of [...shuffled,...[...shuffled].reverse()]) {
    assert.deepEqual(evaluateFrame(compiled,f),expected[f]);
    assert.deepEqual(evaluateFrame(other,f),expected[f]);
  }
 });
}
test('all object IDs can be replaced without changing evaluation rules',()=>{
 const data=structuredClone(a);const rename=(id:string)=>'independent-'+id;
 for(const item of data.objects) {item.id=rename(item.id);if(item.parentId)item.parentId=rename(item.parentId);}
 for(const track of data.tracks) if(track.target.kind==='object')track.target.id=rename(track.target.id);
 for(const action of data.actions)action.objectId=rename(action.objectId);
 for(const event of data.events)event.objectId=rename(event.objectId);
 for(const binding of data.bindings) {binding.source.objectId=rename(binding.source.objectId);binding.target.objectId=rename(binding.target.objectId);}
 assert.deepEqual(evaluateFrame(compile(data,catalog),60).objects['independent-actor'].world,evaluateFrame(plan,60).objects.actor.world);
});
const temporary=await mkdtemp(path.join(tmpdir(),'mg-p1-invalid-pack-'));
await cp('examples/asset-pack',temporary,{recursive:true});
const geometryLock=structuredClone(lock);
const geometryManifest=structuredClone(pack.manifest);geometryManifest.files.torso.width=999;
const geometryBytes=JSON.stringify(geometryManifest);
await writeFile(path.join(temporary,'manifest.json'),geometryBytes);
const {sha256}=await import('../packages/assets.js');geometryLock.packages[0].manifestSha256=sha256(geometryBytes);
await assert.rejects(loadAssetPack(temporary,geometryLock),/dimensions differ/);tests.push({name:'actual image dimensions must match manifest',status:'passed'});
await cp('examples/asset-pack/manifest.json',path.join(temporary,'manifest.json'));
await writeFile(path.join(temporary,'torso.svg'),'corrupt');
await assert.rejects(loadAssetPack(temporary,lock));tests.push({name:'resource corruption fails before rendering',status:'passed'});
await mkdir('artifacts/p1',{recursive:true});
await writeFile('artifacts/p1/core-tests.json',JSON.stringify({status:'passed',count:tests.length,tests,deterministicFrameComparisons:960},null,2)+'\n');
console.log(`${tests.length} P1 tests passed; 960 deterministic frame comparisons`);
