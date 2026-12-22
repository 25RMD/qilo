import './shell.ts';
import { SUPPORT } from './config.ts';

if (SUPPORT.mint) {
  document.getElementById('mint')!.textContent = SUPPORT.mint;
  if (SUPPORT.pumpUrl) { const a = document.getElementById('pump') as HTMLAnchorElement; a.href = SUPPORT.pumpUrl; a.textContent = 'View on pump.fun'; }
}
