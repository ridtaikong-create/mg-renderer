export class RendererError extends Error {
  constructor(public code:string,public path:string,message:string) {
    super(message);
    this.name='RendererError';
  }
  toJSON() { return {code:this.code,path:this.path,message:this.message}; }
}
export function requireCondition(condition:unknown,code:string,path:string,message:string): asserts condition {
  if (!condition) throw new RendererError(code,path,message);
}
