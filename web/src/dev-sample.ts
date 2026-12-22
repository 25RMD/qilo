// DEV ONLY (?sample=1). Placeholder compute numbers so the UI can be exercised before a real run.
// These are NOT measurements and the page says so loudly. Excluded from production builds.
import type { Results } from '@bench/types.ts';

export function makeSample(dry: Results): Results {
  const fake: Record<string, number> = { falcon512: 600_000, mldsa44: 1_100_000, wots16: 60_000, wots256: 430_000, xmss: 200_000 };
  const out: Results = structuredClone(dry);
  out.dryRun = false;
  out.cluster = 'SYNTHETIC SAMPLE';
  out.notes = ['SYNTHETIC SAMPLE: compute units are placeholders, not measurements.'];
  for (const s of out.schemes)
    for (const st of s.strategies) {
      if (!st.totals) continue;
      st.status = 'ok';
      const net = fake[s.id]!;
      st.verify = { totalCu: net + 450, baselineCu: 450, netCu: net, cuLimit: Math.min(1_400_000, Math.ceil((net + 450) * 1.05)) };
      const v = st.txs.find((t) => t.role === 'verify');
      if (v) {
        v.computeUnits = net + 450;
        v.cuLimit = st.verify.cuLimit;
      }
    }
  return out;
}
