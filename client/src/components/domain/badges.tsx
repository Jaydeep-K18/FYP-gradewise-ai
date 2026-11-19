import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleX,
  Clock,
  LoaderCircle,
  Pencil,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';
import type { CriterionVerdict, DecisionStatus, ReviewLevel, SubmissionStatus } from '@gradewise/shared';
import { Badge } from '@/components/ui/Badge';
import type { BadgeTone } from '@/components/ui/Badge';
import { DECISION_LABELS, LEVEL_LABELS, STATUS_LABELS } from '@/lib/format';

const icon = 'size-3.5';

export function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const label = STATUS_LABELS[status];
  switch (status) {
    case 'uploaded':
    case 'queued':
      return <Badge icon={<Clock className={icon} aria-hidden />}>{label}</Badge>;
    case 'extracting':
    case 'grading':
      return (
        <Badge tone="accent" icon={<LoaderCircle className={`${icon} animate-spin`} aria-hidden />}>
          {label}
        </Badge>
      );
    case 'needs_review':
      return (
        <Badge tone="warn" icon={<ShieldAlert className={icon} aria-hidden />}>
          {label}
        </Badge>
      );
    case 'finalized':
      return (
        <Badge tone="ok" icon={<CircleCheck className={icon} aria-hidden />}>
          {label}
        </Badge>
      );
    case 'failed':
      return (
        <Badge tone="danger" icon={<CircleX className={icon} aria-hidden />}>
          {label}
        </Badge>
      );
  }
}

const LEVEL_TONE: Record<ReviewLevel, BadgeTone> = {
  required: 'danger',
  recommended: 'warn',
  routine: 'neutral',
};

export function levelIcon(level: ReviewLevel, className = icon) {
  if (level === 'required') return <ShieldAlert className={className} aria-hidden />;
  if (level === 'recommended') return <TriangleAlert className={className} aria-hidden />;
  return <CircleCheck className={className} aria-hidden />;
}

export function ReviewLevelBadge({ level }: { level: ReviewLevel }) {
  return (
    <Badge tone={LEVEL_TONE[level]} icon={levelIcon(level)}>
      {LEVEL_LABELS[level]}
    </Badge>
  );
}

export function DecisionBadge({ status }: { status: DecisionStatus }) {
  const label = DECISION_LABELS[status];
  switch (status) {
    case 'pending':
      return <Badge icon={<CircleDashed className={icon} aria-hidden />}>{label}</Badge>;
    case 'approved':
      return (
        <Badge tone="ok" icon={<CircleCheck className={icon} aria-hidden />}>
          {label}
        </Badge>
      );
    case 'edited':
      return (
        <Badge tone="accent" icon={<Pencil className={icon} aria-hidden />}>
          {label}
        </Badge>
      );
    case 'rejected':
      return (
        <Badge tone="danger" icon={<Ban className={icon} aria-hidden />}>
          {label}
        </Badge>
      );
  }
}

const VERDICTS: Record<CriterionVerdict, { label: string; tone: BadgeTone }> = {
  met: { label: 'Met', tone: 'ok' },
  partially_met: { label: 'Partly met', tone: 'warn' },
  not_met: { label: 'Not met', tone: 'danger' },
  cannot_determine: { label: 'Cannot judge', tone: 'neutral' },
};

export function VerdictBadge({ verdict }: { verdict: CriterionVerdict }) {
  const v = VERDICTS[verdict];
  return (
    <Badge
      tone={v.tone}
      icon={
        verdict === 'cannot_determine' ? (
          <CircleHelp className={icon} aria-hidden />
        ) : verdict === 'met' ? (
          <CircleCheck className={icon} aria-hidden />
        ) : verdict === 'not_met' ? (
          <CircleX className={icon} aria-hidden />
        ) : (
          <CircleDashed className={icon} aria-hidden />
        )
      }
    >
      {v.label}
    </Badge>
  );
}

export function MockBadge() {
  return (
    <Badge tone="warn" icon={<TriangleAlert className={icon} aria-hidden />}>
      Mock data
    </Badge>
  );
}
