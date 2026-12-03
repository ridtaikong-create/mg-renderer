import landscape from '../fixtures/p0-landscape.json';
import portrait from '../fixtures/p0-portrait.json';
import manifest from '../public/test-art/manifest.json';

export type Fixture = typeof landscape;
export type Point = {x: number; y: number};
export const fixtures: Fixture[] = [landscape, portrait];
export const assetManifest = manifest;
export const character = manifest.entries.find((entry) => entry.type === 'character')!.character!;

export function evaluate(fixture: Fixture, frame: number) {
  if (!Number.isInteger(frame) || frame < 0 || frame >= fixture.durationInFrames) {
    throw new Error(`Invalid absolute frame ${frame}`);
  }
  const phase = frame / (fixture.durationInFrames - 1);
  const target = {
    x: fixture.target.x + fixture.target.amplitudeX * Math.sin(phase * Math.PI * 2),
    y: fixture.target.y + fixture.target.amplitudeY * Math.cos(phase * Math.PI * 2),
  };
  const [upper, lower] = character.rig.bones.map((bone) => bone.length);
  const dx = target.x - fixture.shoulder.x;
  const dy = target.y - fixture.shoulder.y;
  const distance = Math.hypot(dx, dy);
  if (distance > upper + lower || distance < Math.abs(upper - lower)) {
    throw new Error(`IK target unreachable at frame ${frame}`);
  }
  const alpha = Math.atan2(dy, dx) - Math.acos(
    (upper * upper + distance * distance - lower * lower) / (2 * upper * distance),
  );
  const elbow = {
    x: fixture.shoulder.x + upper * Math.cos(alpha),
    y: fixture.shoulder.y + upper * Math.sin(alpha),
  };
  const beta = Math.atan2(target.y - elbow.y, target.x - elbow.x);
  const hand = {x: elbow.x + lower * Math.cos(beta), y: elbow.y + lower * Math.sin(beta)};
  const grip = character.anchors.find((anchor) => anchor.id === 'grip')!;
  const gripPoint = {
    x: elbow.x + grip.position.x * Math.cos(beta) - grip.position.y * Math.sin(beta),
    y: elbow.y + grip.position.x * Math.sin(beta) + grip.position.y * Math.cos(beta),
  };
  const shot = Math.floor(frame / 40);
  const center = shot === 2 ? gripPoint : {x: 500, y: 405};
  const zoom = fixture.cameraZooms[shot];
  const camera = {
    x: fixture.width / 2 - center.x * zoom,
    y: fixture.height / 2 - center.y * zoom,
    zoom,
  };
  const caption = fixture.captions.find((cue) => cue.from <= frame && frame < cue.to)!;
  return {
    frame, phase, shoulder: fixture.shoulder, elbow, hand,
    phone: gripPoint, contactError: Math.hypot(hand.x - gripPoint.x, hand.y - gripPoint.y),
    camera, shot, caption: caption.text,
    svgProbeX: fixture.safeArea.left + 160 * phase,
    lottieLocalFrame: frame,
  };
}

export function screenPoint(point: Point, camera: ReturnType<typeof evaluate>['camera']): Point {
  return {x: point.x * camera.zoom + camera.x, y: point.y * camera.zoom + camera.y};
}
