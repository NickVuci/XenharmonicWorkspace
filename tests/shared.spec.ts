import { describe, it, expect } from 'vitest';
import { computeLabel, buildGroups } from '../src/renderers/shared';
import { makeTone, makeCollection, attachRootsMeta } from './helpers';

describe('shared helpers', ()=>{
  it('computeLabel single-gen positive/negative', ()=>{
    const coll = attachRootsMeta(makeCollection([
      makeTone('g1-0',0,0,1200),
      makeTone('g1-1',1,100,1200),
      makeTone('g1-2',2,200,1200),
    ]), { g1:0 });
    expect(computeLabel(coll.tones[0] as any, { g1:0 }, false)).toBe('0');
    expect(computeLabel(coll.tones[1] as any, { g1:0 }, false)).toBe('+1');
  });

  it('computeLabel multi-gen includes generator number', ()=>{
    const coll = attachRootsMeta(makeCollection([
      makeTone('g1-0',0,0,1200),
      makeTone('g2-0',0,0,1200),
      makeTone('g2-3',3,300,1200),
    ]), { g1:0, g2:0 });
    expect(computeLabel(coll.tones[2] as any, { g1:0, g2:0 }, true)).toBe('2+3');
  });

  it('buildGroups merges overlapping tones and mergedIds', ()=>{
    const t1 = makeTone('g1-0',0,0,1200);
    const t2 = makeTone('g1-1',1,100,1200);
    (t2 as any).mergedIds = ['g2-1'];
    const coll = makeCollection([t1,t2]);
    const { groupIndex } = buildGroups(coll as any);
    expect(groupIndex.get('g1-0')?.idx).toBe(0);
    expect(groupIndex.get('g2-1')).toBeTruthy();
  });
});
