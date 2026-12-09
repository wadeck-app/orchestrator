/*
 * dsl-ui draws every tooltip as its Tooltip (never the native `title`): the trigger carries
 * `aria-describedby` and points at an sr-only `role="tooltip"` node. That node is what a reader gets
 * from hovering or focusing the trigger, so tests read it the same way.
 */

/** The tooltip text of the element, or of its closest ancestor that has one; null when none. */
export function tooltipOf(el: Element): string | null {
  const trigger = el.closest('[aria-describedby]');
  const id = trigger?.getAttribute('aria-describedby');
  if (!trigger || !id) {
    return null;
  }
  return trigger.ownerDocument.getElementById(id)?.textContent ?? null;
}

/** The element that carries the tooltip with exactly this text, or null. */
export function queryByTooltip(root: ParentNode, text: string): Element | null {
  const tip = [...root.querySelectorAll('[role="tooltip"]')].find(t => t.textContent === text);
  if (!tip) {
    return null;
  }
  return tip.ownerDocument.querySelector(`[aria-describedby~="${tip.id}"]`);
}
