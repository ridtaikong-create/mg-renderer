import {importLegacyAssets} from '../packages/legacy-assets.js';
const source=process.argv[2];
if(!source) throw new Error('Pass pinned mg-assets checkout directory');
await importLegacyAssets(source,process.argv[3]??'.cache/mg-assets-pack','83d6e63fd5f96545370b49514e70a94ba85a0189',
  ['park','male','female','prop.phone.blank','prop.bench.wood'].map((name)=>'registry/'+name+'.asset.json'));
console.log('Imported pinned mg-assets consumer fixtures');
