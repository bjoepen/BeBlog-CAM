import type { MaterialKind } from './materialContext';
import { assessAdvisoryRange } from './chipThicknessAdvisory';
import { recommendCuttingEngagement } from './cuttingEngagementRecommendation';
import type { MillingToolKind } from './toolTypes';
import type { OperationKind, PocketEntry } from './types';

export type AdvisoryMachineRigidity = 'light' | 'medium' | 'rigid';
export type AdvisoryParameter = 'stepDownMm' | 'stepoverPercent';
export type AdvisoryDeviation = 'below' | 'above';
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
  id:
    | 'pocket-axial-stepdown-outside-range'
    | 'pocket-radial-stepover-outside-range'
    | 'facing-axial-stepdown-outside-range'
    | 'facing-lateral-lane-spacing-outside-range'
    | 'contour-axial-stepdown-outside-range'
    | 'trochoidal-axial-stepdown-outside-range'
    | 'z-level-axial-level-spacing-outside-range'
    | '3d-axial-level-spacing-outside-range';
  parameter: AdvisoryParameter;
  deviation: AdvisoryDeviation;
  text: string;
  referenceRange: { minMm: number; maxMm: number; unit: 'mm' };
};

const positiveFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const machineRigidities: AdvisoryMachineRigidity[] = ['light', 'medium', 'rigid'];

function outsideRange(value: number, range: { minMm: number; maxMm: number }): boolean {
  return assessAdvisoryRange(value, range).level === 'warn';
}

function rangeDeviation(value: number, range: { minMm: number; maxMm: number }): AdvisoryDeviation | null {
  if (!outsideRange(value, range)) return null;
  return value < range.minMm ? 'below' : 'above';
}

type DecimalParts = { coefficient: bigint; exponent: number };

function decimalParts(value: number): DecimalParts {
  const [mantissa, exponentText] = value.toString().toLowerCase().split('e');
  const decimalPlaces = mantissa.includes('.') ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
  return {
    coefficient: BigInt(mantissa.replace('.', '')),
    exponent: (exponentText ? Number(exponentText) : 0) - decimalPlaces
  };
}

function compareDecimalProducts(leftA: number, leftB: number, rightA: number, rightB: number): number {
  const leftPartsA = decimalParts(leftA);
  const leftPartsB = decimalParts(leftB);
  const rightPartsA = decimalParts(rightA);
  const rightPartsB = decimalParts(rightB);
  const left = {
    coefficient: leftPartsA.coefficient * leftPartsB.coefficient,
    exponent: leftPartsA.exponent + leftPartsB.exponent
  };
  const right = {
    coefficient: rightPartsA.coefficient * rightPartsB.coefficient,
    exponent: rightPartsA.exponent + rightPartsB.exponent
  };
  const commonExponent = Math.min(left.exponent, right.exponent);
  const scaledLeft = left.coefficient * 10n ** BigInt(left.exponent - commonExponent);
  const scaledRight = right.coefficient * 10n ** BigInt(right.exponent - commonExponent);
  return scaledLeft < scaledRight ? -1 : scaledLeft > scaledRight ? 1 : 0;
}

function radialDeviation(stepoverPercent: number, diameterMm: number,
  range: { minMm: number; maxMm: number }): AdvisoryDeviation | null {
  // Compare exact decimal inputs as products so e.g. 3 mm × 9.8% equals
  // 0.294 mm without introducing a domain tolerance for binary float noise.
  if (compareDecimalProducts(diameterMm, stepoverPercent, range.minMm, 100) < 0) return 'below';
  if (compareDecimalProducts(diameterMm, stepoverPercent, range.maxMm, 100) > 0) return 'above';
  return null;
}

/**
 * Evaluate only the supplied operation parameters. This is a read-only,
 * format-independent advisory; it does not assess or approve the operation.
 */
export function evaluateOperationAdvisory(context: OperationAdvisoryContext): OperationAdvisoryHint[] {
  if (!context || !context.parameters) return [];
  const { material, machineRigidity, tool, parameters } = context;
  if (!tool || !tool.kind || !positiveFinite(tool.diameterMm) ||
      !positiveFinite(tool.cuttingLengthMm) || !material ||
      !machineRigidity || !machineRigidities.includes(machineRigidity)) return [];

  const recommendation = recommendCuttingEngagement({
    material,
    machineRigidity,
    operation: context.operationKind,
    toolKind: tool.kind,
    diameterMm: tool.diameterMm,
    cuttingLengthMm: tool.cuttingLengthMm
  });
  if (recommendation.status !== 'advisory') return [];

  const hints: OperationAdvisoryHint[] = [];
  const axial = recommendation.axial;
  // Helix stepDownMm is mm/revolution, not the ordinary axial pass depth used
  // by the existing engagement range. Trochoidal production passes stepDownMm
  // directly as the Z-level increment; Z-level and 3D roughing use it as their
  // Z-level interval, so those hints are explicitly presented as orientation.
  const axialDeviation = axial && positiveFinite(parameters.stepDownMm)
    ? rangeDeviation(parameters.stepDownMm, axial) : null;
  const axialSemanticsSupported = context.operationKind !== 'pocket' ||
    parameters.entry === 'plunge' || parameters.entry === 'ramp';
  if (axialSemanticsSupported && axial && axialDeviation) {
    const id = context.operationKind === 'pocket' ? 'pocket-axial-stepdown-outside-range'
      : context.operationKind === 'facing' ? 'facing-axial-stepdown-outside-range'
      : context.operationKind === 'contour' ? 'contour-axial-stepdown-outside-range'
      : context.operationKind === 'trochoidal-contour-roughing' ? 'trochoidal-axial-stepdown-outside-range'
      : context.operationKind === 'z-level-roughing' ? 'z-level-axial-level-spacing-outside-range'
      : context.operationKind === '3d-roughing' ? '3d-axial-level-spacing-outside-range'
      : null;
    if (id) hints.push({
      id,
      parameter: 'stepDownMm',
      deviation: axialDeviation,
      text: `Axiale Zustellung liegt außerhalb des heuristischen Richtbereichs (${axial.minMm.toFixed(3)}–${axial.maxMm.toFixed(3)} mm). Manuelle Prüfung empfohlen.`,
      referenceRange: { minMm: axial.minMm, maxMm: axial.maxMm, unit: 'mm' }
    });
  }

  const supportsLateralAdvisory = context.operationKind === 'pocket' || context.operationKind === 'facing';
  const stepoverPercent = parameters.stepoverPercent;
  const radial = recommendation.radial;
  if (supportsLateralAdvisory && positiveFinite(stepoverPercent) && stepoverPercent <= 100 && radial) {
    const deviation = radialDeviation(stepoverPercent, tool.diameterMm, radial);
    if (deviation) {
      hints.push({
        id: context.operationKind === 'pocket'
          ? 'pocket-radial-stepover-outside-range'
          : 'facing-lateral-lane-spacing-outside-range',
        parameter: 'stepoverPercent',
        deviation,
        text: `Bahnabstand liegt außerhalb des heuristischen Orientierungsbereichs (${radial.minMm.toFixed(3)}–${radial.maxMm.toFixed(3)} mm). Der tatsächliche radiale Eingriff (ae) kann abweichen; manuelle Prüfung empfohlen.`,
        referenceRange: { minMm: radial.minMm, maxMm: radial.maxMm, unit: 'mm' }
      });
    }
  }

  return hints;
}
