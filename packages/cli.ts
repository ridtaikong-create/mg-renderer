#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {prepareProject,renderProject} from './renderer.js';
import {evaluateFrame} from './core.js';
import {importLegacyAssets} from './legacy-assets.js';
import {RendererError} from './errors.js';
try {
  const {positionals,values}=parseArgs({allowPositionals:true,options:{'asset-pack':{type:'string',multiple:true},lock:{type:'string'},out:{type:'string'},frame:{type:'string'},commit:{type:'string'},manifest:{type:'string',multiple:true}}});

  const [command,documentPath]=positionals;
  if(command==='import-assets') {
    if(!documentPath||!values.out||!values.commit||!values.manifest?.length) throw new Error('import-assets SOURCE --commit SHA --manifest PATH --out DIR');
    const result=await importLegacyAssets(documentPath,values.out,values.commit,values.manifest);
    console.log(JSON.stringify({ok:true,packageId:result.manifest.packageId,sourceCommit:result.commit}));
  } else if(command==='capabilities') {
    console.log(JSON.stringify({protocolVersion:'1.0.0',assetFormatVersion:'1.0.0',stage:'P1',
      supported:['scene.parent-transform','camera.transform','timeline.linear-step','state.view','asset.layers','asset.actions.rotation','binding.snap'],
      limits:{fps:'integer',actionTiming:'exact fps/duration',binding:'snap only',formalArtApproval:'external'}},null,2));
  } else {
    if(!documentPath||!values.lock||!values['asset-pack']?.length) throw new RendererError('CLI_ARGUMENT','/','Usage: mg-renderer validate|inspect|render project.json --asset-pack DIR --lock LOCK --out DIR');
    const config={documentPath,packDirectories:values['asset-pack'],lockPath:values.lock};
    if(command==='validate') {
      const {plan}=await prepareProject(documentPath,config.packDirectories,config.lockPath);
      console.log(JSON.stringify({ok:true,projectId:plan.document.projectId,objectCount:plan.document.objects.length}));
    } else if(command==='inspect') {
      const {plan}=await prepareProject(documentPath,config.packDirectories,config.lockPath);
      const state=evaluateFrame(plan,Number(values.frame));
      const text=JSON.stringify(state,null,2)+'\n';
      if(values.out) await writeFile(values.out,text); else process.stdout.write(text);
    } else if(command==='render') {
      if(!values.out) throw new RendererError('CLI_ARGUMENT','/out','Output directory required');
      console.log(JSON.stringify(await renderProject({...config,outputDirectory:values.out}),null,2));
    } else throw new RendererError('CLI_ARGUMENT','/command','Unknown command');
  }
} catch(error) {
  const diagnostic=error instanceof RendererError?error.toJSON():{code:'EXECUTION_FAILED',message:String(error)};
  console.error(JSON.stringify({ok:false,errors:[diagnostic]}));
  process.exitCode=1;
}
