import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { devWarnOnce } from './devWarn.js';

const describeType = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? String(v) : typeof v);

export interface ThresholdValueProps {
	/** What to show: text already formatted, or a number (shown through `format`). Nothing ('', null, undefined) shows a hyphen. */
	value?: string | number | null;
	/** Turns a numeric `value` into text. Default: the number as it is. A function that throws or returns non-text warns once and the plain number is shown. */
	format?: (n: number) => string;
	/** The value that is allowed: a number `value` strictly above it is exceeded. Null or absent: no limit, nothing to compare. Needs a number `value` (see `exceeded` for text). */
	limit?: number | null;
	/** The caller's own verdict, for a text `value` or a rule other than "above the limit". When set, it wins over the comparison with `limit`. */
	exceeded?: boolean;
	/** The words a screen reader gets in front of an exceeded value ("over limit: 97%"), so the state is never carried by colour alone. Default "over limit". */
	label?: string;
	/** Native tooltip, an optional extra to explain the verdict (where the limit comes from). Not reachable by keyboard or touch: everything needed to understand the verdict is already in the text read out. */
	title?: string;
}

const DEFAULT_LABEL = 'over limit';
const NO_VALUE = '-';

/** The number as text through the caller's `format`; the plain number, with one warning, when `format` cannot be used. */
function formatNumber(n: number, format: unknown): string {
	if (format === undefined) {
		return String(n);
	}
	if (typeof format !== 'function') {
		devWarnOnce(() => `ThresholdValue: format must be a function, received ${describeType(format)}; showing the plain number.`);
		return String(n);
	}
	try {
		const text: unknown = format(n);
		if (typeof text === 'string' && text.trim() !== '') {
			return text;
		}
		devWarnOnce(() => `ThresholdValue: format must return non-empty text, returned ${text === '' ? 'an empty string' : typeof text === 'string' ? 'blank text' : describeType(text)}; showing the plain number.`);
	} catch (error) {
		devWarnOnce(() => `ThresholdValue: format threw (${String(error)}); showing the plain number.`);
	}
	return String(n);
}

/**
 * @dsl-view-candidate status: incubating
 *
 * A figure that is flagged when it goes over a limit, for table cells and key-value lists. The flag is never colour alone:
 * a warning icon (hidden from assistive technology) and the words of `label` (read by it, hidden on screen) go with the
 * warning colour and the heavier weight. A value within the limit is shown in the muted colour with no marker. The limit is
 * read out too ("over limit: 97% (limit 50%)"): `title` is only an optional extra, a tooltip is not reachable by keyboard or touch.
 *
 * @registryCategory atomic
 * @registryTags threshold value limit exceeded warning figure
 */
export function ThresholdValue({ value, format, limit, exceeded, label, title }: ThresholdValueProps): React.ReactElement {
	let shown = NO_VALUE;
	let numeric: number | null = null;
	let hasValue = false;

	if (typeof value === 'number' && Number.isFinite(value)) {
		hasValue = true;
		numeric = value;
		shown = formatNumber(value, format);
	} else if (typeof value === 'string') {
		hasValue = value !== '';
		shown = hasValue ? value : NO_VALUE;
	} else if (value != null) {
		devWarnOnce(() => `ThresholdValue: value must be text or a finite number, received ${describeType(value)}; showing a hyphen.`);
	}

	let over = false;
	if (hasValue) {
		const limitOk = typeof limit === 'number' && Number.isFinite(limit);
		if (limit != null && !limitOk) {
			devWarnOnce(() => `ThresholdValue: limit must be a finite number, received ${describeType(limit)}; it is ignored.`);
		}
		if (exceeded !== undefined && typeof exceeded !== 'boolean') {
			devWarnOnce(() => `ThresholdValue: exceeded must be true or false, received ${describeType(exceeded)}; it is ignored.`);
		}
		if (typeof exceeded === 'boolean') {
			over = exceeded;
		} else if (limitOk && numeric !== null) {
			over = numeric > limit;
		} else if (limitOk) {
			devWarnOnce('ThresholdValue: a limit cannot be compared with a text value; pass the number as value, or the verdict as exceeded.');
		}
	}

	let marker = DEFAULT_LABEL;
	if (label !== undefined) {
		if (typeof label === 'string' && label !== '') {
			marker = label;
		} else {
			devWarnOnce(() => `ThresholdValue: label must be non-empty text, received ${typeof label === 'string' ? 'an empty string' : describeType(label)}; using "${DEFAULT_LABEL}".`);
		}
	}

	// Spoken after the value so the verdict is understood without the tooltip: "over limit: 97% (limit 50%)".
	const limitText = over && typeof limit === 'number' && Number.isFinite(limit) ? formatNumber(limit, format) : null;

	let tooltip: string | undefined;
	if (typeof title === 'string') {
		tooltip = title;
	} else if (title !== undefined) {
		devWarnOnce(() => `ThresholdValue: title must be text, received ${describeType(title)}; it is ignored.`);
	}

	return (
		<span className={over ? 'inline-flex items-center gap-1 text-warning-text font-medium' : 'text-muted'} title={tooltip}>
			{over && <AlertTriangle size={12} aria-hidden="true" />}
			{over && <span className="sr-only">{marker}: </span>}
			{shown}
		{limitText !== null && <span className="sr-only"> (limit {limitText})</span>}
		</span>
	);
}
