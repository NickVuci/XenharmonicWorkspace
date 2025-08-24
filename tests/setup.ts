// Vitest global setup for DOM & canvas mocks
import { beforeAll } from 'vitest';

// Provide minimal window size
Object.defineProperty(window, 'devicePixelRatio', { value: 1, writable: false });

// Basic 2D context mock capturing draw calls for assertions
class MockCtx2D implements Partial<CanvasRenderingContext2D> {
  calls: Array<{ fn:string; args:any[] }>=[];
  fillStyle: any;
  strokeStyle: any;
  lineWidth: any;
  font: string = '';
  textAlign: CanvasTextAlign = 'center';
  textBaseline: CanvasTextBaseline = 'alphabetic';
  beginPath(){ this.calls.push({ fn:'beginPath', args:[] }); }
  arc(x:number,y:number,r:number,s:number,e:number){ this.calls.push({ fn:'arc', args:[x,y,r,s,e] }); }
  fill(){ this.calls.push({ fn:'fill', args:[] }); }
  stroke(){ this.calls.push({ fn:'stroke', args:[] }); }
  clearRect(x:number,y:number,w:number,h:number){ this.calls.push({ fn:'clearRect', args:[x,y,w,h] }); }
  fillRect(x:number,y:number,w:number,h:number){ this.calls.push({ fn:'fillRect', args:[x,y,w,h] }); }
  moveTo(x:number,y:number){ this.calls.push({ fn:'moveTo', args:[x,y] }); }
  lineTo(x:number,y:number){ this.calls.push({ fn:'lineTo', args:[x,y] }); }
  strokeText(text:string,x:number,y:number){ this.calls.push({ fn:'strokeText', args:[text,x,y] }); }
  fillText(text:string,x:number,y:number){ this.calls.push({ fn:'fillText', args:[text,x,y] }); }
  measureText(text:string){ return { width: text.length * 6 } as TextMetrics; }
}

// Patch canvas to return mock context
beforeAll(()=>{
  (HTMLCanvasElement.prototype as any).getContext = function(kind:string){
    if(kind==='2d'){
      if(!this.__ctx) this.__ctx = new MockCtx2D();
      return this.__ctx;
    }
    return null;
  };
  // Simple PointerEvent polyfill using MouseEvent if not present
  if(typeof (globalThis as any).PointerEvent === 'undefined'){
    class PEvent extends MouseEvent { constructor(type:string, init:any){ super(type, init); } }
    ;(globalThis as any).PointerEvent = PEvent as any;
  }
});

export function getDrawCalls(canvas: HTMLCanvasElement){
  return (canvas as any).__ctx?.calls as Array<{ fn:string; args:any[] }>; 
}
