import { describe, it, expect, beforeEach } from 'vitest';
import { mountLine } from '../src/renderers/line';
import { mountCircle } from '../src/renderers/circle';
import * as Bus from '../src/bus';
import { makeTone, makeCollection, attachRootsMeta } from './helpers';
import { getDrawCalls } from './setup';

declare global { interface Window { sustainPedal?: boolean; periodShift?: number; } }

function sampleSingleGen(){
  return attachRootsMeta(makeCollection([
    { id:'0', index:0, posCents:0, cents:0, freqHz:440 },
    makeTone('g1-1',1,100,1200),
    makeTone('g1-2',2,200,1200),
    makeTone('g1-3',3,300,1200),
  ]), { g1:0 });
}

function sampleMultiGen(){
  const t0 = { id:'0', index:0, posCents:0, cents:0, freqHz:440 };
  const t1 = makeTone('g1-1',1,120,1200);
  const t2 = makeTone('g2-0',0,0,1200);
  const t3 = makeTone('g2-2',2,240,1200);
  (t3 as any).mergedIds = ['g3-2'];
  return attachRootsMeta(makeCollection([t0,t1,t2,t3]), { g1:0, g2:0, g3:0 });
}

function mountBoth(){
  const lineCanvas = document.createElement('canvas');
  (lineCanvas as any).getBoundingClientRect = ()=> ({ left:0, top:0, width:800, height:500, right:800, bottom:500, x:0, y:0, toJSON(){} });
  const circleCanvas = document.createElement('canvas');
  (circleCanvas as any).getBoundingClientRect = ()=> ({ left:0, top:0, width:600, height:500, right:600, bottom:500, x:0, y:0, toJSON(){} });
  const unmountLine = mountLine(lineCanvas);
  const unmountCircle = mountCircle(circleCanvas);
  return { lineCanvas, circleCanvas, unmountLine, unmountCircle };
}

describe('renderers', ()=>{
  beforeEach(()=>{ window.sustainPedal=false; window.periodShift=0; });

  it('draws single-gen collection with unison + period', ()=>{
    const { lineCanvas, circleCanvas } = mountBoth();
  Bus.emit('scale/update', { coll: sampleSingleGen(), params: { periodCents:1200, generator:{ kind:'cents', cents:100 }, steps:3, refHz:440 } as any });
    const lineCalls = getDrawCalls(lineCanvas).filter(c=> c.fn==='arc');
    const circleCalls = getDrawCalls(circleCanvas).filter(c=> c.fn==='arc');
    expect(lineCalls.length).toBeGreaterThan(0);
    expect(circleCalls.length).toBeGreaterThan(0);
    // Expect at least unison + 3 tones + period arcs (some arcs used for halos etc) so > 5
    expect(lineCalls.length).toBeGreaterThan(5);
  });

  it('multi-gen shows merged label stacking (more arcs due to extra dot)', ()=>{
    const { lineCanvas } = mountBoth();
  Bus.emit('scale/update', { coll: sampleMultiGen(), params: { periodCents:1200, generator:{ kind:'cents', cents:120 }, steps:3, refHz:440 } as any });
    const arcs = getDrawCalls(lineCanvas).filter(c=> c.fn==='arc');
    expect(arcs.length).toBeGreaterThan(6);
  });

  it('noteOn/noteOff emitted via pointer simulation', ()=>{
    const { lineCanvas } = mountBoth();
  Bus.emit('scale/update', { coll: sampleSingleGen(), params: { periodCents:1200, generator:{ kind:'cents', cents:100 }, steps:3, refHz:440 } as any });
  const events: any[] = [];
  const off = Bus.on('tone/noteOn', (d)=> events.push({ type:'on', id:d.id }));
    // Simulate pointer by invoking handler chain: dispatch pointerdown at coordinate near first non-unison dot (pos 100c)
  // Match mountLine x computation: x = paddingX + (pos/period)*(width - paddingX*2)
  const paddingX = 24; const totalW = 800; const innerW = totalW - paddingX*2; const tonePos=100; const clientX = paddingX + (tonePos/1200)*innerW;
  const evt = new PointerEvent('pointerdown', { clientX, clientY: 250, button:0 });
    lineCanvas.dispatchEvent(evt);
  expect(events.find(e=> e.type==='on')).toBeTruthy();
  off();
  });
});
