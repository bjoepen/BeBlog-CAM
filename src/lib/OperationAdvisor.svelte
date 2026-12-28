<script lang="ts">
  import type { OperationAdvisoryHint } from './operationAdvisory';

  export let hint: OperationAdvisoryHint;
  export let toolDiameterMm: number | null = null;

  $: radialRange = hint.parameter === 'stepoverPercent' &&
    toolDiameterMm !== null && Number.isFinite(toolDiameterMm) && toolDiameterMm > 0
    ? {
        minPercent: hint.referenceRange.minMm / toolDiameterMm * 100,
        maxPercent: hint.referenceRange.maxMm / toolDiameterMm * 100
      }
    : null;
  $: message = hint.parameter === 'stepDownMm'
    ? hint.deviation === 'above' ? 'Geringere Zustellung empfohlen.' : 'Zustellung liegt unter dem Richtbereich.'
    : hint.deviation === 'above' ? 'Geringeren Spurabstand prüfen.' : 'Spurabstand liegt unter dem Orientierungsbereich.';
  const percentLabel = (value: number) => Number(value.toFixed(8)).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  $: rangeLabel = hint.parameter === 'stepDownMm'
    ? `Richtbereich: ${hint.referenceRange.minMm.toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}–${hint.referenceRange.maxMm.toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} mm`
    : radialRange
      ? `Orientierungsbereich: ${percentLabel(radialRange.minPercent)}–${percentLabel(radialRange.maxPercent)} %`
      : '';
</script>

<p class="operation-advisory-hint" data-advisory-id={hint.id} data-deviation={hint.deviation}>
  <strong>{message}</strong>
  <span>{rangeLabel}</span>
  {#if hint.parameter === 'stepoverPercent'}<small>Der tatsächliche radiale Eingriff kann abweichen.</small>{/if}
</p>

<style>
  .operation-advisory-hint {
    display: grid;
    gap: 3px;
    margin: 6px 0 0;
    padding: 7px 9px;
    border-left: 2px solid #b9c0ba;
    background: #f3f4f1;
    color: #5e645f;
    font-size: 12px;
    line-height: 1.4;
  }

  strong {
    color: #424a45;
    font-weight: 600;
  }

  small {
    color: #707671;
    font-size: 11px;
  }
</style>
