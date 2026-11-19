import { Cpu, PenLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { useHtrModel } from '@/lib/htrQueries';

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** Which handwriting recogniser is deployed, whether its service is up, and what it measured — never a claimed number. */
export function HtrModelCard({ showDatasetLink = true }: { showDatasetLink?: boolean }) {
  const q = useHtrModel();
  if (q.isPending || q.isError) return null;
  const { engine, service, card, fastCard, verifiedLines } = q.data;
  const main = card?.evaluation[0];
  const more = card?.evaluation.slice(1) ?? [];
  const cascade = Boolean(fastCard && service.model?.startsWith('cascade['));
  return (
    <Card className="mb-6 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Cpu className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-fg">Handwriting recogniser</p>
            <p className="truncate font-mono text-xs text-fg-muted" title={card?.version ?? service.model ?? undefined}>
              {engine === 'htr' ? (card?.version ?? service.model ?? 'no model deployed') : 'Vision-LLM baseline engine (not the GradeWise model)'}
            </p>
            {card && (
              <p className="mt-1 text-xs text-fg-subtle">
                Fine-tuned from {card.baseModel} on {card.trainedOn}
              </p>
            )}
            {cascade && fastCard && (
              <p className="mt-1 text-xs text-fg-subtle">
                Two-model cascade: <span className="font-mono">{fastCard.version}</span> reads every line; lines it is unsure of are re-read by the
                model above, and the more confident reading is kept.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={service.online ? 'ok' : 'danger'}>{service.online ? 'Service online' : 'Service offline'}</Badge>
          <Badge tone={card?.calibrated || service.calibrated ? 'ok' : 'warn'}>{card?.calibrated || service.calibrated ? 'Confidence calibrated' : 'Confidence uncalibrated'}</Badge>
        </div>
      </div>
      {main && (
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-fg-subtle">Character error rate</dt>
            <dd className="text-xl font-semibold tabular-nums text-fg">{pct(main.cer)}</dd>
            {main.cerCi95 && <dd className="text-xs text-fg-subtle tabular-nums">95% CI {pct(main.cerCi95[0])}–{pct(main.cerCi95[1])}</dd>}
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">Before fine-tuning</dt>
            <dd className="text-xl font-semibold tabular-nums text-fg-muted">{main.baselineCer !== null ? pct(main.baselineCer) : '—'}</dd>
            <dd className="text-xs text-fg-subtle">{main.baselineModel ?? ''}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">Word error rate</dt>
            <dd className="text-xl font-semibold tabular-nums text-fg">{pct(main.wer)}</dd>
            <dd className="text-xs text-fg-subtle">{main.baselineWer !== null ? `was ${pct(main.baselineWer)}` : ''}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">Measured on</dt>
            <dd className="text-sm font-medium text-fg">
              {main.dataset} {main.split !== 'all' && main.split}
            </dd>
            <dd className="text-xs text-fg-subtle tabular-nums">
              {main.lines.toLocaleString()} lines{card?.cpuSecondsPerLine ? ` · ${card.cpuSecondsPerLine.toFixed(2)} s/line CPU` : ''}
            </dd>
          </div>
        </dl>
      )}
      {more.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-xs text-fg-muted">
          {more.map((e) => (
            <li key={`${e.dataset}-${e.split}`}>
              <span className="font-medium text-fg">
                {e.dataset} {e.split !== 'all' && e.split}
              </span>{' '}
              ({e.lines.toLocaleString()} lines): CER {pct(e.cer)}, content CER {pct(e.contentCer)}
              {e.baselineCer !== null && ` · before fine-tuning ${pct(e.baselineCer)}`}
            </li>
          ))}
        </ul>
      )}
      {showDatasetLink && (
        <Link to="/handwriting" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">
          <PenLine className="size-4" aria-hidden />
          {verifiedLines.toLocaleString()} contributor lines verified so far. Open the handwriting dataset
        </Link>
      )}
    </Card>
  );
}
