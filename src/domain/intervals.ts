import { toRatio, type Interval } from '../core/tuning';

/** Parse a user-entered interval string into an Interval; fall back if invalid. */
export function parseInterval(str: string, fallback: Interval): Interval {
  if(!str){ return fallback; }
  const s = str.trim();
  // EDO step pattern: n\N -> n steps of N-EDO => n*(1200/N)c
  const edoMatch = s.match(/^([+-]?[0-9]+)\\\s*([0-9]+)$/);
  if(edoMatch){
    const n = Number(edoMatch[1]);
    const N = Number(edoMatch[2]);
    if(isFinite(n) && isFinite(N) && N>0){
      const cents = (n * 1200) / N;
      return { kind:'cents', cents };
    }
  }
  // cents pattern: number ending with c
  const centsMatch = s.match(/^([+-]?[0-9]+(?:\.[0-9]+)?)c$/i);
  if(centsMatch){ const v = Number(centsMatch[1]); if(isFinite(v)) return { kind:'cents', cents: v }; }
  // ratio pattern: n/d
  const ratioMatch = s.match(/^([0-9]+)\s*\/\s*([0-9]+)$/);
  if(ratioMatch){ try { return { kind:'ratio', ratio: toRatio(BigInt(ratioMatch[1]), BigInt(ratioMatch[2])) }; } catch{/*ignore*/} }
  // plain number treat as cents
  const num = Number(s);
  if(isFinite(num)) return { kind:'cents', cents: num };
  return fallback;
}

/** Convert Interval to display string (ratio n/d or cents with 3 decimals). */
export function intervalToDisplay(i: Interval): string {
  if(i.kind==='ratio') return `${i.ratio.n}/${i.ratio.d}`;
  return i.cents.toFixed(3)+'c';
}

/** Convert any Interval into cents numeric value. */
export function intervalToCents(i: Interval): number {
  if(i.kind==='ratio') return 1200 * (Math.log(Number(i.ratio.n)) - Math.log(Number(i.ratio.d))) / Math.log(2);
  return i.cents;
}
