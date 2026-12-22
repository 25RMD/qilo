/** The five worlds. Every number here is a protocol parameter or a figure from results/results.json. */
export interface World {
  id: 'falcon512' | 'mldsa44' | 'wots16' | 'wots256' | 'xmss';
  word: string; name: string; line: string; made: string;
  sig: number; pk: number; tx: number; cu: number | null;
  wall: string; floor: string; big: string; ink: string; on: string;
  obj: string[]; body: string; lcd: string; lcdInk: string;
}
export const WORLDS: World[] = [
  { id: 'falcon512', word: 'FALCON', name: 'Falcon-512', line: 'The lightest lattice signature on the scale.',
    made: '512 feathers, one for each coefficient in a Falcon-512 polynomial.',
    sig: 666, pk: 897, tx: 1782, cu: 615195,
    wall: '#ffa51f', floor: '#f58204', big: '#ffc766', ink: '#2b1300', on: '#fff6e6',
    obj: ['#fffaf0', '#ffd089', '#ff6a1a', '#e23a00'], body: '#fff4e0', lcd: '#2b1300', lcdInk: '#ffc766' },
  { id: 'mldsa44', word: 'LATTICE', name: 'ML-DSA-44', line: 'The NIST standard, in a single transaction.',
    made: 'A crystal on a 4 by 4 grid, the module shape behind ML-DSA-44.',
    sig: 2420, pk: 1312, tx: 3951, cu: 1315094,
    wall: '#9fd0fb', floor: '#6fb0f0', big: '#d2e9fe', ink: '#04224a', on: '#f2f9ff',
    obj: ['#ffffff', '#2f7df0', '#0a3fae', '#bfe2ff'], body: '#f4faff', lcd: '#04224a', lcdInk: '#a9d6ff' },
  { id: 'wots16', word: 'CHAIN', name: 'Winternitz 16', line: 'The quickest verification on the scale.',
    made: '67 hash chains of 16 links, lit where a real signature stops.',
    sig: 2144, pk: 32, tx: 2391, cu: 65190,
    wall: '#8fdcae', floor: '#55bd84', big: '#c8f3d7', ink: '#03301c', on: '#f0fff5',
    obj: ['#f3fff7', '#0c8a50', '#d9ff3d', '#04512e'], body: '#f1fff6', lcd: '#03301c', lcdInk: '#d9ff3d' },
  { id: 'wots256', word: 'STRAND', name: 'Winternitz 256', line: 'Half the bytes, wound into longer strands.',
    made: '34 strands of 256 beads, one bead for every hash step.',
    sig: 1088, pk: 32, tx: 1335, cu: 557894,
    wall: '#ffa9c8', floor: '#f2719f', big: '#ffd3e3', ink: '#42031f', on: '#fff1f6',
    obj: ['#fff4f8', '#ff2f6e', '#a5003f', '#ffc2d6'], body: '#fff2f7', lcd: '#42031f', lcdInk: '#ffb3cd' },
  { id: 'xmss', word: 'TREE', name: 'XMSS', line: 'One small key, 1,024 signatures.',
    made: 'A hash tree ten levels tall with 1,024 leaves, one per signature.',
    sig: 2500, pk: 68, tx: 2783, cu: 421539,
    wall: '#17305c', floor: '#0e2146', big: '#28497f', ink: '#f3f7ff', on: '#0e2146',
    obj: ['#ffe45c', '#ffb020', '#ffffff', '#86a8e8'], body: '#e9f0ff', lcd: '#0a1730', lcdInk: '#ffe45c' },
];
export const TX_LIMIT = 4096;
export const LEGACY_LIMIT = 1232;
export const CU_CAP = 1400000;
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
