import React, {useEffect, useState} from 'react';
import {
  AbsoluteFill, Composition, continueRender, delayRender, registerRoot,
  staticFile, useCurrentFrame, cancelRender,
} from 'remotion';
import {Lottie} from '@remotion/lottie';
import animation from '../public/test-art/orbit.json';
import {assetManifest, character, evaluate, fixtures, type Fixture} from './model';

function useFixtureFont() {
  const [handle] = useState(() => delayRender('P0 Chinese font and layout readiness'));
  useEffect(() => {
    const font = new FontFace('P0Noto', `url(${staticFile('test-art/noto-sc-subset.otf')})`);
    font.load().then(async (loaded) => {
      document.fonts.add(loaded);
      await document.fonts.ready;
      const image = new Image();
      image.src = staticFile('test-art/person.svg');
      await image.decode();
      if (!document.fonts.check('34px P0Noto', '安全区内的中文字幕')) {
        throw new Error('P0 Chinese font did not load');
      }
      const captions = [...document.querySelectorAll<SVGTextElement>('[data-safe-text]')];
      for (const text of captions) {
        const rect = text.getBoundingClientRect();
        const svg = text.ownerSVGElement!;
        const width = svg.viewBox.baseVal.width;
        const height = svg.viewBox.baseVal.height;
        const area = JSON.parse(svg.dataset.safeArea!);
        if (rect.x < area.left || rect.right > width - area.right ||
            rect.y < area.top || rect.bottom > height - area.bottom) {
          throw new Error(`Text outside safe area: ${text.textContent}`);
        }
      }
      console.info('P0_FONT_AND_SAFE_TEXT_READY');
      continueRender(handle);
    }).catch((error) => cancelRender(error));
    return () => { document.fonts.delete(font); };
  }, [handle]);
}

export function Probe({fixture}: {fixture: Fixture}) {
  const frame = useCurrentFrame();
  const state = evaluate(fixture, frame);
  const {width, height, safeArea} = fixture;
  const lottieSize = 140;
  const lottieX = width - safeArea.right - lottieSize;
  const lottieY = safeArea.top + 90;
  const bodyLayer = character.layers.find((layer) => layer.id === 'body')!;
  const bodyFile = assetManifest.files[bodyLayer.fileId as keyof typeof assetManifest.files].path;
  useFixtureFont();
  return <AbsoluteFill style={{background: '#f5ead9'}}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      data-safe-area={JSON.stringify(safeArea)} style={{fontFamily: 'P0Noto'}}>
      <defs>
        <clipPath id="viewport"><rect width={width} height={height}/></clipPath>
        <clipPath id="phone-screen"><rect x={-19} y={-44} width={38} height={71} rx={3}/></clipPath>
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="180%">
          <feDropShadow dx={0} dy={5} stdDeviation={4} floodColor="#473725" floodOpacity={0.18}/>
        </filter>
      </defs>
      <g clipPath="url(#viewport)">
        <g transform={`translate(${state.camera.x} ${state.camera.y}) scale(${state.camera.zoom})`}>
          <path d="M-1000 620 H2000" stroke="#c9b89b" strokeWidth={2}/>
          <rect x={300} y={620} width={450} height={22} rx={11} fill="#e5d6bd"/>
          <image href={staticFile(`test-art/${bodyFile}`)} x={fixture.bodyPosition.x} y={fixture.bodyPosition.y} width={160} height={320}/>
          <path d={`M${state.shoulder.x} ${state.shoulder.y} L${state.elbow.x} ${state.elbow.y}`}
            fill="none" stroke="#cb835d" strokeWidth={27} strokeLinecap="round"/>
          <path d={`M${state.elbow.x} ${state.elbow.y} L${state.hand.x} ${state.hand.y}`}
            fill="none" stroke="#efc8a2" strokeWidth={21} strokeLinecap="round"/>
          <g transform={`translate(${state.phone.x} ${state.phone.y})`} filter="url(#shadow)">
            <rect x={-25} y={-51} width={50} height={90} rx={9} fill="#4b4945"/>
            <g clipPath="url(#phone-screen)">
              <rect x={-19} y={-44} width={38} height={71} fill="#fff8eb"/>
              <rect x={-13} y={-30} width={25} height={12} rx={4} fill="#a7bdab"/>
              {frame >= 60 && <rect x={-10} y={-9} width={24} height={18} rx={4} fill="#d8996f"/>}
              <rect x={-40} y={21} width={80} height={20} fill="#e5d6bd"/>
            </g>
          </g>
          <ellipse cx={state.hand.x + 8} cy={state.hand.y + 9} rx={10} ry={7} fill="#efc8a2"/>
          <circle cx={state.hand.x} cy={state.hand.y} r={3} fill="#1f786c"/>
        </g>
      </g>
      <rect x={safeArea.left} y={safeArea.top} width={width-safeArea.left-safeArea.right}
        height={height-safeArea.top-safeArea.bottom} rx={20} fill="none" stroke="#b8aa91" strokeDasharray="8 12"/>
      <rect x={safeArea.left+12} y={safeArea.top+12} width={fixture.fontSize*7+32}
        height={110} rx={12} fill="#f5ead9" opacity={0.97}/>
      <text data-safe-text="title" x={safeArea.left + 24} y={safeArea.top + 58} fontSize={fixture.fontSize} fill="#503e32">逐帧技术验证</text>
      <text data-safe-text="shot" x={safeArea.left + 24} y={safeArea.top + 105} fontSize={24} fill="#726550">{['全景', '中景', '特写'][state.shot]}</text>
      <rect x={state.svgProbeX + 20} y={safeArea.top + 165} width={70} height={22} rx={8} fill="#287d74"/>
      <rect x={(width-state.caption.length*fixture.fontSize-40)/2}
        y={height-safeArea.bottom-32-fixture.fontSize-10} width={state.caption.length*fixture.fontSize+40}
        height={fixture.fontSize+24} rx={10} fill="#f5ead9" opacity={0.97}/>
      <text data-safe-text="caption" x={width/2} y={height-safeArea.bottom-32} textAnchor="middle" fontSize={fixture.fontSize} fill="#503e32">{state.caption}</text>
    </svg>
    <Lottie animationData={animation} loop={false} style={{position:'absolute',left:lottieX,top:lottieY,width:lottieSize,height:lottieSize}}/>
  </AbsoluteFill>;
}

const Root = () => <>{fixtures.map((fixture) => <Composition
  key={fixture.profile} id={fixture.profile} component={Probe}
  width={fixture.width} height={fixture.height} fps={fixture.fps}
  durationInFrames={fixture.durationInFrames} defaultProps={{fixture}}
/>)}</>;
registerRoot(Root);
