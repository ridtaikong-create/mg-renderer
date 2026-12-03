#!/usr/bin/env bash
set -euo pipefail
renderer_commit=${1:?Pass a full renderer source commit}
if [[ ! "$renderer_commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Expected full Git commit SHA' >&2
  exit 2
fi
consumer_dir=$(mktemp -d /tmp/mg-renderer-p1-consumer-XXXXXX)
printf '%s' "$consumer_dir" > /tmp/mg-renderer-p1-consumer-path
cd "$consumer_dir"
export npm_config_cache="$consumer_dir/npm-cache"
node --input-type=module - "$renderer_commit" <<'JS'
import fs from 'node:fs';
fs.writeFileSync('package.json',JSON.stringify({name:'independent-mg-consumer',private:true,type:'module',dependencies:{'@mg-renderer/engine':'git+https://github.com/ridtaikong-create/mg-renderer.git#'+process.argv[2]}},null,2)+'\n');
JS
npm install --no-audit --no-fund > install.log 2>&1
git clone --quiet https://github.com/ridtaikong-create/mg-assets.git mg-assets
git -C mg-assets checkout --quiet --detach 83d6e63fd5f96545370b49514e70a94ba85a0189
./node_modules/.bin/mg-renderer import-assets ./mg-assets --commit 83d6e63fd5f96545370b49514e70a94ba85a0189 \
  --manifest registry/park.asset.json --manifest registry/male.asset.json \
  --manifest registry/prop.phone.blank.asset.json --out ./assets
cat > run.mjs <<'JS'
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.resolve('@mg-renderer/engine'))));
await fs.cp(path.join(root,'examples/asset-pack'),'./test-art',{recursive:true});
const document=JSON.parse(await fs.readFile(path.join(root,'examples/p1/a.json'),'utf8'));
document.projectId='independent-github-consumer';
const background=document.objects.find((item)=>item.id==='background');
background.props={packageId:'mg-assets-exchange',entryId:'scene.park.autumn'};background.state.view='three-quarter';
const scale=1920/941;background.transform.scale={x:scale,y:scale};background.transform.position={x:(1080-1672*scale)/2,y:0};
const actor=document.objects.find((item)=>item.id==='actor');
actor.props={packageId:'mg-assets-exchange',entryId:'char.male.olive.3q'};actor.state={view:'three-quarter'};
actor.transform.position={x:45,y:450};actor.transform.scale={x:1.3,y:1.3};
document.objects.find((item)=>item.id==='caption').transform.position={x:540,y:200};
document.tracks=[];document.actions=[{id:'source-action',objectId:'actor',actionId:'source-arm-study',from:0,to:72}];
const phone=document.objects.find((item)=>item.id==='phone');
phone.props={packageId:'mg-assets-exchange',entryId:'prop.phone.blank'};phone.state={view:'three-quarter'};
document.bindings[0].source.anchor='hand-grip';document.bindings[0].target.anchor='phone-grip';document.bindings[0].offset.scale={x:0.18,y:0.18};
const nativeLock=JSON.parse(await fs.readFile(path.join(root,'examples/asset-pack.lock.json'),'utf8'));
const externalLock=JSON.parse(await fs.readFile('assets/assets.lock.json','utf8'));
await fs.writeFile('assets.lock.json',JSON.stringify({formatVersion:'1.0.0',packages:[...nativeLock.packages,...externalLock.packages]},null,2)+'\n');
await fs.copyFile(path.join(root,'examples/p1/primitives.json'),'primitives.json');
await fs.writeFile('director.json',JSON.stringify(document,null,2)+'\n');
JS
node run.mjs
./node_modules/.bin/mg-renderer validate director.json --asset-pack ./test-art --asset-pack ./assets --lock assets.lock.json
./node_modules/.bin/mg-renderer render director.json --asset-pack ./test-art --asset-pack ./assets --lock assets.lock.json --out ./output > render.log 2>&1
./node_modules/.bin/mg-renderer render primitives.json --out ./primitive-output > primitive-render.log 2>&1
ffprobe -v error -count_frames -show_streams -of json primitive-output/video.mp4 > primitive-ffprobe.json
ffprobe -v error -count_frames -show_streams -show_format -of json output/video.mp4 > ffprobe.json
node --input-type=module - "$renderer_commit" <<'JS'
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
const hash=(bytes)=>createHash('sha256').update(bytes).digest('hex');
const probe=JSON.parse(await fs.readFile('ffprobe.json','utf8'));const stream=probe.streams.find((item)=>item.codec_type==='video');
if(stream.width!==1080||stream.height!==1920||stream.r_frame_rate!=='30/1'||Number(stream.nb_read_frames)!==120)throw new Error('Consumer media checks failed');
const primitive=JSON.parse(await fs.readFile('primitive-ffprobe.json','utf8')).streams[0];
if(Number(primitive.nb_read_frames)!==3)throw new Error('Asset-free arbitrary duration regression');
const report={status:'passed',assetFreeRendering:true,primitiveFrames:3,rendererRepository:'https://github.com/ridtaikong-create/mg-renderer',rendererCommit:process.argv[2],installation:'npm install git+https fixed commit',assetsRepository:'https://github.com/ridtaikong-create/mg-assets',assetsCommit:'83d6e63fd5f96545370b49514e70a94ba85a0189',assetsReview:'PR #1 pending',cleanDirectory:true,originalWorkspaceInputsUsed:false,node:process.version,width:1080,height:1920,fps:30,frames:120,videoSha256:hash(await fs.readFile('output/video.mp4')),consumerLockSha256:hash(await fs.readFile('package-lock.json')),provenance:JSON.parse(await fs.readFile('output/provenance.json','utf8'))};
await fs.writeFile('consumer-report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
JS
printf 'Independent consumer completed in %s\n' "$consumer_dir"
