import { it } from 'vitest';
import { batchOf } from './batch.ts';
import { conformanceFiles, conformanceModules, moduleKeyOf } from './tree.ts';
it('probe', async () => {
  batchOf(conformanceModules, ['13-modules-and-packages/01-modules/adl']).diagnostics('13-modules-and-packages/01-modules/adl');
  let c = 0, cn = 0, w = 0, wn = 0, t = 0, tn = 0;
  for (const ch of [...new Set(conformanceFiles.map((f) => f.chapter))]) {
    const of = (k: string) => conformanceFiles.filter((f) => f.chapter === ch && f.kind === k).map((f) => moduleKeyOf(f.name));
    let s = performance.now(); const ck = of('checked'); const b = batchOf(conformanceModules, ck); for (const k of ck) b.diagnostics(k); c += performance.now() - s; cn += ck.length;
    s = performance.now(); const wk = of('whole'); const bw = batchOf(conformanceModules, wk); for (const k of wk) await bw.observe(k); w += performance.now() - s; wn += wk.length;
    s = performance.now(); const sk = of('suite'); if (sk.length) { const r = await batchOf(conformanceModules, sk).tests(); tn += [...r.values()].flat().length; } t += performance.now() - s;
  }
  console.log(`checked ${cn} files ${(c / cn).toFixed(1)} ms each; whole ${wn} programs ${(w / wn).toFixed(1)} ms each; suite tests ${tn} ${(t / tn).toFixed(1)} ms each`);
}, 600000);
