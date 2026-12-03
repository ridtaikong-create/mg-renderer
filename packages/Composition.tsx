import React,{useEffect,useState} from 'react';
import {AbsoluteFill,Composition,cancelRender,continueRender,delayRender,registerRoot,staticFile,useCurrentFrame} from 'remotion';
import {evaluateFrame} from './core.js';
import type {CompiledProject} from './compiler.js';
import {matrix,multiply,identity} from './math.js';
export type RenderProps={plan:CompiledProject|null;urls:Record<string,Record<string,string>>};
const svgMatrix=(value:number[])=>`matrix(${value.join(' ')})`;
function checkTextBounds(config: CompiledProject['document']['composition']) {
  for(const text of document.querySelectorAll<SVGTextElement>('[data-safe-text]')) {
    const bounds=text.getBoundingClientRect();const area=config.safeArea;
    if(bounds.width>Number(text.dataset.maxWidth)) throw new Error(`TEXT_OVERFLOW ${text.dataset.safeText}`);
    if(bounds.left<area.left||bounds.right>config.width-area.right||bounds.top<area.top||bounds.bottom>config.height-area.bottom) {
      throw new Error(`TEXT_OUTSIDE_SAFE_AREA ${text.dataset.safeText}`);
    }
  }
}
function Scene({plan,urls}:RenderProps) {
  if(!plan) throw new Error('Compiled project inputProps required');
  const frame=useCurrentFrame();
  const state=evaluateFrame(plan,frame);
  const config=plan.document.composition;
  const [handle]=useState(()=>delayRender('Pinned assets and fonts'));
  useEffect(()=>{
    const fonts:FontFace[]=[];
    const pending:Promise<unknown>[]=[];
    for(const [packageId,manifest] of Object.entries(plan.assets)) {
      for(const [id,file] of Object.entries(manifest.files)) {
        const url=staticFile(urls[packageId][id]);
        if(file.mime.startsWith('image/')) {
          const image=new Image(); image.src=url; pending.push(image.decode());
        } else if(file.mime==='font/otf') {
          const font=new FontFace(packageId+'--'+id,`url(${url})`);
          fonts.push(font); pending.push(font.load().then((face)=>document.fonts.add(face)));
        }
      }
    }
    Promise.all(pending).then(()=>document.fonts.ready).then(()=>{checkTextBounds(config);continueRender(handle);}).catch(cancelRender);
    return ()=>{for(const font of fonts) document.fonts.delete(font);};
  },[handle,plan.assets,urls]);
  useEffect(()=>{
    const gate=delayRender('Screen text safe-area check');
    document.fonts.ready.then(()=>{
      checkTextBounds(config);
      continueRender(gate);
    }).catch(cancelRender);
  },[frame,config]);
  return <AbsoluteFill style={{background:config.background}}>
    <svg width={config.width} height={config.height} viewBox={`0 0 ${config.width} ${config.height}`}>
      {state.drawOrder.map((id)=>{
        const evaluated=state.objects[id];const object=evaluated.object;
        if(!evaluated.visible||object.type==='group') return null;
        let content:React.ReactNode;
        if(object.type==='rect') {
          content=<rect width={object.props.width} height={object.props.height} rx={object.props.radius} fill={object.props.fill}/>;
        } else if(object.type==='text') {
          content=<text data-safe-text={object.id} data-max-width={object.props.maxWidth} x={0} y={0} textAnchor={object.props.align}
            fontFamily={object.props.fontPackage+'--'+object.props.fontFile} fontSize={object.props.fontSize}
            fill={object.props.fill}>{object.props.text}</text>;
        } else {
          const entry=plan.assets[object.props.packageId].entries.find((entry)=>entry.id===object.props.entryId)!;
          const view=entry.views.find((view)=>view.id===object.state.view)!;
          content=entry.layers.filter((layer)=>view.layerIds.includes(layer.id)).sort((a,b)=>a.zIndex-b.zIndex||a.id.localeCompare(b.id,'en')).map((layer)=>{
            const file=plan.assets[object.props.packageId].files[layer.fileId];
            const crop=layer.sourceRect??{x:0,y:0,width:file.width!,height:file.height!};
            const local=multiply(layer.boneId?evaluated.boneMatrices[layer.boneId]:identity(),matrix(layer.transform));
            return <g key={layer.id} transform={svgMatrix(local)}>
              <svg width={layer.width} height={layer.height} viewBox={`${crop.x} ${crop.y} ${crop.width} ${crop.height}`} overflow="hidden">
                <image href={staticFile(urls[object.props.packageId][layer.fileId])} width={file.width} height={file.height}/>
              </svg>
            </g>;
          });
        }
        return <g key={id} transform={svgMatrix(evaluated.screen)} opacity={evaluated.opacity}>{content}</g>;
      })}
    </svg>
  </AbsoluteFill>;
}
const Root=()=> <Composition id="Scene" component={Scene} durationInFrames={1} width={1080} height={1920} fps={30} defaultProps={{plan:null,urls:{}}}
  calculateMetadata={({props})=>{
    if(!props.plan) throw new Error('Compiled project inputProps required');
    return {width:props.plan.document.composition.width,height:props.plan.document.composition.height,
      fps:props.plan.document.composition.fps,durationInFrames:props.plan.document.composition.durationFrames};
  }}/>;
registerRoot(Root);
