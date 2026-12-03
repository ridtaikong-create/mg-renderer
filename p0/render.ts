import {bundle} from '@remotion/bundler';
import {openBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import {mkdir, writeFile, rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fixtures} from './model';
import {validateAssets, collectSourceHashes} from './validate';

await validateAssets();
const sourceHashes = await collectSourceHashes();
const output = 'artifacts/p0';
await mkdir(output, {recursive:true});
await rm(`${output}/report.json`, {force:true});
await rm(`${output}/environment.json`, {force:true});
// This directory is owned by this experiment. Remove stale outputs before a new run.
for (const fixture of fixtures) {
  await rm(`${output}/${fixture.profile}`, {recursive:true, force:true});
  await mkdir(`${output}/${fixture.profile}`, {recursive:true});
}
const serveUrl = await bundle({entryPoint:'p0/Composition.tsx', publicDir:'public', outDir:path.resolve('.cache/p0-bundle')});
const browserExecutable = process.env.P0_BROWSER ?? '/usr/bin/chromium';
const browser = await openBrowser('chrome', {browserExecutable});
let fontReadinessChecks = 0;
const onBrowserLog = (log: {text:string}) => {
  if (log.text.includes('P0_FONT_AND_SAFE_TEXT_READY')) fontReadinessChecks++;
};
try {
  for (const fixture of fixtures) {
    const composition = await selectComposition({serveUrl,id:fixture.profile,puppeteerInstance:browser});
    console.log(`Rendering ${fixture.profile} ${fixture.width}x${fixture.height} at ${fixture.fps}fps`);
    await renderMedia({
      serveUrl, composition, puppeteerInstance:browser, codec:'h264',
      outputLocation:`${output}/${fixture.profile}/video.mp4`,
      concurrency:2, crf:18, pixelFormat:'yuv420p', onBrowserLog,
    });
    // Non-sequential seeks include both camera and message boundaries.
    for (const frame of [90, 0, 60, 30, 79, 80, 119]) {
      await renderStill({serveUrl,composition,puppeteerInstance:browser,frame,
        output:`${output}/${fixture.profile}/frame-${frame}.png`,imageFormat:'png',onBrowserLog});
    }
    await Promise.all([0,1].map((worker) => renderStill({
      serveUrl,composition,puppeteerInstance:browser,frame:30,
      output:`${output}/${fixture.profile}/repeat-30-${worker}.png`,imageFormat:'png',onBrowserLog,
    })));
  }
} finally {
  await browser.close({silent:true});
}
await writeFile(`${output}/environment.json`, JSON.stringify({
  node:process.version, remotion:'4.0.548', react:'19.3.1',
  browser:execFileSync(browserExecutable,['--version'],{encoding:'utf8'}).trim(),
  ffmpeg:execFileSync('ffmpeg',['-version'],{encoding:'utf8'}).split('\n')[0],
  commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  sourceState:'P0 working tree; exact source hashes captured before rendering',
  sourceHashes,
  workerConcurrency:2, fontReadinessChecks, renderedAt:new Date().toISOString(),
},null,2)+'\n');
if (fontReadinessChecks === 0) throw new Error('No font/layout readiness evidence');
console.log('P0 rendering completed');
