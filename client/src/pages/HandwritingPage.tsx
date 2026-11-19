import type { HtrStatusCounts, HtrWriterSummary } from '@gradewise/shared';
import { clsx } from 'clsx';
import { Database, FileStack, PenLine, RefreshCw, ShieldCheck, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { HtrModelCard } from '@/components/htr/HtrModelCard';
import { ErrorPanel, PageContainer, PageHeader, SectionTitle, StatCard } from '@/components/layout/common';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Field';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useCreateRelease, useHtrOverview, useImportHtr, useSetConsent } from '@/lib/htrQueries';
import { toast } from '@/lib/toastStore';

const total = (c: HtrStatusCounts) => c.pending + c.approved + c.rejected + c.unreadable;
const done = (c: HtrStatusCounts) => c.approved + c.rejected + c.unreadable;

/** Stacked bar: approved / unreadable / rejected / pending. */
function StatusBar({ counts }: { counts: HtrStatusCounts }) {
  const t = total(counts) || 1;
  const seg = (n: number, cls: string, label: string) =>
    n > 0 ? <div className={cls} style={{ width: `${(n / t) * 100}%` }} title={`${n} ${label}`} /> : null;
  return (
    <div
      className="flex h-2 w-full overflow-hidden rounded-full bg-sunken"
      role="img"
      aria-label={`${counts.approved} approved, ${counts.unreadable} unreadable, ${counts.rejected} rejected, ${counts.pending} to do`}
    >
      {seg(counts.approved, 'bg-ok', 'approved')}
      {seg(counts.unreadable, 'bg-warn', 'unreadable')}
      {seg(counts.rejected, 'bg-danger/70', 'rejected')}
    </div>
  );
}

function ConsentCell({ writer }: { writer: HtrWriterSummary }) {
  const setConsent = useSetConsent();
  const [note, setNote] = useState(writer.consent.note);
  const toggle = () =>
    setConsent.mutate(
      { writerId: writer.writerId, input: { recorded: !writer.consent.recorded, note } },
      { onError: (e) => toast.error('Could not update consent', errorMessage(e)) },
    );
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      {writer.consent.recorded ? (
        <Badge tone="ok">
          <ShieldCheck className="size-3.5" aria-hidden /> Consent recorded
        </Badge>
      ) : (
        <Badge tone="warn">
          <ShieldAlert className="size-3.5" aria-hidden /> No consent recorded
        </Badge>
      )}
      {!writer.consent.recorded && (
        <Input
          label="Consent note"
          hideLabel
          placeholder="e.g. signed form on file, 18 Nov"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          wrapperClassName="sm:w-56"
        />
      )}
      <Button size="sm" variant={writer.consent.recorded ? 'ghost' : 'secondary'} loading={setConsent.isPending} onClick={toggle}>
        {writer.consent.recorded ? 'Withdraw' : 'Record consent'}
      </Button>
      {writer.consent.recorded && writer.consent.recordedAt && (
        <span className="text-xs text-fg-subtle">
          by {writer.consent.recordedByName} · {formatDateTime(writer.consent.recordedAt)}
        </span>
      )}
    </div>
  );
}

export function HandwritingPage() {
  const overview = useHtrOverview();
  const importHtr = useImportHtr();
  const createRelease = useCreateRelease();
  const [releaseName, setReleaseName] = useState('');

  if (overview.isPending) return <PageSkeleton />;
  if (overview.isError) {
    return (
      <PageContainer>
        <ErrorPanel error={overview.error} onRetry={() => void overview.refetch()} />
      </PageContainer>
    );
  }
  const { writers, documents, totals, releases } = overview.data;
  const all = total(totals);

  const runImport = () =>
    importHtr.mutate(undefined, {
      onSuccess: (r) =>
        r.orphanedVerified > 0
          ? toast.info('Workspace loaded', `${r.lines} lines. ${r.orphanedVerified} verified lines no longer match the new segmentation and were kept.`)
          : toast.success('Workspace loaded', `${r.documents} documents, ${r.lines} lines (${r.newLines} new, ${r.removedLines} replaced).`),
      onError: (e) => toast.error('Import failed', errorMessage(e)),
    });
  const release = () =>
    createRelease.mutate(releaseName, {
      onSuccess: (r) => {
        toast.success(`Release ${r.name} created`, `${r.lines} verified lines from ${r.writers} writers.`);
        setReleaseName('');
      },
      onError: (e) => toast.error('Release not created', errorMessage(e)),
    });

  return (
    <PageContainer wide>
      <PageHeader
        title="Handwriting dataset"
        description="Verify line transcriptions from consenting contributors. Only lines a person approved — from writers with recorded consent, and never lines marked as personal data — enter a training release."
        actions={
          <Button icon={<RefreshCw className="size-4" aria-hidden />} loading={importHtr.isPending} onClick={runImport}>
            Load new pages
          </Button>
        }
      />

      <HtrModelCard showDatasetLink={false} />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Lines segmented" value={all.toLocaleString()} hint={`${writers.length} writers · ${documents.length} documents`} />
        <StatCard label="Approved (training-ready)" value={totals.approved.toLocaleString()} tone="ok" hint="human-verified transcriptions" />
        <StatCard label="Unreadable / rejected" value={(totals.unreadable + totals.rejected).toLocaleString()} tone="warn" hint="kept out of training" />
        <StatCard label="To verify" value={totals.pending.toLocaleString()} tone="accent" hint={all ? `${Math.round((done(totals) / all) * 100)}% done` : undefined} />
      </div>

      {documents.length === 0 ? (
        <EmptyState
          icon={<PenLine className="size-6" aria-hidden />}
          title="No handwriting loaded yet"
          description={
            <>
              Put each writer's scans in <code>htr/data/raw/&lt;writer&gt;/</code>, run{' '}
              <code>python -m gradewise_htr.ingest segment</code> and <code>draft</code>, then press “Load new pages”.
            </>
          }
        />
      ) : (
        <>
          <section className="mb-8">
            <SectionTitle>Writers</SectionTitle>
            <Card className="divide-y divide-line">
              {writers.map((w) => (
                <div key={w.writerId} className="grid gap-3 p-4 lg:grid-cols-[8rem_1fr_minmax(0,28rem)] lg:items-center">
                  <div>
                    <p className="font-semibold text-fg">{w.writerId}</p>
                    <p className="text-xs text-fg-subtle">
                      {w.documents} docs · {w.pages} pages
                    </p>
                  </div>
                  <div>
                    <StatusBar counts={w.counts} />
                    <p className="mt-1 text-xs text-fg-muted tabular-nums">
                      {w.counts.approved} approved · {w.counts.unreadable} unreadable · {w.counts.rejected} rejected · {w.counts.pending} to do
                    </p>
                  </div>
                  <ConsentCell writer={w} />
                </div>
              ))}
            </Card>
          </section>

          <section className="mb-8">
            <SectionTitle>Documents</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {documents.map((d) => {
                const t = total(d.counts);
                return (
                  <Link
                    key={d.docId}
                    to={`/handwriting/${d.docId}`}
                    className="group rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-sunken/40"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileStack className="size-4 text-fg-subtle" aria-hidden />
                        <span className="font-mono text-sm text-fg">{d.docId}</span>
                      </div>
                      <Badge tone="neutral">{d.writerId}</Badge>
                    </div>
                    <StatusBar counts={d.counts} />
                    <div className="mt-2 flex items-center justify-between text-xs text-fg-muted">
                      <span className="tabular-nums">
                        {done(d.counts)} / {t} lines · {d.pages} pages
                      </span>
                      <span className={clsx(d.counts.pending ? 'text-accent' : 'text-ok', 'font-medium')}>
                        {d.counts.pending ? 'Annotate →' : 'Done'}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-fg-subtle" title={d.draftModel ?? undefined}>
                      Drafts: {d.draftModel ?? 'none yet'}
                    </p>
                  </Link>
                );
              })}
            </div>
          </section>
        </>
      )}

      <section>
        <SectionTitle>Training releases</SectionTitle>
        <Card className="p-4">
          <p className="mb-3 text-sm text-fg-muted">
            A release is an immutable snapshot (images + <code>manifest.jsonl</code>) under <code>htr/data/releases/</code>, used by the
            training and evaluation scripts. Later edits never change an existing release.
          </p>
          <form
            className="mb-4 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              release();
            }}
          >
            <Input label="Release name" placeholder="hw-v1" value={releaseName} onChange={(e) => setReleaseName(e.target.value)} wrapperClassName="w-48" />
            <Button type="submit" variant="primary" icon={<Database className="size-4" aria-hidden />} loading={createRelease.isPending} disabled={!releaseName}>
              Create release
            </Button>
          </form>
          {releases.length === 0 ? (
            <p className="text-sm text-fg-subtle">No releases yet.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {releases.map((r) => (
                <li key={r.name} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-mono text-fg">{r.name}</span>
                  <span className="text-fg-muted tabular-nums">
                    {r.lines} lines · {r.writers} writers · {formatDateTime(r.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
      <p className="mt-6 text-xs text-fg-subtle">
        Writers appear only as pseudonyms (W001, …). The mapping to real names stays in <code>htr/data/private/</code> on this machine.
        Annotation rules are shown beside every line in the workspace and in <code>htr/ANNOTATION_GUIDELINES.md</code>.
      </p>
    </PageContainer>
  );
}
