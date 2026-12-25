// The intro stories' cards: the showcase game's own symbols, drawn the way the game draws them
// (lib/showcase-art), so a page looks like a game's and not like a wireframe. Not a story: the
// shell only loads `*.story.ts`.

import type { IntroSlide } from '@artubeplate/core/scenes';
import { symbolArt } from '../../lib/showcase-art';

export { showcaseFont } from '../../lib/showcase-art';

const slides = (): IntroSlide[] => [
  { title: 'Frames turn Wild', text: 'A framed symbol that wins stays on the board as a Wild for the next cascade.', image: symbolArt('W') },
  { title: 'Free spins', text: '4, 5 or 6 Scatters award 10, 12 or 14 free spins. The trail pays x2, x4, x6, x10.', image: symbolArt('S') },
  { title: 'Win up to 5,000×', text: 'Buy the free spins for **75×** the bet.', badge: '5,000×' },
  { title: 'Ampersand', text: 'The top symbol pays 5× the bet for each way across six reels.', image: symbolArt('H1') },
  { title: 'Cascades', text: 'Wins leave and the board refills. Each cascade pays more: x1, x2, x3, x5.', image: symbolArt('H3') },
  { title: '15,625 ways', text: 'A symbol wins on three or more reels from the left, in any position.', image: symbolArt('H4') },
];

/** The first `count` showcase cards (1 to 6). Wait for `showcaseFont` before the first call. */
export const showcaseSlides = (count = 3): IntroSlide[] => slides().slice(0, Math.max(1, Math.min(6, Math.round(count))));
