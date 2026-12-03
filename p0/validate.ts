import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile, mkdir, readdir} from 'node:fs/promises';
import path from 'node:path';
import {Ajv2020} from 'ajv/dist/2020.js';
import manifestSchema from '../schemas/asset-manifest.schema.json';
import lockSchema from '../schemas/asset-lock.schema.json';
import manifest from '../public/test-art/manifest.json';
import lock from '../fixtures/assets.lock.json';
import {evaluate, fixtures} from './model';

export const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

export async function collectSourceHashes() {
  const files = ['.node-version', 'package.json', 'package-lock.json', 'tsconfig.json'];
  for (const directory of ['p0', 'schemas', 'fixtures', 'public/test-art']) {
    const entries = await readdir(directory, {withFileTypes: true});
    files.push(...entries.filter((entry) => entry.isFile() && !entry.name.endsWith('.md')).map((entry) => `${directory}/${entry.name}`));
  }
  const entries = await Promise.all(files.sort().map(async (file) => [file, digest(await readFile(file))]));
  return Object.fromEntries(entries);
}
const ajv = new Ajv2020({strict: true, allErrors: true});
const checkManifest = ajv.compile(manifestSchema);
const checkLock = ajv.compile(lockSchema);
type Manifest = typeof manifest;

export function validateSemantics(data: Manifest) {
  const entryIds = data.entries.map((entry) => entry.id);
  assert.equal(new Set(entryIds).size, entryIds.length, 'DUPLICATE_ENTRY');
  for (const entry of data.entries) {
    assert.ok(entry.fileId in data.files, 'FILE_REFERENCE');
    if (!entry.character) continue;
    const character = entry.character;
    const bones = new Map(character.rig.bones.map((bone) => [bone.id, bone]));
    assert.equal(bones.size, character.rig.bones.length, 'DUPLICATE_BONE');
    for (const bone of bones.values()) {
      const visited = new Set<string>([bone.id]);
      let parent = bone.parentId;
      while (parent !== null) {
        assert.ok(bones.has(parent), 'BONE_REFERENCE');
        assert.ok(!visited.has(parent), 'BONE_CYCLE');
        visited.add(parent);
        parent = bones.get(parent)!.parentId;
      }
    }
    for (const layer of character.layers) {
      assert.ok(layer.fileId in data.files, 'FILE_REFERENCE');
      assert.ok(layer.boneId === null || bones.has(layer.boneId), 'LAYER_BONE_REFERENCE');
    }
    for (const anchor of character.anchors) {
      assert.ok(anchor.boneId === null || bones.has(anchor.boneId), 'ANCHOR_BONE_REFERENCE');
    }
    for (const view of character.views) {
      assert.ok(view.layerIds.every((id) => character.layers.some((layer) => layer.id === id)), 'VIEW_LAYER_REFERENCE');
      assert.ok(view.anchorIds.every((id) => character.anchors.some((anchor) => anchor.id === id)), 'VIEW_ANCHOR_REFERENCE');
    }
    for (const action of character.actions) {
      assert.equal(action.rigId, character.rig.id, 'ACTION_RIG_INCOMPATIBLE');
      assert.equal(action.rigVersion, character.rig.version, 'ACTION_VERSION_INCOMPATIBLE');
      assert.ok(action.fileId in data.files, 'FILE_REFERENCE');
      assert.ok(action.boneIds.every((id) => bones.has(id)), 'ACTION_BONE_REFERENCE');
    }
    if (character.artworkStatus === 'art-approved') {
      assert.ok(['front','left','right','back'].every((id) => character.views.some((view) => view.id === id)), 'ART_VIEWS_REQUIRED');
      assert.ok(character.reviewEvidence.length > 0, 'ART_REVIEW_REQUIRED');
    }
  }
}

export async function validateAssets() {
  assert.ok(checkManifest(manifest), JSON.stringify(checkManifest.errors));
  assert.ok(checkLock(lock), JSON.stringify(checkLock.errors));
  validateSemantics(manifest);
  const pinned = lock.packages[0];
  assert.equal(pinned.packageId, manifest.packageId, 'LOCK_PACKAGE');
  assert.equal(pinned.version, manifest.version, 'LOCK_VERSION');
  assert.equal(pinned.manifestSha256, digest(await readFile('public/test-art/manifest.json')), 'LOCK_MANIFEST_HASH');
  assert.deepEqual(Object.keys(pinned.files).sort(), Object.keys(manifest.files).sort(), 'LOCK_FILES');
  for (const [id, file] of Object.entries(manifest.files)) {
    const root = path.resolve('public/test-art');
    const resolved = path.resolve(root, file.path);
    assert.ok(resolved.startsWith(root + path.sep), 'PATH_ESCAPE');
    const bytes = await readFile(resolved);
    assert.equal(bytes.length, file.bytes, 'ASSET_SIZE');
    assert.equal(digest(bytes), file.sha256, 'ASSET_HASH');
    assert.equal(pinned.files[id as keyof typeof pinned.files], file.sha256, 'LOCK_FILE_HASH');
  }
}

export async function runValidation() {
  await validateAssets();
  const checks: string[] = ['manifest-schema', 'lock-schema', 'asset-hashes-and-lock'];
  const unknown = {...structuredClone(manifest), unknownCommand: true};
  assert.equal(checkManifest(unknown), false);
  checks.push('reject-unknown-fields');
  const incompatible = structuredClone(manifest);
  incompatible.entries[0].character!.actions[0].rigVersion = '9.0.0';
  assert.throws(() => validateSemantics(incompatible), /ACTION_VERSION_INCOMPATIBLE/);
  checks.push('reject-incompatible-action');
  const cycle = structuredClone(manifest);
  cycle.entries[0].character!.rig.bones[0].parentId = 'forearm';
  assert.throws(() => validateSemantics(cycle), /BONE_CYCLE/);
  checks.push('reject-bone-cycle');
  const view = structuredClone(manifest);
  view.entries[0].character!.views[0].layerIds = ['missing'];
  assert.throws(() => validateSemantics(view), /VIEW_LAYER_REFERENCE/);
  checks.push('reject-missing-view-layer');
  const art = structuredClone(manifest);
  art.entries[0].character!.artworkStatus = 'art-approved';
  assert.throws(() => validateSemantics(art), /ART_VIEWS_REQUIRED/);
  checks.push('technical-fixture-cannot-pass-art-review');
  const frameChecks = [];
  for (const fixture of fixtures) {
    const expected = Array.from({length: fixture.durationInFrames}, (_, frame) => evaluate(fixture, frame));
    const order = expected.map((_, frame) => frame).sort((a,b) => ((a * 73) % 127) - ((b * 73) % 127));
    for (const frame of [...order, ...[...order].reverse()]) {
      assert.deepEqual(evaluate(fixture, frame), expected[frame]);
    }
    const maximumError = Math.max(...expected.map((state) => state.contactError));
    assert.ok(maximumError < 1e-9, 'ANCHOR_CONTACT');
    frameChecks.push({profile:fixture.profile, frames: expected.length, evaluationComparisons:order.length * 2, maximumContactError:maximumError});
  }
  const report = {status:'passed', checks, frameChecks, assetSchemaStatus:'experimental', formalArtStatus:'pending-reference-and-artwork'};
  await mkdir('artifacts/p0', {recursive:true});
  await writeFile('artifacts/p0/core-validation.json', JSON.stringify(report,null,2)+'\n');
  return report;
}

if (process.argv[1]?.endsWith('validate.ts')) {
  console.log(JSON.stringify(await runValidation(), null, 2));
}
