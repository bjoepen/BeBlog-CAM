<script lang="ts">
  import FeedsSpeedsCalculatorCore from './FeedsSpeedsCalculatorCore.svelte';
  import type { MillingToolKind } from './toolTypes';
  import type { CamOperation } from './types';
  import type { MaterialKind } from './materialContext';

  type MachineRigidity = 'light'|'medium'|'rigid';

  type ToolOperationChoice={id:string;label:string;name:string;summary:string};
  type ToolOperationTransfer={operationId:string;toolId:string;toolName:string;toolKind:MillingToolKind;diameterMm:number;feedMmMin:number;spindleRpm:number;cuttingLengthMm:number;stickoutMm:number;shaftDiameterMm:number;holderDiameterMm:number};

  export let selectedToolId:string|null=null;
  export let selectedToolKind:MillingToolKind|null=null;
  export let selectedToolName:string|null=null;
  export let selectedToolDiameterMm:number|null=null;
  export let selectedToolCuttingLengthMm:number|null=null;
  export let selectedToolStickoutMm:number|null=null;
  export let selectedToolShaftDiameterMm:number|null=null;
  export let selectedToolHolderDiameterMm:number|null=null;
  export let operation:CamOperation|null=null;
  export let operationId:string|null=null;
  export let operationLabel:string|null=null;
  export let operationChoices:ToolOperationChoice[]=[];
  export let onOperationSelect:((id:string)=>void)|undefined=undefined;
  export let onTransfer:((transfer:ToolOperationTransfer)=>void)|undefined=undefined;
  export let onEngagementTransfer:((request:{operationId:string;operationSnapshot:string;material:MaterialKind;machineRigidity:'light'|'medium'|'rigid';applyAxial:boolean;applyRadial:boolean})=>void)|undefined=undefined;
  export let machineRigidity:MachineRigidity='light';

  // The approved App UI currently supplies the assigned-tool fields separately.
  // Keep accepting them here while the calculator core owns the actual tool editor/library state.
  $: assignedToolSummary = selectedToolId||selectedToolKind||selectedToolName||selectedToolDiameterMm||selectedToolCuttingLengthMm||selectedToolStickoutMm||selectedToolShaftDiameterMm||selectedToolHolderDiameterMm;
</script>

<FeedsSpeedsCalculatorCore
  activeOperationName={operationLabel??'Aktive Bearbeitung'}
  {operationChoices}
  targetOperationId={operationId}
  targetOperation={operation}
  onTargetOperationChange={onOperationSelect}
  onApplyToOperation={onTransfer}
  bind:machineRigidity
  {onEngagementTransfer}
/>

{#if false && assignedToolSummary}<span>{assignedToolSummary}</span>{/if}
