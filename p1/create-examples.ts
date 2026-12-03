import {mkdir,writeFile,copyFile,readFile} from 'node:fs/promises';
import {schemas,type Manifest,type DirectorDocument,type SceneObject} from '../packages/schema.js';
import {transformIdentity} from '../packages/math.js';
import {sha256} from '../packages/assets.js';
import path from 'node:path';
for(const [name,schema] of Object.entries(schemas)) {
  const file=path.join('schemas',name);await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,JSON.stringify({$schema:'https://json-schema.org/draft/2020-12/schema',$id:'urn:mg-renderer:'+name,...schema},null,2)+'\n');
}
const root='examples/asset-pack';await mkdir(root,{recursive:true});
const art:Record<string,{width:number;height:number;body:string}>={
  torso:{width:100,height:150,body:'<rect x="5" y="4" width="90" height="140" rx="28" fill="#b86f55" stroke="#78523c" stroke-width="3"/>'},
  legs:{width:80,height:100,body:'<path d="M22 4 L18 85 M56 4 L62 85" stroke="#696856" stroke-width="24" stroke-linecap="round"/>'},
  'head-front':{width:100,height:110,body:'<ellipse cx="50" cy="55" rx="43" ry="49" fill="#e8bc93"/><path d="M8 48 Q6 2 50 7 Q94 6 93 48" fill="#5d4437"/><circle cx="35" cy="55" r="3" fill="#463a31"/><circle cx="65" cy="55" r="3" fill="#463a31"/><path d="M39 76 Q50 83 62 76" fill="none" stroke="#463a31" stroke-width="3"/>'},
  'head-left':{width:100,height:110,body:'<path d="M56 8 Q92 10 92 56 Q90 100 51 102 L25 83 L25 62 L10 59 L24 46 Q22 12 56 8" fill="#e8bc93"/><path d="M25 42 Q20 4 60 6 Q98 7 92 56 L75 45 L70 26" fill="#5d4437"/><circle cx="31" cy="52" r="3" fill="#463a31"/><path d="M26 78 L40 80" stroke="#463a31" stroke-width="3"/>'},
  'head-back':{width:100,height:110,body:'<ellipse cx="50" cy="55" rx="43" ry="49" fill="#5d4437"/><path d="M48 10 Q65 50 52 98" fill="none" stroke="#745644" stroke-width="3"/>'},
  upper:{width:24,height:90,body:'<path d="M12 8 L12 82" stroke="#b86f55" stroke-width="22" stroke-linecap="round"/>'},
  lower:{width:22,height:85,body:'<path d="M11 7 L11 77" stroke="#e8bc93" stroke-width="20" stroke-linecap="round"/>'},
  phone:{width:60,height:110,body:'<rect width="60" height="110" rx="10" fill="#444844"/><rect x="6" y="8" width="48" height="91" rx="5" fill="#fff6e8"/><rect x="13" y="23" width="31" height="15" rx="4" fill="#9fbaa6"/><rect x="18" y="49" width="29" height="24" rx="4" fill="#cb8a64"/>'},
  paper:{width:1080,height:1920,body:'<rect width="1080" height="1920" fill="#f1e7d6"/><path d="M0 1500 H1080" stroke="#c6b79c" stroke-width="6"/>'},
};
const files:Manifest['files']={};
for(const [id,item] of Object.entries(art)) {
  const bytes=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${item.width} ${item.height}">${item.body}</svg>`);
  await writeFile(`${root}/${id}.svg`,bytes);
  files[id]={path:id+'.svg',mime:'image/svg+xml',bytes:bytes.length,sha256:sha256(bytes),width:item.width,height:item.height};
}
await copyFile('public/test-art/noto-sc-subset.otf',root+'/font.otf');
await copyFile('public/test-art/FONT-LICENSE.txt',root+'/FONT-LICENSE.txt');
const font=await readFile(root+'/font.otf');files.font={path:'font.otf',mime:'font/otf',bytes:font.length,sha256:sha256(font)};
const t=(x=0,y=0)=>({...transformIdentity(),position:{x,y}});
const layer=(id:string,fileId:string,x:number,y:number,zIndex:number,boneId:string|null=null)=>({id,fileId,boneId,transform:t(x,y),zIndex,width:files[fileId].width!,height:files[fileId].height!});
const common={width:180,height:360,rig:{id:'fixture-human',version:'1.0.0'},
  artwork:{status:'technical-fixture' as const,evidence:[]},actions:[]};
const character:Manifest['entries'][number]={...common,id:'person',type:'character',
  bones:[{id:'upper',parentId:null,length:85,transform:t(45,-200)},{id:'lower',parentId:'upper',length:80,transform:t(0,85)}],
  layers:[layer('torso','torso',-50,-230,10),layer('legs','legs',-40,-95,0),
    layer('front','head-front',-50,-330,20),layer('left','head-left',-50,-330,20),layer('back','head-back',-50,-330,20),
    layer('upper-art','upper',-12,0,30,'upper'),layer('lower-art','lower',-11,0,40,'lower')],
  anchors:[{id:'grip',boneId:'lower',position:{x:0,y:70},rotation:0}],
  views:['front','left','back'].map((id)=>({id,layerIds:['legs','torso',id,'upper-art','lower-art'],mirrorAllowed:false})),
  actions:[{id:'raise-arm',rigId:'fixture-human',rigVersion:'1.0.0',fps:30,durationFrames:120,
    tracks:[{boneId:'upper',keyframes:[{frame:0,value:0,easing:'linear'},{frame:60,value:-65,easing:'linear'},{frame:120,value:0,easing:'linear'}]},
      {boneId:'lower',keyframes:[{frame:0,value:0,easing:'linear'},{frame:60,value:-40,easing:'linear'},{frame:120,value:0,easing:'linear'}]}]}]};
const simple=(id:string,fileId:string,type:'image'|'prop'):Manifest['entries'][number]=>({
  ...common,id,type,width:files[fileId].width!,height:files[fileId].height!,bones:[],anchors:[],
  views:[{id:'default',layerIds:['art'],mirrorAllowed:false}],layers:[layer('art',fileId,0,0,0)],
});
const phone=simple('phone','phone','prop');phone.anchors=[{id:'grip',boneId:null,position:{x:30,y:75},rotation:0}];
const manifest:Manifest={formatVersion:'1.0.0',packageId:'renderer-test-art',version:'1.0.0',
  coordinates:{unit:'design-pixel',xDirection:'right',yDirection:'down',positiveRotation:'clockwise'},files,
  entries:[character,phone,simple('paper','paper','image')],license:'Project technical fixtures; Noto font OFL-1.1, see FONT-LICENSE.txt',attribution:'Original technical graphics and Noto font copyright holders'};
await writeFile(root+'/manifest.json',JSON.stringify(manifest,null,2)+'\n');
const lock={formatVersion:'1.0.0',packages:[{packageId:manifest.packageId,version:manifest.version,
  manifestSha256:sha256(await readFile(root+'/manifest.json')),files:Object.fromEntries(Object.entries(files).map(([id,file])=>[id,file.sha256]))}]};
await writeFile('examples/asset-pack.lock.json',JSON.stringify(lock,null,2)+'\n');
const base=(id:string,type:SceneObject['type'],x:number,y:number,zIndex:number)=>({id,type,parentId:null,space:'world' as const,lifetime:{from:0,to:120},transform:t(x,y),zIndex,opacity:1,visible:true,anchors:[],state:{}});
const asset=(id:string,entryId:string,x:number,y:number,z:number,view:string):SceneObject=>({...base(id,'asset',x,y,z),type:'asset',props:{packageId:'renderer-test-art',entryId},state:{view}});
const background=asset('background','paper',0,0,0,'default');
const a:DirectorDocument={protocolVersion:'1.0.0',projectId:'manual-a',
 composition:{width:1080,height:1920,fps:30,durationFrames:120,background:'#f1e7d6',safeArea:{left:80,right:80,top:120,bottom:180}},
 objects:[background,asset('actor','person',390,1260,10,'front'),asset('phone','phone',0,0,20,'default'),
 {...base('surface','rect',600,1290,5),type:'rect',props:{width:300,height:26,fill:'#a77b59',radius:8},anchors:[{id:'rest',boneId:null,position:{x:150,y:0},rotation:0}]},
 {...base('caption','text',540,1680,100),type:'text',space:'screen',props:{text:'人物锚点',fontFile:'font',fontPackage:'renderer-test-art',fontSize:42,fill:'#493c31',maxWidth:900,align:'middle'}}],
 tracks:[{id:'move',target:{kind:'object',id:'actor',path:'/transform/position/x'},keyframes:[{frame:0,value:330,easing:'linear'},{frame:120,value:500,easing:'linear'}]}],
 events:[],actions:[{id:'gesture',objectId:'actor',actionId:'raise-arm',from:0,to:120}],
 bindings:[{id:'held',kind:'attach',source:{objectId:'phone',anchor:'grip'},target:{objectId:'actor',anchor:'grip'},from:0,to:120,entry:'snap',offset:transformIdentity()}],
 cameras:[{id:'camera',center:{x:540,y:960},zoom:1,rotation:0}],shots:[{id:'whole',from:0,to:120,cameraId:'camera'}]};
const b=structuredClone(a);b.projectId='manual-b';
b.objects.find((item)=>item.id==='actor')!.transform.position={x:730,y:1230};
b.objects.find((item)=>item.id==='actor')!.state.view='left';
b.actions=[];b.tracks=[{id:'arm',target:{kind:'object',id:'actor',path:'/state/pose/upper/rotation'},keyframes:[{frame:0,value:45,easing:'linear'},{frame:120,value:85,easing:'linear'}]}];
b.bindings[0].target={objectId:'surface',anchor:'rest'};b.bindings[0].offset.position.y=-35;
b.cameras[0]={id:'camera',center:{x:560,y:1050},zoom:1.25,rotation:-4};
b.events=[{id:'turn',frame:70,objectId:'actor',path:'/state/view',value:'back'}];
for (const document of [a,b]) { document.objects.find((item)=>item.id==='actor')!.transform.scale={x:1.5,y:1.5}; }
await writeFile('examples/p1/a.json',JSON.stringify(a,null,2)+'\n');
await writeFile('examples/p1/b.json',JSON.stringify(b,null,2)+'\n');
