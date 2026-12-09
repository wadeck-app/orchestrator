import React from 'react';
import { ButtonAction, FieldText, HorizontalStack, IconButton, Text, VerticalStack } from '@wadeck-app/dsl-ui';

/**
 * @fork
 * @upstream FieldKeyValueList
 * @lacks a labelled, growing list of two-box rows (a key and a value) each with its own named remove button and an add button; FieldTags holds one string per entry
 * @considered FieldTags, DataTable, FieldText, FieldWrapper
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
}

// Key box, value box, remove button: the key stays narrow, the value takes the room left.
const COLUMNS = [{ min: 7, max: 9 }, { min: 8, max: 1, unit: 'fr' as const }, { min: 2, max: 2 }];

/** Rows of a key and a value, with add and remove; the row state is the caller's. */
export function KeyValueRowsField({
  label, description, rows, onChange, keyLabel, valueLabel, keyPlaceholder, valuePlaceholder, keyType = 'text', removeLabel, addLabel,
}: KeyValueRowsFieldProps): React.ReactElement {
  const patch = (index: number, change: Partial<KeyValueRow>): void => onChange(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  return (
    <VerticalStack gap="gap-2" ariaLabel={label}>
      <Text weight="medium" text={label} />
      {description !== undefined && <Text tone="muted" size="xs" text={description} />}
      {rows.map((row, index) => (
        // The rows have no identity of their own, so the position is the key.
        <HorizontalStack key={index} columns={COLUMNS} gap="gap-2" align="items-center">
          <FieldText label={keyLabel} hideLabel size="sm" type={keyType} placeholder={keyPlaceholder} value={row.key} onChange={v => patch(index, { key: v })} />
          <FieldText label={valueLabel} hideLabel size="sm" placeholder={valuePlaceholder} value={row.value} onChange={v => patch(index, { value: v })} />
          <IconButton icon="X" aria-label={removeLabel(index + 1)} size="icon-sm" onClick={() => onChange(rows.filter((_, i) => i !== index))} />
        </HorizontalStack>
      ))}
      <HorizontalStack justify="justify-start">
        <ButtonAction label={addLabel} variant="link" icon="Plus" onClick={() => onChange([...rows, { key: '', value: '' }])} />
      </HorizontalStack>
    </VerticalStack>
  );
}
