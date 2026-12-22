"""Prints the measured results as a compact table: python scripts/summary.py"""
import json, pathlib
r = json.load(open(pathlib.Path(__file__).parent.parent / 'results' / 'results.json'))
print(r['cluster'], r['solanaCore'], r['generatedAt'])
for s in r['schemes']:
    p = s['program']
    print(f"\n{s['id']}: program {p['sizeBytes']} B, range {s.get('cuRange')}")
    for x in s['strategies']:
        v = next((t for t in x['txs'] if t['role'] == 'verify'), None)
        if x['status'] == 'ok':
            print(f"  {x['id']:14} {v['sizeBytes']:5} B  net {x['verify']['netCu']:>7} CU  fee {x['totals']['perVerify']['baseFeeLamports']:>6}  tx {x['totals']['perVerify']['transactions']}")
        else:
            print(f"  {x['id']:14} {x['status']}")
