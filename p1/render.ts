import {renderProject} from '../dist/renderer.js';
import {readFile,writeFile} from 'node:fs/promises';
import type {DirectorDocument} from '../packages/schema.js';
const landscape:DirectorDocument=JSON.parse(await readFile('artifacts/p1-input/a.json','utf8'));
landscape.projectId='manual-a-landscape';landscape.composition={...landscape.composition,width:1280,height:720,safeArea:{left:48,right:48,top:48,bottom:48}};
landscape.cameras[0]={id:'camera',center:{x:540,y:1050},zoom:1.1,rotation:0};
const caption=landscape.objects.find((item)=>item.id==='caption')!;
caption.transform.position={x:640,y:624};
if(caption.type==='text') {caption.props.fontSize=34;caption.props.maxWidth=1100;}
await writeFile('artifacts/p1-input/landscape.json',JSON.stringify(landscape,null,2)+'\n');
for(const names of [['a','b'],['landscape','illustrated']]) {
 const results=await Promise.allSettled(names.map(async(name)=>{
  console.log('Rendering P1 '+name);
  await renderProject({documentPath:`artifacts/p1-input/${name}.json`,packDirectories:['examples/asset-pack','.cache/mg-assets-pack'],lockPath:'artifacts/p1-input/assets.lock.json',outputDirectory:'artifacts/p1/'+name,frames:[0,30,60,70,90,119]});
  console.log('Rendered P1 '+name);
 }));
 for(const result of results) if(result.status==='rejected') throw result.reason;
}
