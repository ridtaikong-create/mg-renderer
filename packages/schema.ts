import {Type, type Static, type TProperties} from '@sinclair/typebox';

const object = <T extends TProperties>(properties: T) => Type.Object(properties, {additionalProperties:false});
const id = Type.String({minLength:1});
const version = Type.String({pattern:'^[0-9]+\\.[0-9]+\\.[0-9]+$'});
const frame = Type.Integer({minimum:0});
const positive = Type.Number({exclusiveMinimum:0});
export const PointSchema = object({x:Type.Number(), y:Type.Number()});
export const TransformSchema = object({position:PointSchema, scale:PointSchema, rotation:Type.Number(), pivot:PointSchema});
const range = object({from:frame,to:frame});
const anchor = object({id, boneId:Type.Union([id,Type.Null()]), position:PointSchema, rotation:Type.Number()});
const bone = object({id,parentId:Type.Union([id,Type.Null()]),length:Type.Union([positive,Type.Null()]),transform:TransformSchema});
const keyframe = object({frame,value:Type.Number(),easing:Type.Union([Type.Literal('linear'),Type.Literal('step')])});
const file = object({
  path:Type.String({pattern:'^(?!/)(?!.*\\.\\.)(?!.*\\\\).+$'}),
  mime:Type.Union([Type.Literal('image/svg+xml'),Type.Literal('image/png'),Type.Literal('font/otf')]),
  bytes:Type.Integer({minimum:1}),sha256:Type.String({pattern:'^[a-f0-9]{64}$'}),
  width:Type.Optional(positive),height:Type.Optional(positive),
});
const layer = object({
  id,fileId:id,boneId:Type.Union([id,Type.Null()]),transform:TransformSchema,zIndex:Type.Integer(),
  width:positive,height:positive,
  sourceRect:Type.Optional(object({x:Type.Number({minimum:0}),y:Type.Number({minimum:0}),width:positive,height:positive})),
});
const action = object({
  id,rigId:id,rigVersion:version,fps:Type.Integer({minimum:1}),durationFrames:Type.Integer({minimum:1}),
  tracks:Type.Array(object({boneId:id,keyframes:Type.Array(keyframe,{minItems:1})}),{minItems:1}),
});
const entry = object({
  id,type:Type.Union([Type.Literal('character'),Type.Literal('prop'),Type.Literal('image'),Type.Literal('font')]),
  width:positive,height:positive,rig:object({id,version}),bones:Type.Array(bone),
  layers:Type.Array(layer),anchors:Type.Array(anchor),
  views:Type.Array(object({id,layerIds:Type.Array(id,{minItems:1}),mirrorAllowed:Type.Boolean()})),
  actions:Type.Array(action),
  artwork:object({status:Type.Union([Type.Literal('technical-fixture'),Type.Literal('unreviewed'),Type.Literal('approved')]),evidence:Type.Array(id)}),
});
export const ManifestSchema = object({
  formatVersion:Type.Literal('1.0.0'),packageId:id,version,
  coordinates:object({unit:Type.Literal('design-pixel'),xDirection:Type.Literal('right'),yDirection:Type.Literal('down'),positiveRotation:Type.Literal('clockwise')}),
  files:Type.Record(id,file),entries:Type.Array(entry,{minItems:1}),license:id,attribution:id,
});
export const LockSchema = object({
  formatVersion:Type.Literal('1.0.0'),packages:Type.Array(object({
    packageId:id,version,manifestSha256:Type.String({pattern:'^[a-f0-9]{64}$'}),
    files:Type.Record(id,Type.String({pattern:'^[a-f0-9]{64}$'})),
  }),{minItems:1}),
});
const state = object({
  view:Type.Optional(id),
  pose:Type.Optional(Type.Record(id,object({rotation:Type.Number()}))),
});
const common = {
  id,parentId:Type.Union([id,Type.Null()]),space:Type.Union([Type.Literal('world'),Type.Literal('screen')]),
  lifetime:range,transform:TransformSchema,zIndex:Type.Integer(),opacity:Type.Number({minimum:0,maximum:1}),visible:Type.Boolean(),
  anchors:Type.Array(anchor),state,
};
const sceneObject = Type.Union([
  object({...common,type:Type.Literal('group'),props:object({})}),
  object({...common,type:Type.Literal('rect'),props:object({width:positive,height:positive,fill:id,radius:Type.Number({minimum:0})})}),
  object({...common,type:Type.Literal('asset'),props:object({packageId:id,entryId:id})}),
  object({...common,type:Type.Literal('text'),props:object({text:id,fontFile:id,fontPackage:id,fontSize:positive,fill:id,maxWidth:positive,align:Type.Union([Type.Literal('start'),Type.Literal('middle'),Type.Literal('end')])})}),
]);
const target = object({kind:Type.Union([Type.Literal('object'),Type.Literal('camera')]),id,path:Type.String({pattern:'^/'})});
export const DirectorSchema = object({
  protocolVersion:Type.Literal('1.0.0'),projectId:id,
  composition:object({width:Type.Integer({minimum:1}),height:Type.Integer({minimum:1}),fps:Type.Integer({minimum:1,maximum:120}),durationFrames:Type.Integer({minimum:1}),background:id,
    safeArea:object({left:frame,right:frame,top:frame,bottom:frame})}),
  objects:Type.Array(sceneObject,{minItems:1}),
  tracks:Type.Array(object({id,target,keyframes:Type.Array(keyframe,{minItems:1})})),
  events:Type.Array(object({id,frame,objectId:id,path:Type.Literal('/state/view'),value:id})),
  actions:Type.Array(object({id,objectId:id,actionId:id,from:frame,to:frame})),
  bindings:Type.Array(object({id,kind:Type.Literal('attach'),source:object({objectId:id,anchor:id}),target:object({objectId:id,anchor:id}),from:frame,to:frame,entry:Type.Literal('snap'),offset:TransformSchema})),
  cameras:Type.Array(object({id,center:PointSchema,zoom:positive,rotation:Type.Number()}),{minItems:1}),
  shots:Type.Array(object({id,from:frame,to:frame,cameraId:id}),{minItems:1}),
});
export type Transform = Static<typeof TransformSchema>;
export type Point = Static<typeof PointSchema>;
export type Manifest = Static<typeof ManifestSchema>;
export type AssetEntry = Manifest['entries'][number];
export type AssetLock = Static<typeof LockSchema>;
export type DirectorDocument = Static<typeof DirectorSchema>;
export type SceneObject = DirectorDocument['objects'][number];
export type Track = DirectorDocument['tracks'][number];
export type Keyframe = Track['keyframes'][number];
export const schemas = {
  'assets/v1/manifest.schema.json':ManifestSchema,
  'assets/v1/lock.schema.json':LockSchema,
  'director/v1/project.schema.json':DirectorSchema,
};
