import type { ToolDefinition } from './types';
import { isMillingTool, type MillingTool } from './toolTypes';

export type AssignedToolResolution =
  | { status: 'resolved'; tool: MillingTool }
  | { status: 'unavailable'; reason: AssignedToolResolutionFailure };

export type AssignedToolResolutionFailure =
  | 'library-unavailable'
  | 'missing-tool-id'
  | 'tool-not-found'
  | 'tool-id-ambiguous'
  | 'invalid-library-tool'
  | 'tool-kind-mismatch'
  | 'diameter-mismatch'
  | 'geometry-mismatch';

function effectiveDiameter(tool: MillingTool): number {
  return tool.kind === 'v-bit' ? tool.maxDiameterMm : tool.diameterMm;
}

/** Compare only fields that the operation snapshot actually carries. */
export function assignedToolSnapshotMatches(snapshot: ToolDefinition, candidate: MillingTool): boolean {
  if (snapshot.id !== candidate.id) return false;
  if (snapshot.kind !== undefined && snapshot.kind !== candidate.kind) return false;
  if (!Number.isFinite(snapshot.diameterMm) || snapshot.diameterMm !== effectiveDiameter(candidate)) return false;

  for (const field of ['stickoutMm', 'holderDiameterMm'] as const) {
    const stored = snapshot[field];
    if (stored !== undefined && (!Number.isFinite(stored) || stored !== candidate[field])) return false;
  }

  // ToolDefinition is intentionally smaller than MillingTool. Preserve the
  // meanings used by the existing transfer: face-mill cuttingLengthMm carries
  // maxDepthOfCutMm; V-bit shaftDiameterMm carries its effective max diameter.
  if (snapshot.cuttingLengthMm !== undefined) {
    const expected = candidate.kind === 'face-mill' ? candidate.maxDepthOfCutMm
      : candidate.kind === 'v-bit' ? candidate.stickoutMm
      : candidate.cuttingLengthMm;
    if (!Number.isFinite(snapshot.cuttingLengthMm) || snapshot.cuttingLengthMm !== expected) return false;
  }
  if (snapshot.shaftDiameterMm !== undefined) {
    const expected = candidate.kind === 'v-bit' ? candidate.maxDiameterMm
      : candidate.kind === 'face-mill' ? undefined
      : candidate.shaftDiameterMm;
    if (expected === undefined || !Number.isFinite(snapshot.shaftDiameterMm) || snapshot.shaftDiameterMm !== expected) return false;
  }
  return true;
}

export function resolveAssignedTool(
  snapshot: ToolDefinition,
  library: readonly unknown[],
  libraryReady: boolean
): AssignedToolResolution {
  if (!libraryReady) return { status: 'unavailable', reason: 'library-unavailable' };
  if (!snapshot || typeof snapshot.id !== 'string' || snapshot.id.length === 0) {
    return { status: 'unavailable', reason: 'missing-tool-id' };
  }
  const matches = library.filter((entry) => !!entry && typeof entry === 'object' &&
    (entry as { id?: unknown }).id === snapshot.id);
  if (matches.length === 0) return { status: 'unavailable', reason: 'tool-not-found' };
  if (matches.length !== 1) return { status: 'unavailable', reason: 'tool-id-ambiguous' };
  const candidate = matches[0];
  if (!isMillingTool(candidate)) return { status: 'unavailable', reason: 'invalid-library-tool' };
  if (snapshot.kind !== undefined && snapshot.kind !== candidate.kind) {
    return { status: 'unavailable', reason: 'tool-kind-mismatch' };
  }
  if (!Number.isFinite(snapshot.diameterMm) || snapshot.diameterMm !== effectiveDiameter(candidate)) {
    return { status: 'unavailable', reason: 'diameter-mismatch' };
  }
  if (!assignedToolSnapshotMatches(snapshot, candidate)) {
    return { status: 'unavailable', reason: 'geometry-mismatch' };
  }
  return { status: 'resolved', tool: { ...candidate } as MillingTool };
}

export function assignedToolResolutionMessage(reason: AssignedToolResolutionFailure): string {
  if (reason === 'library-unavailable') return 'Die Werkzeugbibliothek ist nicht verfügbar. Bitte ein vollständiges Rechenwerkzeug auswählen.';
  if (reason === 'tool-not-found' || reason === 'missing-tool-id') return 'Das zugewiesene Werkzeug ist nicht in der Werkzeugbibliothek verfügbar. Bitte ein Rechenwerkzeug auswählen.';
  if (reason === 'tool-id-ambiguous') return 'Die Werkzeug-ID ist in der Bibliothek nicht eindeutig. Bitte ein Rechenwerkzeug auswählen.';
  if (reason === 'invalid-library-tool') return 'Der Bibliothekseintrag enthält ungültige Werkzeugdaten. Bitte ein Rechenwerkzeug auswählen.';
  if (reason === 'tool-kind-mismatch' || reason === 'diameter-mismatch' || reason === 'geometry-mismatch') {
    return 'Die Werkzeugdaten der Bibliothek weichen von der aktuellen Zuweisung ab. Bitte das Rechenwerkzeug bewusst auswählen.';
  }
  return 'Das zugewiesene Werkzeug kann nicht eindeutig aufgelöst werden. Bitte ein Rechenwerkzeug auswählen.';
}
