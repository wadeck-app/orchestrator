import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { ButtonAction } from '../controls/ButtonAction.js';
import { ThemeScope } from '../layout/ThemeScope.js';
import { SearchBar } from '../table/SearchBar.js';
import { linkifyLine } from './linkifyLine.js';
import { LogPane, type LogPaneLine } from './LogPane.js';

const meta: Meta<typeof LogPane> = {
	title: 'Display/LogPane',
	component: LogPane,
	parameters: { layout: 'fullscreen' },
};
export default meta;
type Story = StoryObj<typeof LogPane>;

// One scope per story, none above it: a story that is dark must not sit inside a light scope as well.
const inLight = (Story: () => React.ReactElement) => (
	<ThemeScope theme="light" surface="page" className="p-4">
		<Story />
	</ThemeScope>
);
const inDark = (Story: () => React.ReactElement) => (
	<ThemeScope theme="dark" surface="page" className="p-4">
		<Story />
	</ThemeScope>
);

const LEVELS = ['INFO', 'INFO', 'INFO', 'WARN', 'ERROR'] as const;
const ESC = String.fromCharCode(27);

function sampleLine(i: number): string {
	const level = LEVELS[i % LEVELS.length];
	const colour = level === 'ERROR' ? '31' : level === 'WARN' ? '33' : '32';
	// Real tools colour their output: the pane strips the sequences by default.
	return `${ESC}[${colour}m${level}${ESC}[0m  step ${i + 1} of the build finished in ${(i * 37) % 900} ms`;
}

const SAMPLE: string[] = Array.from({ length: 60 }, (_, i) => sampleLine(i));

export const Default: Story = {
	decorators: [inLight],
	args: { lines: SAMPLE, ariaLabel: 'Build output', height: '20rem' },
};

export const Light: Story = {
	decorators: [inLight],
	args: { lines: SAMPLE, ariaLabel: 'Build output (light)', height: '16rem', search: true },
};

export const Dark: Story = {
	decorators: [inDark],
	args: { lines: SAMPLE, ariaLabel: 'Build output (dark)', height: '16rem', search: true },
};

function StreamingDemo() {
	const [lines, setLines] = useState<string[]>(() => SAMPLE.slice(0, 20));
	const [follow, setFollow] = useState(true);
	const [appending, setAppending] = useState(true);
	useEffect(() => {
		if (!appending) {
			return;
		}
		const id = setInterval(() => setLines(prev => [...prev, sampleLine(prev.length)]), 400);
		return () => clearInterval(id);
	}, [appending]);
	return (
		<div className="space-y-2">
			<p className="text-sm text-content">
				A line is appended every 400 ms. Scroll up to pause following, press Follow (or scroll back down) to resume. Follow is controlled here: {follow ? 'on' : 'off'}. {lines.length} lines held.
			</p>
			<div className="flex gap-2 text-sm text-content">
				<ButtonAction label={appending ? 'Stop appending' : 'Resume appending'} variant="secondary" onClick={() => setAppending(r => !r)} />
			</div>
			<LogPane lines={lines} follow={follow} onFollowChange={setFollow} height="18rem" maxLines={200} ariaLabel="Streaming output" />
		</div>
	);
}

export const Streaming: Story = {
	decorators: [inLight],
	render: () => <StreamingDemo />,
};

const SEARCHABLE: LogPaneLine[] = Array.from({ length: 80 }, (_, i) => ({ id: `s${i}`, text: i % 7 === 0 ? `request ${i} failed: Error (code ${i}) [retry?]` : `request ${i} ok` }));

export const Search: Story = {
	decorators: [inLight],
	args: { lines: SEARCHABLE, search: true, height: '20rem', ariaLabel: 'Requests', defaultFollow: false },
};

export const SearchFilterMode: Story = {
	decorators: [inLight],
	args: { lines: SEARCHABLE, search: true, searchMode: 'filter', height: '20rem', ariaLabel: 'Requests', defaultFollow: false },
};

// Built when the story renders, not in args: 20000 strings in the controls panel would freeze the page that edits them.
function HugeDemo() {
	const lines = useMemo(() => Array.from({ length: 20000 }, (_, i) => `line ${i + 1}`), []);
	return <LogPane lines={lines} maxLines={500} search height="20rem" ariaLabel="Huge output" />;
}

export const HugeInputKeepsTheNewest: Story = {
	decorators: [inLight],
	render: () => <HugeDemo />,
};

export const PrefixAndDetail: Story = {
	decorators: [inLight],
	args: {
		lines: SAMPLE.slice(0, 12),
		height: '20rem',
		renderLinePrefix: (_line, index) => <span className="tabular-nums">{String(index + 1).padStart(3, ' ')}</span>,
		renderLineDetail: (line, index) => (index % 3 === 0 ? <pre className="whitespace-pre-wrap text-xs">{`Line ${index + 1}\n${line.text.length} characters with the colour codes`}</pre> : null),
	},
};

export const FillHeight: Story = {
	decorators: [inLight],
	render: () => (
		// The offset is what is on the page besides the pane: here the padding of the scope (1rem each side) and the note above (2rem).
		<>
			<p className="mb-2 h-6 text-sm text-content">The pane takes the rest of the window: calc(100vh - 4rem).</p>
			<LogPane lines={SAMPLE} fillHeight fillOffset="4rem" search ariaLabel="Build output" />
		</>
	),
};

const LINKED: string[] = [
	'fetching https://example.com/releases/42?tab=files (took 120 ms)',
	'mirror: http://example.org/pub, then https://example.com/releases/43.',
	'not a link: javascript:alert(1)',
	'not a link either: file:///var/log/build.log',
	'plain step 5 finished',
];

export const LinkedUrls: Story = {
	decorators: [inLight],
	args: { lines: LINKED, search: true, renderLineText: linkifyLine, height: '14rem', ariaLabel: 'Build output with links', defaultFollow: false },
};

function ExternalSearchDemo() {
	const [query, setQuery] = useState('');
	const [active, setActive] = useState(0);
	const [count, setCount] = useState(0);
	const [follow, setFollow] = useState(false);
	const move = (delta: number): void => {
		if (count > 0) {
			setActive(i => (i + delta + count) % count);
		}
	};
	return (
		// The parent has a definite height and is a flex column: the pane (fillHeight "parent") takes what the toolbar leaves.
		<div className="flex h-96 flex-col gap-2 rounded border border-border p-2">
			<div className="flex flex-wrap items-center gap-2 text-sm text-content">
				<SearchBar
					value={query}
					onChange={value => {
						setQuery(value);
						setActive(0);
					}}
					debounceMs={0}
					size="sm"
					ariaLabel="Search the output"
					placeholder="Search"
					onKeyDown={e => {
						if (e.key === 'Enter') {
							e.preventDefault();
							move(e.shiftKey ? -1 : 1);
						}
					}}
				/>
				<ButtonAction label="Previous" variant="secondary" onClick={() => move(-1)} disabled={count === 0} />
				<ButtonAction label="Next" variant="secondary" onClick={() => move(1)} disabled={count === 0} />
				<span role="status">{query === '' ? '' : count === 0 ? 'no matches' : `${active + 1} of ${count}`}</span>
				<ButtonAction label={follow ? 'Stop following' : 'Follow'} variant="secondary" onClick={() => setFollow(f => !f)} />
			</div>
			<div className="min-h-0 flex-1">
				<LogPane
					lines={SEARCHABLE}
					ariaLabel="Requests"
					search="external"
					query={query}
					activeMatch={active}
					onActiveMatchChange={setActive}
					onMatchCountChange={setCount}
					showFollowToggle={false}
					follow={follow}
					onFollowChange={setFollow}
					variant="bare"
					fillHeight="parent"
					textClassName="text-xs"
					emptyText="Nothing logged yet."
				/>
			</div>
		</div>
	);
}

export const CallerOwnedToolbar: Story = {
	decorators: [inLight],
	render: () => <ExternalSearchDemo />,
};

export const BareInAFrame: Story = {
	decorators: [inLight],
	render: () => (
		<div className="h-48 overflow-hidden rounded-lg border-2 border-border bg-surface">
			<LogPane lines={SAMPLE.slice(0, 20)} variant="bare" fillHeight="parent" ariaLabel="Build output" />
		</div>
	),
};

export const EmptyText: Story = {
	decorators: [inLight],
	args: { lines: [], emptyText: 'Waiting for the first line of output.', height: '6rem', ariaLabel: 'Output' },
};
