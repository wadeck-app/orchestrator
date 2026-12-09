import React from 'react';
import { ArrowDown, CircleOff, Maximize2, Minimize2, Pause } from 'lucide-react';

/**
 * @fork
 * @upstream none
 * @lacks the glyphs of the log toolbar (arrow-down, pause, circle-off, maximize, minimize) in the icon name list of ChipButton, Badge and Icon, which has no arrow-down, pause, circle-off or maximize
 * @considered Icon, ChipButton, Badge
 */
export type LogGlyphName = 'arrow-down' | 'pause' | 'circle-off' | 'maximize' | 'minimize';

export interface LogGlyphProps {
  name: LogGlyphName;
}

const GLYPHS = {
  'arrow-down': ArrowDown,
  'pause': Pause,
  // CircleOff, not Square: an empty outline square at 12px reads as a broken image icon, not as "stopped".
  'circle-off': CircleOff,
  'maximize': Maximize2,
  'minimize': Minimize2,
} as const;

/** One decorative 12px glyph for the `icon` of a ChipButton. `data-glyph` names it for a test or a host. */
export function LogGlyph({ name }: LogGlyphProps): React.ReactElement {
  const Glyph = GLYPHS[name];
  return <Glyph size={12} aria-hidden="true" data-glyph={name} />;
}
