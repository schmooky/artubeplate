// The intro stories' cards: the showcase game's own symbol art (its raw-assets), so a page looks
// like a game's and not like a wireframe. Not a story: the shell only loads `*.story.ts`.

import type { IntroSlide } from '@artubeplate/core/scenes';
import wild from '../../../../packages/create-artubeplate/template/raw-assets/game{m}/symbols{tps}/sym-W.png?url';
import scatter from '../../../../packages/create-artubeplate/template/raw-assets/game{m}/symbols{tps}/sym-S.png?url';
import cat from '../../../../packages/create-artubeplate/template/raw-assets/game{m}/symbols{tps}/sym-H1.png?url';
import ankh from '../../../../packages/create-artubeplate/template/raw-assets/game{m}/symbols{tps}/sym-M1.png?url';
import crook from '../../../../packages/create-artubeplate/template/raw-assets/game{m}/symbols{tps}/sym-M2.png?url';

const SLIDES: IntroSlide[] = [
  { title: 'Wild multipliers', text: 'The Wild lands on reels 2 to 5 and stands in for every paying symbol. Each one carries ×2 or ×3.', image: wild },
  { title: 'Free spins', text: '3, 4 or 5 Paw Scatters award 8, 12 or 16 free spins. Wilds stick until the feature ends.', image: scatter },
  { title: 'Win up to 5,000×', text: 'Buy the free spins for **100×** the bet, or play every round at 1.5× for better feature odds.', badge: '5,000×' },
  { title: 'Sacred cat', text: 'The top symbol pays 50× the bet for five on a line.', image: cat },
  { title: 'Ankh respins', text: 'Two Ankhs hold and the other reels spin again, once.', image: ankh },
  { title: 'Crook collect', text: 'A Crook on reel 5 collects every coin on the board.', image: crook },
];

/** The first `count` showcase cards (1 to 6). */
export const showcaseSlides = (count = 3): IntroSlide[] => SLIDES.slice(0, Math.max(1, Math.min(SLIDES.length, Math.round(count))));
