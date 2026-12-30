// Builds every numbered mahjong deal and plays it to a win. Run it after adding a layout:
//   npm run check-deals tower
import { ATTEMPTS, dealWithAnswer, isWon, replay } from '../src/games/mahjong/engine.ts';
import { LAYOUTS, type LayoutName } from '../src/games/mahjong/layouts.ts';
import { MAX_DEAL } from '../src/games/shared/cards.ts';

const names = process.argv.slice(2);
for (const name of (names.length ? names : Object.keys(LAYOUTS)) as LayoutName[]) {
  let most = 0, tries = 0;
  for (let n = 1; n <= MAX_DEAL; n++) {
    const { pos, answer, attempt } = dealWithAnswer(n, name);
    const end = replay(pos, answer);
    if (!end || !isWon(end)) throw new Error(`${name} deal ${n} can't be won`);
    most = Math.max(most, attempt);
    tries += attempt;
  }
  console.log(`${name}: all ${MAX_DEAL} deals can be won. Average tries ${(tries / MAX_DEAL).toFixed(2)}, most ${most} of ${ATTEMPTS}.`);
}
