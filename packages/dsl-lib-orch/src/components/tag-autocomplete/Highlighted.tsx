import React from 'react';

/** `text` with the matched characters in bold. */
export function Highlighted({ text, matched }: { text: string; matched: readonly number[] }): React.ReactElement {
  const hit = new Set(matched);
  return (
    <span>
      {Array.from(text).map((ch, i) => (hit.has(i) ? <strong key={i} className="font-semibold text-primary">{ch}</strong> : <React.Fragment key={i}>{ch}</React.Fragment>))}
    </span>
  );
}
