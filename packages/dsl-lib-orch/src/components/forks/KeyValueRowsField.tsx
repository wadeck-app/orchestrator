import React from 'react';
import { ButtonAction, FieldText, HorizontalStack, IconButton, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { reportAuthoringMistake } from './reportAuthoringMistake.js';

/**
 * @dsl-view-candidate status: ready-to-propose
 *
 * @fork
 * @upstream FieldKeyValueList
 * @lacks a labelled, growing list of two-box rows (a key and a value) each with its own named remove button and an add button; FieldTags holds one string per entry, KeyValueList only displays pairs
 * @considered FieldTags, KeyValueList, DataTable, FieldText, FieldWrapper
 */
export interface KeyValueRow {
	key: string;
	value: string;
}

export interface KeyValueRowsFieldProps {
	/** Names the group and heads it. */
	label: string;
	/** One muted line under the label. */
	description?: string;
	rows: KeyValueRow[];
	onChange: (rows: KeyValueRow[]) => void;
	/** Accessible name of every key box (the box has no visible label: the group has). */
	keyLabel: string;
	/** Accessible name of every value box. */
	valueLabel: string;
	keyPlaceholder: string;
	valuePlaceholder: string;
	/** Input type of the key box. @default 'text' */
	keyType?: 'text' | 'number';
	/** The name of the remove button of a row, from its 1-based position. */
	removeLabel: (position: number) => string;
	addLabel: string;
	/** Locks every box and both kinds of button. @default false */
	disabled?: boolean;
}

// Key box, value box, remove button: the key stays narrow, the value takes the room left.
const COLUMNS = [{ min: 7, max: 9 }, { min: 8, max: 1, unit: 'fr' as const }, { min: 2, max: 2 }];

const NO_ROWS: KeyValueRow[] = [];

const textOf = (v: unknown): string => (typeof v === 'string' ? v : '');

function checkProps(props: KeyValueRowsFieldProps): void {
	const { label, keyLabel, valueLabel, addLabel, removeLabel, rows, onChange } = props;
	if (!label) {
		reportAuthoringMistake('KeyValueRowsField: `label` is empty, so the group has no name. Pass the name of what the rows hold.');
	}
	if (!keyLabel || !valueLabel) {
		reportAuthoringMistake(`KeyValueRowsField "${label}": \`keyLabel\` and \`valueLabel\` name the two boxes of every row for a screen reader (they have no visible label); one of them is empty.`);
	}
	if (!addLabel) {
		reportAuthoringMistake(`KeyValueRowsField "${label}": \`addLabel\` is empty, so the add button has no name.`);
	}
	if (typeof removeLabel !== 'function') {
		reportAuthoringMistake(`KeyValueRowsField "${label}": \`removeLabel\` must be a function from the 1-based position of a row to the name of its remove button, for example n => \`Remove row \${n}\`. Using "Remove row N".`);
	}
	if (!Array.isArray(rows)) {
		reportAuthoringMistake(`KeyValueRowsField "${label}": \`rows\` must be an array of { key, value }, got ${rows === null ? 'null' : typeof rows}. Showing no row.`);
	}
	if (typeof onChange !== 'function') {
		reportAuthoringMistake(`KeyValueRowsField "${label}": \`onChange\` is not a function, so no edit can be kept.`);
	}
}

/**
 * Rows of a key and a value, with add and remove; the row state is the caller's (controlled). Every row is announced by the
 * accessible names of its boxes (`keyLabel`, `valueLabel`) and its remove button (`removeLabel(position)`); with no row only
 * the add button shows. Empty keys and duplicate keys are kept as typed: validating them is the caller's.
 */
export function KeyValueRowsField(props: KeyValueRowsFieldProps): React.ReactElement {
	const { label, description, keyLabel, valueLabel, keyPlaceholder, valuePlaceholder, keyType = 'text', addLabel, disabled = false } = props;
	checkProps(props);
	const rows = Array.isArray(props.rows) ? props.rows : NO_ROWS;
	const emit = (next: KeyValueRow[]): void => {
		if (typeof props.onChange === 'function') {
			props.onChange(next);
		}
	};
	const removeName = (position: number): string => (typeof props.removeLabel === 'function' ? props.removeLabel(position) : `Remove row ${position}`);
	const patch = (index: number, change: Partial<KeyValueRow>): void => emit(rows.map((row, i) => (i === index ? { key: textOf(row?.key), value: textOf(row?.value), ...change } : row)));
	return (
		<VerticalStack gap="gap-2" ariaLabel={label}>
			<Text weight="medium" text={label} />
			{description !== undefined && <Text tone="muted" size="xs" text={description} />}
			{rows.map((row, index) => (
				// The rows have no identity of their own, so the position is the key.
				<HorizontalStack key={index} columns={COLUMNS} gap="gap-2" align="items-center">
					<FieldText label={keyLabel} hideLabel size="sm" type={keyType} placeholder={keyPlaceholder} value={textOf(row?.key)} disabled={disabled} onChange={n => patch(index, { key: n })} />
					<FieldText label={valueLabel} hideLabel size="sm" placeholder={valuePlaceholder} value={textOf(row?.value)} disabled={disabled} onChange={n => patch(index, { value: n })} />
					<IconButton icon="x" aria-label={removeName(index + 1)} size="icon-sm" disabled={disabled} onClick={() => emit(rows.filter((_, i) => i !== index))} />
				</HorizontalStack>
			))}
			<HorizontalStack justify="justify-start">
				<ButtonAction label={addLabel} variant="link" icon="plus" disabled={disabled} onClick={() => emit([...rows, { key: '', value: '' }])} />
			</HorizontalStack>
		</VerticalStack>
	);
}
