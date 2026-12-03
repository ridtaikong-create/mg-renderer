import {mat2d, vec2} from 'gl-matrix';
import type {Point, Transform} from './schema.js';
export type Matrix = [number,number,number,number,number,number];
export const identity = (): Matrix => [1,0,0,1,0,0];
export const transformIdentity = (): Transform => ({position:{x:0,y:0},scale:{x:1,y:1},rotation:0,pivot:{x:0,y:0}});
export const multiply = (a:Matrix,b:Matrix): Matrix => Array.from(mat2d.multiply(mat2d.create(),a,b)) as Matrix;
export function inverse(matrix: Matrix): Matrix {
  const result = mat2d.invert(mat2d.create(),matrix);
  if (!result) throw new Error('TRANSFORM_SINGULAR');
  return Array.from(result) as Matrix;
}
export function matrix(transform: Transform): Matrix {
  const result = mat2d.create();
  mat2d.translate(result,result,[transform.position.x,transform.position.y]);
  mat2d.rotate(result,result,transform.rotation*Math.PI/180);
  mat2d.scale(result,result,[transform.scale.x,transform.scale.y]);
  mat2d.translate(result,result,[-transform.pivot.x,-transform.pivot.y]);
  return Array.from(result) as Matrix;
}
export function point(matrix:Matrix,value:Point): Point {
  const result = vec2.transformMat2d(vec2.create(),[value.x,value.y],matrix);
  return {x:result[0],y:result[1]};
}
