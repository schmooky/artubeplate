// A game with a compiled theme, as the module `artubeplate:theme` hands it over: the object alone.
import { createArtubeGame } from '../../../src/index';
import type { CompiledTheme } from '../../../src/theme/index';

const theme: CompiledTheme = { bar: { color: { accent: '#dcfa43' } }, hud: {}, menu: {}, intro: {}, announcer: {}, loader: {}, splash: {}, transition: {}, typography: {}, css: { '--ap-accent': '#dcfa43' }, fonts: { faces: [], glyphs: '', styles: [] }, silkText: { $silk: 2 } };

void createArtubeGame({
  config: { title: 'Tree-shake fixture' },
  theme,
  interpretBook: (book) => book,
  mountView: () => ({}),
}).start();
