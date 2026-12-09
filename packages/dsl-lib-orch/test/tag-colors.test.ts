import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TAG_HUES } from '../src/tag-hue.js';

/*
 * The tags a user adds to a job are drawn as dsl-ui Badges whose colour is one of its named hues (see src/tag-hue.ts),
 * which the theme defines as a tint and an ink per theme (`--color-hue-<name>-bg` and `--color-hue-<name>-text`). These
 * tests read those tokens the way the browser will (light scope, dark scope) and check the contrast, so a palette edit
 * of dsl-ui, or a hue added to TAG_HUES, cannot make the tags unreadable.
 *
 * The job TYPE pill (below) is not a user tag: its classes come from JobCard's TYPE_COLORS.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '..');
const read = (p: string): string => fs.readFileSync(p, 'utf8');

const jobCardSource = read(path.join(pkg, 'src/components/JobCard.tsx'));

interface Target { name: string; css: string; tailwind: string; dark: string }
const TARGETS: Target[] = [
  { name: 'dsl-lib-orch', css: path.join(pkg, 'src/styles/orchestrator.css'), tailwind: path.join(pkg, 'tailwind.config.ts'), dark: '.dark, [data-theme="dark"]' },
];

/** The declarations of the first rule whose selector is exactly `selector`. */
function scope(css: string, selector: string): Map<string, string> {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|[;}])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(withoutComments);
  if (m === null) {
    throw new Error(`No "${selector} { ... }" rule found: update test/tag-colors.test.ts to the scopes the stylesheet uses.`);
  }
  const vars = new Map<string, string>();
  for (const d of m[1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    vars.set(d[1]!, d[2]!.trim());
  }
  return vars;
}

/** `'tag-cron': 'var(--color-tag-cron)'` entries of a tailwind config, by colour name. */
function tailwindColors(file: string): Map<string, string> {
  const colors = new Map<string, string>();
  for (const m of read(file).matchAll(/'(tag-[\w-]+)'\s*:\s*'var\((--[\w-]+)\)'/g)) {
    colors.set(m[1]!, m[2]!);
  }
  return colors;
}

type Rgb = [number, number, number];

/** `#rrggbb`, or `rgb(r g b / a)` laid over `under` (a tint that is translucent sits on whatever surface is behind it). */
function rgbOf(value: string, under: Rgb | null): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex !== null) {
    return [0, 2, 4].map(i => parseInt(hex[1]!.slice(i, i + 2), 16)) as Rgb;
  }
  const fn = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(value);
  if (fn === null) {
    throw new Error(`"${value}" is neither #rrggbb nor rgb(r g b / a): the tokens must be one of the two so their contrast can be checked.`);
  }
  const alpha = fn[4] === undefined ? 1 : Number(fn[4]);
  if (alpha < 1 && under === null) {
    throw new Error(`"${value}" is translucent: say which surface it is drawn on.`);
  }
  return [1, 2, 3].map((i) => Math.round(Number(fn[i]) * alpha + (under?.[i - 1] ?? 0) * (1 - alpha))) as Rgb;
}

function luminance(rgb: Rgb): number {
  const lin = rgb.map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** dsl-ui's theme.css, which neither stylesheet of ours owns. */
const dslTheme = (dark: boolean): Map<string, string> => scope(
  read(path.resolve(pkg, '../../node_modules/@wadeck-app/dsl-ui/src/theme.css')),
  dark ? ".dark,\n[data-theme='dark']" : ":root,\n.light,\n[data-theme='light']",
);

describe('tag pill colours', () => {
  it('there are six hues, all different', () => {
    expect(TAG_HUES).toHaveLength(6);
    expect(new Set(TAG_HUES).size).toBe(6);
  });

  for (const theme of ['light', 'dark'] as const) {
    const tokens = dslTheme(theme === 'dark');
    // The card the pill is drawn on: the tint of the dark theme is translucent.
    const surface = (): Rgb => rgbOf(tokens.get('--color-surface')!, null);
    for (const hue of TAG_HUES) {
      it(`${hue}: the text has a contrast of at least 4.5 on its tint in the ${theme} theme`, () => {
        const bg = tokens.get(`--color-hue-${hue}-bg`);
        const fg = tokens.get(`--color-hue-${hue}-text`);
        expect(bg, `--color-hue-${hue}-bg is not defined in the ${theme} scope of dsl-ui's theme.css`).toBeDefined();
        expect(fg, `--color-hue-${hue}-text is not defined in the ${theme} scope of dsl-ui's theme.css`).toBeDefined();
        expect(contrast(rgbOf(fg!, null), rgbOf(bg!, surface()))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});


/*
 * The job TYPE pill (cron / startup / once / manual) is not a user tag: its classes come from JobCard's
 * TYPE_COLORS. In the dark theme the `once` pill was #1f2937 on a #1e293b card (invisible) and `manual`
 * (dsl-ui's muted tokens) had 4.0:1 text. Each type must have readable text (4.5:1) and a pill that stands
 * out from every surface it is drawn on (1.3:1), in both themes.
 */
describe('job type pill colours', () => {
  const MIN_TEXT = 4.5;
  const MIN_PILL = 1.3;
  const TYPES = ['cron', 'startup', 'once', 'manual'] as const;

  const typeColors = ((): Record<string, string> => {
    const m = /export const TYPE_COLORS[^=]*=\s*\{([^}]*)\}/.exec(jobCardSource);
    if (m === null) {
      throw new Error('JobCard.tsx no longer exports "TYPE_COLORS = {...}": update the type pill test to where the classes live now.');
    }
    return Object.fromEntries([...m[1]!.matchAll(/(\w+):\s*'([^']+)'/g)].map(x => [x[1]!, x[2]!]));
  })();

  /** Every surface a type pill is drawn on: job card, table rows and job page (bg). */
  const surfaces = (dark: boolean): Array<{ place: string; bg: string }> => {
    const dsl = dslTheme(dark);
    return [
      { place: 'job card', bg: dsl.get('--color-surface')! },
      { place: 'page background', bg: dsl.get('--color-bg')! },
    ];
  };

  it('TYPE_COLORS has the four job types', () => {
    expect(Object.keys(typeColors).sort()).toEqual([...TYPES].sort());
  });

  for (const target of TARGETS) {
    describe(`${target.name} type pills`, () => {
      const colors = tailwindColors(target.tailwind);
      const css = read(target.css);
      for (const theme of ['light', 'dark'] as const) {
        const dark = theme === 'dark';
        const own = scope(css, dark ? target.dark : ':root');
        // A colour name is one of ours (tag-*) or one of dsl-ui's generic tokens (muted, muted-bg...).
        const resolve = (name: string): string => {
          const token = colors.get(name) ?? `--color-${name}`;
          const value = own.get(token) ?? dslTheme(dark).get(token);
          if (value === undefined) {
            throw new Error(`${token} (class colour "${name}") is defined neither in ${target.css} nor in dsl-ui's theme.css, ${theme} scope.`);
          }
          return value;
        };
        for (const type of TYPES) {
          const classes = typeColors[type] ?? '';
          const bgName = /(?:^|\s)bg-(\S+)/.exec(classes)?.[1] ?? '';
          const textName = /(?:^|\s)text-(\S+)/.exec(classes)?.[1] ?? '';
          it(`${type}: text has a contrast of at least ${MIN_TEXT} on its pill in the ${theme} theme`, () => {
            expect(bgName, `no bg-* class in TYPE_COLORS.${type}`).not.toBe('');
            expect(textName, `no text-* class in TYPE_COLORS.${type}`).not.toBe('');
            expect(contrast(rgbOf(resolve(textName), null), rgbOf(resolve(bgName), null))).toBeGreaterThanOrEqual(MIN_TEXT);
          });
          for (const { place, bg } of surfaces(dark)) {
            it(`${type}: the pill stands out by at least ${MIN_PILL} from the ${place} in the ${theme} theme`, () => {
              const pill = resolve(bgName);
              expect(contrast(rgbOf(pill, null), rgbOf(bg, null)), `${pill} on ${bg}`).toBeGreaterThanOrEqual(MIN_PILL);
            });
          }
        }
      }
    });
  }
});
