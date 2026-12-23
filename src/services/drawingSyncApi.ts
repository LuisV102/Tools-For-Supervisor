import { getSessionToken } from './authApi';
import type {
  DisciplineConfig,
  DrawingRow,
  ExportConflictMode,
  ExportReport,
  RuleGroup,
  RulePattern,
  ScanInputFile,
  ScanSummary,
  SyncState,
} from '../types/drawingSync';

async function syncRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getSessionToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    let msg = `Yêu cầu thất bại (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // Ignore invalid JSON body
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchDrawingSyncState(): Promise<SyncState> {
  return syncRequest<SyncState>('/api/drawing-sync/state');
}

export async function createDiscipline(payload: {
  code: string;
  label: string;
  sourcePaths: string[];
  exportPath: string;
  extensions: string[];
  issueFolderKeywords: string[];
  drawingCodePrefix: string;
}): Promise<{ discipline: DisciplineConfig; state: SyncState }> {
  return syncRequest('/api/drawing-sync/disciplines', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateDiscipline(
  code: string,
  payload: Partial<DisciplineConfig>,
): Promise<{ discipline: DisciplineConfig; state: SyncState }> {
  return syncRequest(`/api/drawing-sync/disciplines/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteDiscipline(code: string): Promise<{ ok: boolean; state: SyncState }> {
  return syncRequest(`/api/drawing-sync/disciplines/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
}

export async function addRule(
  code: string,
  rule: { group: RuleGroup; value: string; isRegex: boolean; note?: string },
): Promise<{ rule: RulePattern; state: SyncState }> {
  return syncRequest(`/api/drawing-sync/disciplines/${encodeURIComponent(code)}/rules`, {
    method: 'POST',
    body: JSON.stringify(rule),
  });
}

export async function updateRule(
  code: string,
  ruleId: string,
  patch: Partial<RulePattern>,
): Promise<{ state: SyncState }> {
  return syncRequest(
    `/api/drawing-sync/disciplines/${encodeURIComponent(code)}/rules/${encodeURIComponent(ruleId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  );
}

export async function deleteRule(code: string, ruleId: string): Promise<{ state: SyncState }> {
  return syncRequest(
    `/api/drawing-sync/disciplines/${encodeURIComponent(code)}/rules/${encodeURIComponent(ruleId)}`,
    { method: 'DELETE' },
  );
}

export async function runDrawingScan(
  disciplineCode: string,
  files: ScanInputFile[],
): Promise<{ summary: ScanSummary; state: SyncState }> {
  return syncRequest('/api/drawing-sync/scan', {
    method: 'POST',
    body: JSON.stringify({ discipline: disciplineCode, files }),
  });
}

export async function runPatternAnalysis(
  disciplineCode: string,
  samplePaths?: string[],
): Promise<{ added: number; state: SyncState }> {
  return syncRequest('/api/drawing-sync/analyze', {
    method: 'POST',
    body: JSON.stringify({ discipline: disciplineCode, samplePaths }),
  });
}

export async function reviewSuggestions(
  acceptedIds: string[],
  rejectedIds: string[],
): Promise<{ applied: number; state: SyncState }> {
  return syncRequest('/api/drawing-sync/suggestions/review', {
    method: 'POST',
    body: JSON.stringify({ acceptedIds, rejectedIds }),
  });
}

export async function updateDrawingRowStatus(
  rowId: string,
  payload: { status?: DrawingRow['status']; displayName?: string; folderName?: string; notes?: string },
): Promise<{ row: DrawingRow; state: SyncState }> {
  return syncRequest(`/api/drawing-sync/rows/${encodeURIComponent(rowId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function bulkUpdateDrawingRows(
  rowIds: string[],
  status: 'active' | 'ignored' | 'pending_review',
): Promise<{ updated: number; state: SyncState }> {
  return syncRequest('/api/drawing-sync/rows/bulk', {
    method: 'PATCH',
    body: JSON.stringify({ rowIds, status }),
  });
}

export async function upsertRowFromFolderLink(
  discipline: string,
  folderPath: string,
): Promise<{ action: 'created' | 'updated'; row: DrawingRow; state: SyncState }> {
  return syncRequest('/api/drawing-sync/rows/from-link', {
    method: 'POST',
    body: JSON.stringify({ discipline, folderPath }),
  });
}

export async function runSafeExport(
  mode: ExportConflictMode,
  dryRun: boolean,
): Promise<{ report: ExportReport; state: SyncState }> {
  return syncRequest('/api/drawing-sync/export', {
    method: 'POST',
    body: JSON.stringify({ mode, dryRun }),
  });
}

export async function downloadExcelWorkbook(): Promise<void> {
  const headers = new Headers();
  const token = getSessionToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch('/api/drawing-sync/excel/export', { headers });
  if (!res.ok) {
    throw new Error(`Không xuất được file Excel (${res.status}).`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `EI_Drawing_Status_${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function uploadExcelWorkbook(file: File): Promise<SyncState> {
  const headers = new Headers();
  const token = getSessionToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  headers.set('Content-Type', 'application/octet-stream');

  const buf = await file.arrayBuffer();
  const res = await fetch('/api/drawing-sync/excel/import', {
    method: 'POST',
    headers,
    body: buf,
  });
  if (!res.ok) {
    let msg = `Không đọc được file Excel (${res.status}).`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // Ignore invalid JSON body
    }
    throw new Error(msg);
  }
  return res.json() as Promise<SyncState>;
}

export async function importPythonSnapshot(snapshotJson: unknown): Promise<SyncState> {
  return syncRequest<SyncState>('/api/drawing-sync/snapshot/import', {
    method: 'POST',
    body: JSON.stringify(snapshotJson),
  });
}

export async function downloadDisciplineLauncher(disciplineCode: string): Promise<string> {
  const safeCode = disciplineCode.trim().toUpperCase();
  const headers = new Headers();
  const token = getSessionToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(
    `/api/drawing-sync/disciplines/${encodeURIComponent(safeCode)}/launcher`,
    { headers },
  );
  if (!res.ok) {
    let msg = `Không tải được file Run_scan_${safeCode}.bat (${res.status}).`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new Error(msg);
  }
  const filename = `Run_scan_${safeCode}.bat`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}
