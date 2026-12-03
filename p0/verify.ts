import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile, writeFile, rm} from 'node:fs/promises';
import sharp from 'sharp';
import {evaluate, fixtures, screenPoint} from './model';
import {collectSourceHashes, runValidation} from './validate';

const root = 'artifacts/p0';
await rm(`${root}/report.json`, {force:true});
const core = await runValidation();
const environment = JSON.parse(await readFile(`${root}/environment.json`, 'utf8'));
const sourceHashes = await collectSourceHashes();
assert.deepEqual(environment.sourceHashes, sourceHashes, 'Source changed after rendering; rerun p0:render');
assert.ok(environment.fontReadinessChecks > 0);
const results = [];

async function centroid(file: string, region: {left:number;top:number;width:number;height:number}, match:(r:number,g:number,b:number)=>boolean) {
  const {data, info} = await sharp(file).extract(region).removeAlpha().raw().toBuffer({resolveWithObject:true});
  let count = 0;
  let xTotal = 0;
  let yTotal = 0;
  for (let y=0; y<info.height; y++) {
    for (let x=0; x<info.width; x++) {
      const i = (y*info.width+x)*info.channels;
      if (match(data[i],data[i+1],data[i+2])) {
        count++; xTotal += x; yTotal += y;
      }
    }
  }
  assert.ok(count > 50, `Visible animated pixels required in ${file}`);
  return {x:region.left+xTotal/count, y:region.top+yTotal/count, count};
}

for (const fixture of fixtures) {
  const directory = `${root}/${fixture.profile}`;
  const media = JSON.parse(execFileSync('ffprobe', [
    '-v','error','-count_frames','-show_streams','-show_format','-of','json',`${directory}/video.mp4`,
  ],{encoding:'utf8'}));
  const stream = media.streams.find((item: {codec_type:string}) => item.codec_type === 'video');
  assert.equal(stream.width,fixture.width);
  assert.equal(stream.height,fixture.height);
  assert.equal(stream.r_frame_rate,'30/1');
  assert.equal(stream.codec_name,'h264');
  assert.equal(Number(stream.nb_read_frames),fixture.durationInFrames);
  assert.ok(Math.abs(Number(media.format.duration)-4)<0.05);
  await writeFile(`${directory}/ffprobe.json`, JSON.stringify(media,null,2)+'\n');
  const base = await sharp(`${directory}/frame-30.png`).raw().toBuffer();
  for (const worker of [0,1]) {
    const repeated = await sharp(`${directory}/repeat-30-${worker}.png`).raw().toBuffer();
    assert.ok(base.equals(repeated),`Random-seek/parallel pixel mismatch ${fixture.profile}, worker ${worker}`);
  }
  const frames = [];
  for (const frame of [0,30,60,79,80,90,119]) {
    const file = `${directory}/frame-${frame}.png`;
    const state = evaluate(fixture,frame);
    const svg = await centroid(file,{left:0,top:fixture.safeArea.top+165,width:fixture.width,height:22},
      (r,g,b) => Math.abs(r-40)<3 && Math.abs(g-125)<3 && Math.abs(b-116)<3);
    assert.ok(Math.abs(svg.x-(state.svgProbeX+55))<1.2,`SVG frame ${frame} position`);
    const lottie = await centroid(file,{
      left:fixture.width-fixture.safeArea.right-140,top:fixture.safeArea.top+90,width:140,height:140,
    },(r,g,b) => r>200 && r<235 && g>80 && g<115 && b>45 && b<80);
    const expectedLottieX = fixture.width-fixture.safeArea.right-140+(35+90*frame/119)*140/160;
    assert.ok(Math.abs(lottie.x-expectedLottieX)<1.5,`Lottie frame ${frame} position ${lottie.x} != ${expectedLottieX}`);
    const hand = screenPoint(state.hand,state.camera);
    const center = await sharp(file).extract({left:Math.round(hand.x),top:Math.round(hand.y),width:1,height:1}).removeAlpha().raw().toBuffer();
    assert.ok(Math.abs(center[0]-31)<4 && Math.abs(center[1]-120)<4 && Math.abs(center[2]-108)<4,`Visible grip marker ${frame}`);
    const shell = screenPoint({x:state.phone.x+22,y:state.phone.y-30},state.camera);
    const shellPixel = await sharp(file).extract({left:Math.round(shell.x),top:Math.round(shell.y),width:1,height:1}).removeAlpha().raw().toBuffer();
    assert.ok(Math.abs(shellPixel[0]-75)<4 && Math.abs(shellPixel[1]-73)<4,`Phone screen clipping ${frame}`);
    frames.push({frame,svgCentroid:svg.x,lottieCentroid:lottie.x,visibleGrip:true,screenClip:true});
  }
  // Decode actual video frames to ensure the media contains the expected changing visuals.
  for (const frame of [0,60,90]) {
    const decoded = `${directory}/decoded-${frame}.png`;
    execFileSync('ffmpeg',['-v','error','-y','-i',`${directory}/video.mp4`,'-vf',`select=eq(n\\,${frame})`,'-frames:v','1',decoded]);
    const actual = await sharp(decoded).removeAlpha().raw().toBuffer();
    const expected = await sharp(`${directory}/frame-${frame}.png`).removeAlpha().raw().toBuffer();
    assert.equal(actual.length,expected.length);
    let absoluteError = 0;
    for (let i=0;i<actual.length;i++) absoluteError += Math.abs(actual[i]-expected[i]);
    const meanError = absoluteError/actual.length;
    assert.ok(meanError<3,`Decoded video frame differs from expected ${frame}: ${meanError}`);
  }
  results.push({profile:fixture.profile,width:fixture.width,height:fixture.height,fps:30,frames:120,
    durationSeconds:Number(media.format.duration),parallelRepeatPixelMatches:2,decodedVideoFrameComparisons:3,
    svgLottieAndContactChecks:frames,safeTextLayout:'enforced-in-browser-after-pinned-font-load'});
}

const report = {status:'passed',stage:'P0',environment,core,results,sourceHashes,
  limitations:['Technical fixture art; formal art awaits user reference and production artwork',
    'Schema is experimental; public P1 compatibility contract is pending',
    'No cross-GitHub assets consumer run; mg-assets repository returned HTTP 404',
    'No P1–P5 runtime implemented; no audio/subtitle export pipeline claimed by this spike',
    'Two-bone IK and grip are prototype-only; full pickup/release and chair contact remain P3']};
await writeFile(`${root}/report.json`,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,stage:report.stage,results},null,2));
