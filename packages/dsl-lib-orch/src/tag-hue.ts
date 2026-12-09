/**
 * The hue of a tag pill: one of dsl-ui's six named Badge hues, chosen by a hash of the tag name so the same tag has the same
 * colour on every card and after every reload.
 *
 * The order is the slot order the tags have always had (index 0 was the indigo slot, 1 sky, 2 emerald, 3 amber, 4 pink, 5 violet): a tag
 * keeps its place in the palette, only the colour of the place changed to the nearest hue of the design system.
 */
export const TAG_HUES = ['blue', 'cyan', 'green', 'yellow', 'red', 'purple'] as const;

export type TagHue = typeof TAG_HUES[number];

export function tagHue(name: string): TagHue {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return TAG_HUES[h % TAG_HUES.length]!;
}
