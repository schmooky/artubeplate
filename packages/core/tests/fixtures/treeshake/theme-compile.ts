// The theme compiler itself, as the storybook page uses it in a browser.
import { compileTheme } from '../../../src/theme/index';

(globalThis as Record<string, unknown>).__fixture = compileTheme;
