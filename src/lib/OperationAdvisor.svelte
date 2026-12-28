<script lang="ts">
  import { evaluateOperationAdvisory, type AdvisoryMachineRigidity } from './operationAdvisory';
  import type { MaterialKind } from './materialContext';
  import type { PocketOperation } from './types';

  export let operation: PocketOperation;
  export let material: MaterialKind | null;
  export let machineRigidity: AdvisoryMachineRigidity | null;

  $: hints = evaluateOperationAdvisory({
    operationKind: operation.kind,
    material,
    machineRigidity,
    tool: {
      kind: operation.tool.kind ?? null,
      diameterMm: operation.tool.diameterMm ?? null,
      cuttingLengthMm: operation.tool.cuttingLengthMm ?? null
    },
    parameters: {
      stepDownMm: operation.stepDownMm,
      stepoverPercent: operation.stepoverPercent,
      spindleRpm: operation.spindleRpm,
      feedMmMin: operation.feedMmMin,
      plungeMmMin: operation.plungeMmMin,
      entry: operation.entry
    }
  });
</script>

{#if hints.length}
  <details class="operation-advisor">
    <summary>
      <span>Advisor</span>
      <small>{hints.length} {hints.length === 1 ? 'Hinweis' : 'Hinweise'}</small>
    </summary>
    <ul>
      {#each hints as hint (hint.id)}
        <li data-advisory-id={hint.id}>{hint.text}</li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .operation-advisor {
    margin-top: 12px;
    border-top: 1px solid #e1e1dc;
    padding-top: 12px;
    color: #5e645f;
  }

  summary {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
  }

  summary small {
    color: #777c78;
    font-size: 11px;
    font-weight: 400;
  }

  ul {
    display: grid;
    gap: 7px;
    margin: 10px 0 0;
    padding-left: 18px;
    font-size: 12px;
    line-height: 1.45;
  }
</style>
