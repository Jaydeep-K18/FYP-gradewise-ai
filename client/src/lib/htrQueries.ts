import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  HtrConsentUpdate,
  HtrDocumentDetail,
  HtrLine,
  HtrLineUpdate,
  HtrModelStatus,
  HtrOverview,
} from '@gradewise/shared';
import { api, API_BASE } from './api';

export const htrKeys = {
  overview: ['htr', 'overview'] as const,
  document: (docId: string) => ['htr', 'document', docId] as const,
};

export const htrLineImageUrl = (lineId: string) => `${API_BASE}/htr/lines/${lineId}/image`;
export const htrPageImageUrl = (docId: string, page: number) => `${API_BASE}/htr/documents/${docId}/pages/${page}/image`;

export const useHtrOverview = () => useQuery({ queryKey: htrKeys.overview, queryFn: () => api.get<HtrOverview>('/htr/overview') });

export const useHtrDocument = (docId: string) =>
  useQuery({ queryKey: htrKeys.document(docId), queryFn: () => api.get<HtrDocumentDetail>(`/htr/documents/${docId}`) });

export function useUpdateHtrLine(docId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ lineId, input }: { lineId: string; input: HtrLineUpdate }) =>
      api.patch<{ line: HtrLine }>(`/htr/lines/${lineId}`, input),
    onSuccess: ({ line }) => {
      // Update the cached document in place so the annotator can move on without a refetch.
      qc.setQueryData<HtrDocumentDetail>(htrKeys.document(docId), (doc) => {
        if (!doc) return doc;
        const pages = doc.pages.map((p) => (p.page === line.page ? { ...p, lines: p.lines.map((l) => (l.lineId === line.lineId ? line : l)) } : p));
        const counts = { pending: 0, approved: 0, rejected: 0, unreadable: 0 };
        for (const p of pages) for (const l of p.lines) counts[l.status] += 1;
        return { ...doc, pages, document: { ...doc.document, counts } };
      });
      void qc.invalidateQueries({ queryKey: htrKeys.overview });
    },
  });
}

export function useSetConsent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ writerId, input }: { writerId: string; input: HtrConsentUpdate }) =>
      api.put<HtrOverview>(`/htr/writers/${writerId}/consent`, input),
    onSuccess: (data) => qc.setQueryData(htrKeys.overview, data),
  });
}

export function useImportHtr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ documents: number; lines: number; newLines: number; removedLines: number; orphanedVerified: number }>('/htr/import'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['htr'] }),
  });
}

export function useCreateRelease() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api.post<{ name: string; lines: number; writers: number; excluded: { noConsent: number; personalData: number } }>('/htr/releases', { name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: htrKeys.overview }),
  });
}

export const useHtrModel = () =>
  useQuery({
    queryKey: ['htr', 'model'] as const,
    queryFn: () => api.get<HtrModelStatus>('/htr/model'),
    refetchInterval: 30_000,
  });
