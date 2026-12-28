<script lang="ts">
  import FeedsSpeedsCalculatorCore from './FeedsSpeedsCalculatorCore.svelte';
  import type { MillingToolKind } from './toolTypes';
  import type { CamOperation } from './types';
  import type { MaterialKind } from './materialContext';

  type MachineRigidity = 'light'|'medium'|'rigid';

  type ToolOperationChoice={id:string;label:string;name:string;summary:string};
  type ToolOperationTransfer={operationId:string;toolId:string;toolName:string;toolKind:MillingToolKind;diameterMm:number;feedMmMin:number;spindleRpm:number;cuttingLengthMm:number;stickoutMm:number;shaftDiameterMm:number;holderDiameterMm:number};

  export let operation:CamOperation|null=null;
  export let operationId:string|null=null;
  export let operationLabel:string|null=null;
  export let operationChoices:ToolOperationChoice[]=[];
  export let onOperationSelect:((id:string)=>void)|undefined=undefined;
  export let onTransfer:((transfer:ToolOperationTransfer)=>void)|undefined=undefined;
  export let onEngagementTransfer:((request:{operationId:string;operationSnapshot:string;material:MaterialKind;machineRigidity:'light'|'medium'|'rigid';applyAxial:boolean;applyRadial:boolean})=>void)|undefined=undefined;
  export let machineRigidity:MachineRigidity='light';
  export let hasUnsavedToolChanges=false;
</script>

<FeedsSpeedsCalculatorCore
  activeOperationName={operationLabel??'Aktive Bearbeitung'}
  {operationChoices}
  targetOperationId={operationId}
  targetOperation={operation}
  onTargetOperationChange={onOperationSelect}
  onApplyToOperation={onTransfer}
  bind:machineRigidity
  bind:hasUnsavedToolChanges
  {onEngagementTransfer}
/>
