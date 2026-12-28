import type { MaterialKind } from './materialContext';
import { assessAdvisoryRange } from './chipThicknessAdvisory';
import { recommendCuttingEngagement } from './cuttingEngagementRecommendation';
import type { MillingToolKind } from './toolTypes';
import type { OperationKind, PocketEntry } from './types';

export type AdvisoryMachineRigidity = 'light' | 'medium' | 'rigid';
export type AdvisoryParameter = 'stepDownMm' | 'stepoverPercent';
export type OperationAdvisoryContext = {
  operationKind: OperationKind;
  material: MaterialKind | null;
  machineRigidity: AdvisoryMachineRigidity | null;
  tool: {
    kind: MillingToolKind | null;
    diameterMm: number | null;
    cuttingLengthMm: number | null;
  } | null;
  parameters: {
    stepDownMm: number | null;
    stepoverPercent: number | null;
    spindleRpm: number | null;
    feedMmMin: number | null;
    plungeMmMin: number | null;
    entry: PocketEntry | null;
  };
};

export type OperationAdvisoryHint = {
  id: 'pocket-axial-stepdown-outside-range' | 'pocket-radial-stepover-outside-range';
  parameter: AdvisoryParameter;
  text: string;
  referenceRange: { minMm: number; maxMm: number; unit: 'mm' };
};

const positiveFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const machineRigidities: AdvisoryMachineRigidity[] = ['light', 'medium', 'rigid'];

function outsideRange(value: number, range: { minMm: number; maxMm: number }): boolean {
  return assessAdvisoryRange(value, range).level === 'warn';
}

/**
 * Evaluate only the supplied operation parameters. This is a read-only,
 * format-independent advisory; it does not assess or approve the operation.
 */
export function evaluateOperationAdvisory(context: OperationAdvisoryContext): OperationAdvisoryHint[] {
  if (!context || context.operationKind !== 'pocket' || !context.parameters) return [];
  const { material, machineRigidity, tool, parameters } = context;
  if (!tool || !tool.kind || !positiveFinite(tool.diameterMm) ||
      !positiveFinite(tool.cuttingLengthMm) || !material ||
      !machineRigidity || !machineRigidities.includes(machineRigidity)) return [];

  const recommendation = recommendCuttingEngagement({
    material,
    machineRigidity,
    operation: 'pocket',
    toolKind: tool.kind,
    diameterMm: tool.diameterMm,
    cuttingLengthMm: tool.cuttingLengthMm
  });
  if (recommendation.status !== 'advisory') return [];

  const hints: OperationAdvisoryHint[] = [];
  const axial = recommendation.axial;
  // Helix stepDownMm is mm/revolution, not the ordinary axial pass depth used
  // by the existing engagement range. Other or unknown entry semantics stay
  // unassessed instead of being assigned a meaning by the Advisor.
  if ((parameters.entry === 'plunge' || parameters.entry === 'ramp') &&
      positiveFinite(parameters.stepDownMm) && axial &&
      outsideRange(parameters.stepDownMm, axial)) {
    hints.push({
      id: 'pocket-axial-stepdown-outside-range',
      parameter: 'stepDownMm',
      text: `Axiale Zustellung liegt außerhalb des heuristischen Richtbereichs (${axial.minMm.toFixed(3)}–${axial.maxMm.toFixed(3)} mm). Manuelle Prüfung empfohlen.`,
      referenceRange: { minMm: axial.minMm, maxMm: axial.maxMm, unit: 'mm' }
    });
  }

  const radial = recommendation.radial;
  const stepoverPercent = parameters.stepoverPercent;
  if (positiveFinite(stepoverPercent) && stepoverPercent <= 100 && radial) {
    const laneSpacingMm = tool.diameterMm * stepoverPercent / 100;
    if (outsideRange(laneSpacingMm, radial)) {
      hints.push({
        id: 'pocket-radial-stepover-outside-range',
        parameter: 'stepoverPercent',
        text: `Spurabstand liegt außerhalb des heuristischen ae-Vergleichsbereichs (${radial.minMm.toFixed(3)}–${radial.maxMm.toFixed(3)} mm). ae ist nicht zwingend gleich dem Spurabstand; manuelle Prüfung empfohlen.`,
        referenceRange: { minMm: radial.minMm, maxMm: radial.maxMm, unit: 'mm' }
      });
    }
  }

  return hints;
}
