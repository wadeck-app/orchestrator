import React from 'react';
import { CalendarClock, Clock, Hand, Power, type LucideIcon } from 'lucide-react';
import type { Job } from '../types.js';

/**
 * Renderings of a job card's TYPE (cron / startup / once / manual) and free TAGS, side by side.
 *
 * Baseline draws both as identical pills in one row, so a reader cannot tell a type from a tag. Each other variant
 * separates them differently; they are switched at run time by the A/B dock (JobCardGrid registers the test).
 * Each variant puts the type and the tags in different containers: `data-job-type` and `data-job-tags`.
 * A card without tags renders no tags container at all, in every variant, so it never gets taller.
 */
export type JobCardVariant = 'baseline' | 'meta-line' | 'outlined' | 'stripe' | 'dot-labels' | 'ribbon';

export const JOB_CARD_AB_ID = 'job-card-type-vs-tags';

// @formatter:off
export const JOB_CARD_VARIANT_OPTIONS: Record<JobCardVariant, { label: string; hint: string }> = {
  'baseline':   { label: 'Baseline',   hint: 'Current: type and tags are identical pills in the header row.' },
  'meta-line':  { label: 'Meta line',  hint: 'Type as icon + small caps in a quiet line; tags as coloured pills in their own row (Linear, GitHub).' },
  'outlined':   { label: 'Outlined',   hint: 'Type as an outlined badge beside the toggle; tags as filled pills in their own row (Jira).' },
  'stripe':     { label: 'Edge stripe', hint: 'Type as a coloured left edge plus icon and name; tags as chips under the title (Trello, Notion).' },
  'dot-labels': { label: 'Dot labels', hint: 'Type as a pill in the header; tags as dot-prefixed text labels, collapsed with +k (Linear labels).' },
  'ribbon':     { label: 'Ribbon',     hint: 'Type as a corner tag at the top right; tags as one muted #hashtag line (Docker Hub, npm).' },
};

const TYPE_ICON: Record<Job['type'], LucideIcon> = {
  cron:    Clock,
  startup: Power,
  once:    CalendarClock,
  manual:  Hand,
};

// Text colour of each type, without the pill background.
const TYPE_TEXT: Record<Job['type'], string> = {
  cron:    'text-tag-cron',
  startup: 'text-tag-startup',
  once:    'text-tag-once',
  manual:  'text-tag-manual',
};

// Fully written classes so Tailwind's scanner finds them.
const TYPE_STRIPE: Record<Job['type'], string> = {
  cron:    'border-l-4 border-l-tag-cron',
  startup: 'border-l-4 border-l-tag-startup',
  once:    'border-l-4 border-l-tag-once',
  manual:  'border-l-4 border-l-tag-manual',
};
// @formatter:on

/** Tags shown by the dot-labels variant before the `+k` counter: 3 short names fit one line of a three-column card. */
export const DOT_LABELS_VISIBLE = 3;

/** What JobCard owns and the variants borrow, passed in so this file never imports JobCard (the cycle) nor duplicates its palette. */
export interface JobCardStyle {
  typeColors: Record<Job['type'], string>;
  badgeBase: string;
  tagColor: (name: string) => { bg: string; text: string };
}

export interface JobCardParts {
  /** Extra classes of the card element. */
  cardCls: string;
  /** Absolutely positioned decoration, first child of the card. */
  overlay: React.ReactNode;
  /** After the job label, in the header's left group. */
  inline: React.ReactNode;
  /** Before the EnableToggle, in the header's right group; null leaves the header's right side untouched. */
  trailing: React.ReactNode;
  /** The header's left group never wraps: the checkbox stays on the title's row and the title truncates instead. */
  nowrap: boolean;
  /** Extra classes of the header's right group (forces the group to exist). */
  rightCls: string;
  /** A row between the header and the description. Null when nothing is shown. */
  meta: React.ReactNode;
  /** The tags row between the header and the description. Null when the job has no tags. */
  tags: React.ReactNode;
}

const ROW_CLS = '-mt-1 mb-2 min-w-0';

function TypeGlyph({ type, size = 12 }: { type: Job['type']; size?: number }): React.ReactElement {
  const Icon = TYPE_ICON[type];
  return <Icon size={size} aria-hidden="true" data-job-type-icon={type} className="shrink-0" />;
}

function FilledPills({ tags, style }: { tags: string[]; style: JobCardStyle }): React.ReactElement {
  return (
    <div data-job-tags className={`${ROW_CLS} flex flex-wrap gap-1`}>
      {tags.map(tag => {
        const { bg, text } = style.tagColor(tag);
        return <span key={tag} className={`${style.badgeBase} ${bg} ${text}`}>{tag}</span>;
      })}
    </div>
  );
}

function DotLabels({ tags, style }: { tags: string[]; style: JobCardStyle }): React.ReactElement {
  const shown = tags.slice(0, DOT_LABELS_VISIBLE);
  const hidden = tags.length - shown.length;
  return (
    // One line, never wrapping: the card keeps its height however many tags there are. The full list is the native title.
    <div data-job-tags className={`${ROW_CLS} flex items-center gap-3 overflow-hidden whitespace-nowrap text-xs text-muted`} title={tags.join(', ')}>
      {shown.map(tag => (
        <span key={tag} className="inline-flex items-center gap-1 min-w-0">
          <span aria-hidden="true" className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 bg-current ${style.tagColor(tag).text}`} />
          <span className="truncate">{tag}</span>
        </span>
      ))}
      {hidden > 0 && <span data-job-tags-more className="shrink-0" title={tags.join(', ')}>+{hidden}</span>}
    </div>
  );
}

function Hashtags({ tags }: { tags: string[] }): React.ReactElement {
  const all = tags.map(t => `#${t}`).join(' ');
  return (
    <p data-job-tags className={`${ROW_CLS} text-xs text-muted truncate`} title={all}>
      {all}
    </p>
  );
}

export function jobCardParts(requested: JobCardVariant, job: Job, style: JobCardStyle): JobCardParts {
  // A DSL page can pass any string: say which values exist, then draw the reference card instead of crashing the grid.
  const known = Object.keys(JOB_CARD_VARIANT_OPTIONS);
  const variant: JobCardVariant = known.includes(requested) ? requested : 'baseline';
  if (variant !== requested) {
    console.error(`JobCard: unknown variant "${String(requested)}", drawing "baseline". Known variants: ${known.join(', ')}.`);
  }
  const tags = job.tags ?? [];
  const hasTags = tags.length > 0;
  const none: JobCardParts = { cardCls: '', overlay: null, inline: null, trailing: null, nowrap: variant !== 'baseline', rightCls: '', meta: null, tags: null };
  const typeColors = style.typeColors[job.type];

  switch (variant) {
    case 'baseline':
      return {
        ...none,
        inline: (
          <>
            <span className={`${style.badgeBase} ${typeColors}`}>{job.type}</span>
            {tags.map(tag => {
              const { bg, text } = style.tagColor(tag);
              return <span key={tag} className={`${style.badgeBase} ${bg} ${text}`}>{tag}</span>;
            })}
          </>
        ),
      };

    case 'meta-line':
      return {
        ...none,
        meta: (
          <p data-job-type={job.type} title={`Job type: ${job.type}`} className={`${ROW_CLS} flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted`}>
            <TypeGlyph type={job.type} />
            <span>{job.type}</span>
          </p>
        ),
        tags: hasTags ? <FilledPills tags={tags} style={style} /> : null,
      };

    case 'outlined':
      return {
        ...none,
        nowrap: true,
        trailing: (
          // border-current: the outline has the text colour of the type, so it needs no colour of its own.
          <span data-job-type={job.type} title={`Job type: ${job.type}`} className={`${style.badgeBase} border border-current bg-transparent ${TYPE_TEXT[job.type]}`}>
            {job.type}
          </span>
        ),
        tags: hasTags ? <FilledPills tags={tags} style={style} /> : null,
      };

    case 'stripe':
      return {
        ...none,
        cardCls: TYPE_STRIPE[job.type],
        // The stripe is colour only; the icon and the name carry the same meaning for a reader who cannot tell the colours apart.
        inline: (
          <span data-job-type={job.type} title={`Job type: ${job.type}`} className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${TYPE_TEXT[job.type]}`}>
            <TypeGlyph type={job.type} />
            <span>{job.type}</span>
          </span>
        ),
        tags: hasTags ? <FilledPills tags={tags} style={style} /> : null,
      };

    case 'dot-labels':
      return {
        ...none,
        inline: <span data-job-type={job.type} className={`${style.badgeBase} ${typeColors}`}>{job.type}</span>,
        tags: hasTags ? <DotLabels tags={tags} style={style} /> : null,
      };

    case 'ribbon':
      return {
        ...none,
        cardCls: 'relative',
        // The toggle sits 4px lower so the ribbon (16px, flush with the top padding) does not touch it; the title row is taller, so the header keeps its height.
        rightCls: 'mt-1',
        // Hangs from the top border inside the card's 16px top padding (12px line + 2 x 2px), so the toggle below it is not covered.
        overlay: (
          <span data-job-type={job.type} title={`Job type: ${job.type}`} className={`absolute top-0 right-4 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-b text-xs leading-none font-medium ${typeColors}`}>
            <TypeGlyph type={job.type} size={10} />
            <span>{job.type}</span>
          </span>
        ),
        tags: hasTags ? <Hashtags tags={tags} /> : null,
      };
  }
}
