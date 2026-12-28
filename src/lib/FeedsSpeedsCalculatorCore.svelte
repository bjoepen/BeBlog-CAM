<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { advisorToolLibrary, publishAdvisorToolLibrary } from './advisorToolLibrary';
  import { TOOL_LIBRARY_STORAGE_KEY, reloadAdvisorToolLibrary } from './advisorToolLibraryInit';
  import { assignedToolResolutionMessage, assignedToolSnapshotMatches, resolveAssignedTool, type AssignedToolResolution } from './assignedToolContext';
  import { calculateFeedsSpeeds } from './feedsSpeeds';
  import { recommendCuttingEngagement } from './cuttingEngagementRecommendation';
  import { prepareEngagementTransfer } from './engagementTransfer';
  import type { MaterialKind as EngagementMaterial } from './materialContext';
  import { assessAdvisoryRange, assessChipThickness } from './chipThicknessAdvisory';
  import { parsePortableToolLibrary, portableToolLibraryFilename, serializePortableToolLibrary } from './toolLibraryPortable';
  import { materialKinds, materialProfiles, setStockMaterial, stockMaterial, type MaterialKind } from './materialContext';
  import type { CamOperation } from './types';
  import { validateToolCompatibility } from './validationGrammar';
  import {
    createMillingTool,
    millingToolDescriptions,
    millingToolKinds,
    millingToolLabels,
    toolGeometrySummary,
    type MillingTool,
    type MillingToolKind,
    isMillingTool
  } from './toolTypes';

  type ToolTab='data'|'calculator'|'library';
  type ToolOperationChoice={id:string;label:string;name:string;summary:string};
  type ToolOperationTransfer={operationId:string;toolId:string;toolName:string;toolKind:MillingToolKind;diameterMm:number;feedMmMin:number;spindleRpm:number;cuttingLengthMm:number;stickoutMm:number;shaftDiameterMm:number;holderDiameterMm:number};

  export let activeOperationName='Aktive Bearbeitung';
  export let operationChoices:ToolOperationChoice[]=[];
  export let targetOperationId:string|null=null;
  export let targetOperation:CamOperation|null=null;
  export let onTargetOperationChange:((id:string)=>void)|undefined=undefined;
  export let onApplyToOperation:((transfer:ToolOperationTransfer)=>void)|undefined=undefined;
  export let onEngagementTransfer:((request:{operationId:string;operationSnapshot:string;material:EngagementMaterial;machineRigidity:'light'|'medium'|'rigid';applyAxial:boolean;applyRadial:boolean})=>void)|undefined=undefined;
  export let machineRigidity:'light'|'medium'|'rigid'='light';
  export let hasUnsavedToolChanges=false;

  let activeTab:ToolTab='data';
  let tool:MillingTool=createMillingTool('end-mill','tool-draft');
  type ToolContextState='pending'|'assigned'|'independent'|'unresolved'|'free';
  let toolContextState:ToolContextState='pending';
  const initialToolLibrary=get(advisorToolLibrary);
  let libraryReady=initialToolLibrary.ready;
  let libraryRevision=initialToolLibrary.revision;
  let lastContextKey:string|null|undefined=undefined;
  let lastContextLibraryRevision=-1;
  let toolDraftDirty=false;
  let assignedToolResolution:AssignedToolResolution|null=null;
  let assignedToolMatchesCalculator=false;
  let toolContextMessage='';
  let cuttingSpeed=200;
  let maxSpindleRpm=18000, maxFeedMmMin=2000, formulaOpen=false;
  let library:MillingTool[]=initialToolLibrary.ready?initialToolLibrary.tools.map(item=>({...item})):[];
  let selectedToolId:string|null=null;
  let libraryMessage='';
  let importInput:HTMLInputElement;
  let transferMessage='';
  let appliedMaterial:MaterialKind|null=null;
  let applyAxial=false, applyRadial=false;
  let reviewedContext:string|null=null;
  let lastSeenContext:string|null=null;

  const STORAGE_KEY=TOOL_LIBRARY_STORAGE_KEY;
  $: materialProfile=materialProfiles[$stockMaterial];
  $: if($stockMaterial!==appliedMaterial){appliedMaterial=$stockMaterial;cuttingSpeed=materialProfile.cuttingSpeedMMin;transferMessage='';}
  $: effectiveChipLoad=tool.chipLoadMm*materialProfile.chipLoadFactor;
  $: calculationDiameter=tool.kind==='v-bit'?tool.maxDiameterMm:tool.diameterMm;
  $: valid=isMillingTool(tool)&&[calculationDiameter,cuttingSpeed,tool.flutes,effectiveChipLoad,maxSpindleRpm,maxFeedMmMin].every(v=>Number.isFinite(v)&&v>0);
  $: calculated=valid?calculateFeedsSpeeds({toolDiameterMm:calculationDiameter,cuttingSpeedMMin:cuttingSpeed,flutes:tool.flutes,chipLoadMm:effectiveChipLoad}):null;
  $: recommendedRpm=calculated?Math.min(calculated.spindleRpm,maxSpindleRpm):null;
  $: feedAtRecommendedRpm=recommendedRpm==null?null:recommendedRpm*tool.flutes*effectiveChipLoad;
  $: recommendedFeed=feedAtRecommendedRpm==null?null:Math.min(feedAtRecommendedRpm,maxFeedMmMin);
  $: rpmLimited=!!calculated&&calculated.spindleRpm>maxSpindleRpm;
  $: feedLimited=feedAtRecommendedRpm!=null&&feedAtRecommendedRpm>maxFeedMmMin;
  $: insideProfile=!!calculated&&!rpmLimited&&!feedLimited;
  $: targetOperationChoice=operationChoices.find(choice=>choice.id===targetOperationId)??null;
  $: calculatorContextReady=!targetOperation||toolContextState==='assigned'||toolContextState==='independent';
  $: candidateOperation=targetOperation&&calculatorContextReady?({...targetOperation,tool:{...targetOperation.tool,id:selectedToolId??'tool-calculator',name:tool.name.trim()||millingToolLabels[tool.kind],diameterMm:calculationDiameter,kind:tool.kind}} as CamOperation):null;
  $: toolCompatibility=candidateOperation?validateToolCompatibility(candidateOperation):null;
  $: toolTransferBlocked=toolCompatibility?.level==='fail';
  // Advisory-only. The actual ae is not inferred from lane spacing or toolpath preview.
  $: engagementAdvice=targetOperation&&calculatorContextReady&&isMillingTool(tool)?recommendCuttingEngagement({
    material:$stockMaterial,
    toolKind:tool.kind,
    diameterMm:calculationDiameter,
    cuttingLengthMm:tool.kind==='end-mill'?tool.cuttingLengthMm:undefined,
    operation:targetOperation.kind,
    machineRigidity
  }):null;
  $: helixDepth=targetOperation?.kind==='pocket'&&targetOperation.entry==='helix';
  $: geometryMatches=!!targetOperation&&calculatorContextReady&&targetOperation.tool.kind==='end-mill'&&tool.kind==='end-mill'&&Math.abs(targetOperation.tool.diameterMm-calculationDiameter)<1e-9&&Math.abs((targetOperation.tool.cuttingLengthMm??0)-tool.cuttingLengthMm)<1e-9;
  $: axialAllowed=!!targetOperation&&!helixDepth;
  $: radialAllowed=targetOperation?.kind==='facing'||targetOperation?.kind==='pocket'||targetOperation?.kind==='z-level-roughing'||targetOperation?.kind==='3d-roughing';
  // Each affirmative checkbox selection is bound to the exact reviewed operation
  // and advice inputs; switching operations cannot carry consent over.
  $: currentContext=JSON.stringify({operation:targetOperation,operationId:targetOperationId,
    material:$stockMaterial,machineRigidity,toolKind:tool.kind,diameter:calculationDiameter,
    cuttingLength:tool.kind==='end-mill'?tool.cuttingLengthMm:null});
  $: if(currentContext!==lastSeenContext){
    lastSeenContext=currentContext;
    applyAxial=false;applyRadial=false;reviewedContext=null;
  }
  $: selectionCurrent=reviewedContext===currentContext;
  $: selectedAxial=selectionCurrent&&applyAxial&&axialAllowed;
  $: selectedRadial=selectionCurrent&&applyRadial&&radialAllowed;
  $: transferPreview=targetOperation&&engagementAdvice&&geometryMatches&&selectionCurrent
    ?prepareEngagementTransfer(targetOperation,engagementAdvice,{applyAxial:selectedAxial,applyRadial:selectedRadial}):null;
  $: axialCheck=engagementAdvice?.status==='advisory'&&engagementAdvice.axial&&targetOperation&&!helixDepth
    ?assessAdvisoryRange(targetOperation.stepDownMm,engagementAdvice.axial):null;
  $: radialPercent=targetOperation&&('stepoverPercent' in targetOperation)
    ?targetOperation.stepoverPercent:null;
  $: radialCheck=engagementAdvice?.status==='advisory'&&engagementAdvice.radial&&radialPercent!=null
    ?assessAdvisoryRange(calculationDiameter*radialPercent/100,engagementAdvice.radial):null;
  $: displayedChip=engagementAdvice?.status==='advisory'&&engagementAdvice.radial&&recommendedRpm!=null&&recommendedFeed!=null
    ?assessChipThickness({cutterDiameterMm:calculationDiameter,
      radialWidthMm:engagementAdvice.radial.preferredMm,fluteCount:tool.flutes,
      spindleRpm:recommendedRpm,programmedFeedMmMin:recommendedFeed}):null;
  const n=(v:number|null|undefined,d=0)=>v==null?'—':v.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});

  onMount(()=>{
    // The Advisor store is canonical within the running app. In particular, do
    // not reload older disk data after a storage write failed in this session.
    // A failed startup read stays blocked; opening the editor cannot bypass it.
    const unsubscribe=advisorToolLibrary.subscribe(snapshot=>{
      libraryReady=snapshot.ready;
      library=snapshot.ready?snapshot.tools.map(item=>({...item})):[];
      libraryRevision=snapshot.revision;
      if(!snapshot.ready)libraryMessage='Werkzeugbibliothek nicht verfügbar oder ungültig. Zugewiesene Werkzeuge können nicht aufgelöst werden.';
    });
    return unsubscribe;
  });

  $: {
    const contextKey=targetOperation?`${targetOperation.id}:${JSON.stringify(targetOperation.tool)}`:null;
    if(contextKey!==lastContextKey||libraryRevision!==lastContextLibraryRevision){
      lastContextKey=contextKey;
      lastContextLibraryRevision=libraryRevision;
      if(!targetOperation){
        if(toolContextState==='pending'||toolContextState==='assigned'||toolContextState==='unresolved')toolContextState='free';
      }else if(toolContextState!=='independent'){
        // A user-selected or edited calculator tool stays independent across target
        // changes and library notifications. Only explicit reload returns to follow mode.
        const resolution=resolveAssignedTool(targetOperation.tool,library,libraryReady);
        if(resolution.status==='resolved'){
          tool={...resolution.tool};selectedToolId=resolution.tool.id;toolContextState='assigned';toolDraftDirty=false;hasUnsavedToolChanges=false;transferMessage='';
        }else{
          toolContextState='unresolved';
        }
      }
    }
  }
  $: assignedToolResolution=targetOperation?resolveAssignedTool(targetOperation.tool,library,libraryReady):null;
  $: assignedToolMatchesCalculator=!!targetOperation&&isMillingTool(tool)&&!toolDraftDirty&&assignedToolSnapshotMatches(targetOperation.tool,tool);
  $: toolContextMessage=!targetOperation?'':!calculatorContextReady
    ?assignedToolResolution?.status==='unavailable'?assignedToolResolutionMessage(assignedToolResolution.reason):'Das zugewiesene Werkzeug ist noch nicht verfügbar.'
    :toolContextState==='assigned'&&assignedToolMatchesCalculator?'Zugewiesenes Werkzeug geladen.'
    :assignedToolMatchesCalculator?'Rechenwerkzeug entspricht dem gespeicherten Zuweisungssnapshot.'
    :'Rechenwerkzeug weicht vom zugewiesenen Werkzeug ab.';

  function persist(next:MillingTool[]):boolean{
    // An external storage change or failed startup read invalidates the
    // snapshot. Never overwrite newer external data from a stale editor.
    if(!get(advisorToolLibrary).ready){
      libraryMessage='Werkzeugbibliothek geändert oder ungültig. Bitte App neu laden, bevor Werkzeuge gespeichert werden.';
      return false;
    }
    // One canonical in-memory source. A storage failure cannot make the
    // editor revert to older on-disk tools when the tab is reopened.
    publishAdvisorToolLibrary(next);
    const snapshot=get(advisorToolLibrary);
    if(!snapshot.ready){
      libraryMessage='Werkzeugbibliothek ungültig. Änderung nicht übernommen.';
      return false;
    }
    library=snapshot.tools.map(item=>({...item}));
    try{
      localStorage.setItem(STORAGE_KEY,JSON.stringify(library));
    }catch{
      libraryMessage='Werkzeugbibliothek nur in dieser Sitzung geändert; Speichern auf Datenträger fehlgeschlagen.';
      return false;
    }
    return true;
  }
  function setSpindlePreset(v:number){maxSpindleRpm=v;transferMessage=''}
  function chooseMaterial(material:MaterialKind){setStockMaterial(material);transferMessage=''}
  function chooseToolKind(kind:MillingToolKind){
    const previousName=tool.name;
    const next=createMillingTool(kind,tool.id);
    tool={...next,name:selectedToolId?previousName:next.name};
    toolContextState=targetOperation?'independent':'free';toolDraftDirty=true;hasUnsavedToolChanges=true;
    transferMessage='';libraryMessage='';
  }
  function patchTool(patch:Partial<MillingTool>){tool={...tool,...patch} as MillingTool;if(toolContextState==='assigned')toolContextState='independent';if(toolContextState!=='unresolved'&&toolContextState!=='pending'){toolDraftDirty=true;hasUnsavedToolChanges=true;}transferMessage=''}
  function numberValue(event:Event){return Number((event.currentTarget as HTMLInputElement).value)}
  function setNumber(field:string,event:Event){
    const value=numberValue(event);if(!Number.isFinite(value))return;
    patchTool({[field]:value} as Partial<MillingTool>);
    if(tool.kind==='v-bit'&&field==='maxDiameterMm')patchTool({diameterMm:value} as Partial<MillingTool>);
  }
  function saveTool(){
    if(!isMillingTool(tool))return;
    const id=selectedToolId??`tool-${Date.now()}`;
    const saved={...tool,id,name:tool.name.trim()||millingToolLabels[tool.kind]} as MillingTool;
    const exists=library.some(item=>item.id===id);
    const savedToDisk=persist(exists?library.map(item=>item.id===id?saved:item):[...library,saved]);
    tool=saved;selectedToolId=id;toolDraftDirty=!savedToDisk;hasUnsavedToolChanges=!savedToDisk;
    if(savedToDisk)libraryMessage=exists?'Werkzeug aktualisiert.':'Werkzeug gespeichert.';
    transferMessage='';
  }
  function loadTool(saved:MillingTool):boolean{if(toolDraftDirty&&!window.confirm('Ungespeicherte Werkzeugänderungen verwerfen und dieses Rechenwerkzeug laden?'))return false;tool={...saved} as MillingTool;selectedToolId=saved.id;toolDraftDirty=false;hasUnsavedToolChanges=false;toolContextState=targetOperation?(assignedToolSnapshotMatches(targetOperation.tool,saved)?'assigned':'independent'):'free';libraryMessage=`${saved.name} in Werkzeugdaten geladen.`;transferMessage='';activeTab='data';return true}
  function editTool(saved:MillingTool){if(loadTool(saved))libraryMessage='Werkzeug zum Bearbeiten geladen.'}
  function deleteTool(id:string){const deletingDirtySelection=selectedToolId===id&&toolDraftDirty;const savedToDisk=persist(library.filter(item=>item.id!==id));if(selectedToolId===id){selectedToolId=null;if(deletingDirtySelection){toolContextState=targetOperation?'independent':'free';toolDraftDirty=true;hasUnsavedToolChanges=true}else{toolDraftDirty=false;hasUnsavedToolChanges=false;if(targetOperation?.tool.id===id)toolContextState='unresolved';else toolContextState=targetOperation?'independent':'free'}}if(savedToDisk)libraryMessage='Werkzeug entfernt.';transferMessage=''}
  function newTool(){if(toolDraftDirty&&!window.confirm('Ungespeicherte Werkzeugänderungen verwerfen und ein neues Rechenwerkzeug anlegen?'))return;selectedToolId=null;tool=createMillingTool('end-mill','tool-draft');toolContextState=targetOperation?'independent':'free';toolDraftDirty=false;hasUnsavedToolChanges=false;activeTab='data';libraryMessage='';transferMessage=''}
  function loadAssignedTool(){
    if(!targetOperation)return;
    if(toolDraftDirty&&!window.confirm('Ungespeicherte Werkzeugänderungen verwerfen und das zugewiesene Werkzeug laden?'))return;
    const resolution=resolveAssignedTool(targetOperation.tool,library,libraryReady);
    if(resolution.status!=='resolved'){toolContextState='unresolved';libraryMessage=assignedToolResolutionMessage(resolution.reason);return;}
    tool={...resolution.tool};selectedToolId=resolution.tool.id;toolContextState='assigned';toolDraftDirty=false;hasUnsavedToolChanges=false;transferMessage='';libraryMessage='';activeTab='data';
  }
  function reloadLibrary(){
    // Explicit confirmation: replacing the editor snapshot discards its draft.
    if(!window.confirm('Werkzeugbibliothek neu laden? Ungespeicherte Werkzeugänderungen werden verworfen.'))return;
    toolContextState=targetOperation?'pending':'free';
    toolDraftDirty=false;hasUnsavedToolChanges=false;
    const ok=reloadAdvisorToolLibrary(localStorage);
    const snapshot=get(advisorToolLibrary);
    library=ok&&snapshot.ready?snapshot.tools.map(item=>({...item})):[];
    selectedToolId=null;
    tool=createMillingTool('end-mill','tool-draft');
    transferMessage='';
    applyAxial=false;applyRadial=false;reviewedContext=null;
    if(targetOperation){const resolution=resolveAssignedTool(targetOperation.tool,library,ok&&snapshot.ready);if(resolution.status==='resolved'){tool={...resolution.tool};selectedToolId=resolution.tool.id;toolContextState='assigned'}else toolContextState='unresolved'}
    libraryMessage=ok&&snapshot.ready?'Werkzeugbibliothek neu geladen. Ungespeicherte Änderungen wurden verworfen.':
      'Neuladen fehlgeschlagen: Bibliothek ungültig oder nicht lesbar. Advisor bleibt gesperrt; gespeicherte Daten wurden nicht verändert.';
  }
  function exportLibrary(){
    const blob=new Blob([serializePortableToolLibrary(library)],{type:'application/json;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url;
    anchor.download=portableToolLibraryFilename();
    anchor.click();
    URL.revokeObjectURL(url);
    libraryMessage=`${library.length} Werkzeug${library.length===1?'':'e'} als JSON exportiert.`;
  }
  async function importLibrary(event:Event){
    const input=event.currentTarget as HTMLInputElement;
    const file=input.files?.[0];
    input.value='';
    if(!file)return;
    let text:string;
    try{text=await file.text()}catch{libraryMessage='Import fehlgeschlagen: Datei konnte nicht gelesen werden.';return}
    const parsed=parsePortableToolLibrary(text);
    if(!parsed.ok){libraryMessage=`Import abgelehnt: ${parsed.error}`;return}
    const existingIds=new Set(library.map(item=>item.id));
    const collision=parsed.tools.find(item=>existingIds.has(item.id));
    if(collision){libraryMessage=`Import abgelehnt: Werkzeug-ID ${collision.id} ist bereits vorhanden. Die Bibliothek wurde nicht verändert.`;return}
    const savedToDisk=persist([...library,...parsed.tools]);
    if(savedToDisk)libraryMessage=`${parsed.tools.length} Werkzeug${parsed.tools.length===1?'':'e'} importiert.`;
  }
  function chooseTargetOperation(event:Event){
    const id=(event.currentTarget as HTMLSelectElement).value;
    if(id)onTargetOperationChange?.(id);
    transferMessage='';
  }
  function selectEngagement(field:'axial'|'radial',checked:boolean){
    if(reviewedContext!==currentContext){applyAxial=false;applyRadial=false;}
    reviewedContext=currentContext;
    if(field==='axial')applyAxial=checked;
    else applyRadial=checked;
  }
  function transferEngagement(){
    if(!onEngagementTransfer||!targetOperation||!targetOperationId||targetOperation.id!==targetOperationId||
      !geometryMatches||!selectionCurrent||transferPreview?.status!=='ready')return;
    onEngagementTransfer({operationId:targetOperation.id,operationSnapshot:JSON.stringify(targetOperation),
      material:$stockMaterial,machineRigidity,applyAxial:selectedAxial,applyRadial:selectedRadial});
    applyAxial=false;applyRadial=false;reviewedContext=null;
  }
  function applyToOperation(){
    if(!onApplyToOperation||!targetOperationId||!calculatorContextReady||!valid||toolTransferBlocked||recommendedRpm==null||recommendedFeed==null||!(calculationDiameter>0))return;
    onApplyToOperation({operationId:targetOperationId,toolId:selectedToolId??'tool-calculator',toolName:tool.name.trim()||millingToolLabels[tool.kind],toolKind:tool.kind,diameterMm:calculationDiameter,feedMmMin:Math.round(recommendedFeed),spindleRpm:Math.round(recommendedRpm),cuttingLengthMm:tool.kind==='end-mill'||tool.kind==='ball-nose'||tool.kind==='fiber-cutter'||tool.kind==='drill'?tool.cuttingLengthMm:(tool.kind==='face-mill'?tool.maxDepthOfCutMm:tool.stickoutMm),stickoutMm:tool.stickoutMm,shaftDiameterMm:tool.kind==='end-mill'||tool.kind==='ball-nose'||tool.kind==='fiber-cutter'||tool.kind==='drill'?tool.shaftDiameterMm:calculationDiameter,holderDiameterMm:tool.holderDiameterMm});
    transferMessage=`Übernommen in ${targetOperationChoice?.label??activeOperationName}: ${millingToolLabels[tool.kind]} · ${materialProfile.label} · Ø ${n(calculationDiameter,2)} mm · ${n(Math.round(recommendedRpm))} 1/min · ${n(Math.round(recommendedFeed))} mm/min.`;
  }
</script>

<div class="tools-page">
  <nav class="tabs" aria-label="Werkzeugbereich">
    <button class:active={activeTab==='data'} onclick={()=>activeTab='data'}>Werkzeugdaten</button>
    <button class:active={activeTab==='calculator'} onclick={()=>activeTab='calculator'}>Drehzahl &amp; Vorschub</button>
    <button class:active={activeTab==='library'} onclick={()=>activeTab='library'}>Werkzeugbibliothek <span class="count">{library.length}</span></button>
  </nav>

  {#if targetOperationId&&operationChoices.length>0}
  <section class="operation-target">
    <div>
      <b>Schnittdaten für Bearbeitung</b>
      <span>{targetOperationChoice?.summary??'Zielbearbeitung wählen'}</span>
      {#if targetOperation}<span><strong>Aktuell zugewiesen:</strong> {targetOperation.tool.name} · Ø {n(targetOperation.tool.diameterMm,2)} mm · {targetOperation.feedMmMin} mm/min · {targetOperation.spindleRpm} 1/min</span>{/if}
      {#if targetOperation}<span class:note-line={toolContextState==='unresolved'} role="status">{toolContextMessage}</span>{/if}
      {#if toolCompatibility}<span class="compatibility" class:compat-pass={toolCompatibility.level==='pass'} class:compat-warn={toolCompatibility.level==='warn'} class:compat-fail={toolCompatibility.level==='fail'}><strong>{toolCompatibility.level.toUpperCase()} · {toolCompatibility.title}:</strong> {toolCompatibility.detail}</span>{/if}
    </div>
    {#if targetOperation&&calculatorContextReady&&!assignedToolMatchesCalculator&&assignedToolResolution?.status==='resolved'}<button class="quiet" onclick={loadAssignedTool}>Zugewiesenes Werkzeug laden</button>{/if}
    <select value={targetOperationId??''} onchange={chooseTargetOperation} aria-label="Zielbearbeitung für Werkzeug und Schnittdaten">
      {#each operationChoices as choice}<option value={choice.id}>{choice.label} · {choice.name}</option>{/each}
    </select>
  </section>
  {/if}

  {#if !calculatorContextReady&&targetOperation&&activeTab!=='library'}
  <section class="context-unavailable" role="status">
    <h3>Kein Rechenwerkzeug geladen</h3>
    <p>{toolContextMessage}</p>
    <p>Es werden keine Schnittdaten oder Empfehlungen mit Ersatzdaten berechnet.</p>
    <div class="placement-grid two"><button class="quiet" onclick={()=>activeTab='library'}>Werkzeugbibliothek öffnen</button><button class="primary-action" onclick={newTool}>Neues unabhängiges Rechenwerkzeug</button></div>
  </section>
  {:else if activeTab==='data'}
  <div class="content-grid">
    <main class="main-column">
      <header class="page-title"><span class="cutter">▥</span><div><h1>Werkzeugdaten</h1><p>Erst den Fräsertyp wählen, dann nur die dafür relevanten technischen Daten erfassen.</p></div></header>
      <p class="section-label">FRÄSERTYP</p>
      {#if targetOperation?.kind==='surface-finishing'}
        <p class="inline-message"><strong>3D Schlichten:</strong> Für diese Bearbeitung ist ausschließlich ein Vollradiusfräser zulässig.</p>
      {/if}
      <section class="type-card">
        <div class="type-grid">
          {#each millingToolKinds as kind}
            <button
              class:active={tool.kind===kind}
              aria-pressed={tool.kind===kind}
              disabled={targetOperation?.kind==='surface-finishing'&&kind!=='ball-nose'}
              title={targetOperation?.kind==='surface-finishing'&&kind!=='ball-nose'?'3D Schlichten erlaubt ausschließlich Vollradiusfräser.':undefined}
              onclick={()=>chooseToolKind(kind)}
            ><b>{millingToolLabels[kind]}</b><span>{millingToolDescriptions[kind]}</span></button>
          {/each}
        </div>
      </section>

      <p class="section-label">TECHNISCHE DATEN</p>
      <section class="name-card">
        <b class="field-label">Werkzeugname</b>
        <div class="name-row">
          <input type="text" value={tool.name} oninput={e=>patchTool({name:(e.currentTarget as HTMLInputElement).value})}/>
          <button class="quiet" onclick={newTool}>Neu</button>
          <button class="primary-action" onclick={saveTool}>{selectedToolId?'Aktualisieren':'In Bibliothek speichern'}</button>
        </div>
      </section>

      <div class="adaptive-grid">
        <section class="field-card"><div class="field-block"><b>{tool.kind==='v-bit'?'Maximal-Ø':'Werkzeug-Ø'} (d)</b><span class="input-line"><input class="numeric-input" type="number" min="0.1" step="0.1" value={tool.kind==='v-bit'?tool.maxDiameterMm:tool.diameterMm} oninput={e=>setNumber(tool.kind==='v-bit'?'maxDiameterMm':'diameterMm',e)}/><em>mm</em></span></div></section>
        <section class="field-card"><div class="field-block"><b>{tool.kind==='face-mill'?'Schneiden / Platten':'Schneidenzahl'} (z)</b><span class="input-line"><input class="numeric-input" type="number" min="1" step="1" value={tool.flutes} oninput={e=>setNumber('flutes',e)}/><em>Z</em></span></div></section>
        <section class="field-card"><div class="field-block"><b>Zahnvorschub (fz)</b><span class="input-line"><input class="numeric-input" type="number" min=".001" step=".005" value={tool.chipLoadMm} oninput={e=>setNumber('chipLoadMm',e)}/><em>mm</em></span><small>Werkzeug-Basiswert; Materialfaktor folgt im Rechner.</small></div></section>

        {#if tool.kind==='end-mill'||tool.kind==='ball-nose'||tool.kind==='fiber-cutter'||tool.kind==='drill'}
          <section class="field-card"><div class="field-block"><b>Schneidenlänge</b><span class="input-line"><input class="numeric-input" type="number" min="0.1" step="0.1" value={tool.cuttingLengthMm} oninput={e=>setNumber('cuttingLengthMm',e)}/><em>mm</em></span></div></section>
          <section class="field-card"><div class="field-block"><b>Schaft-Ø</b><span class="input-line"><input class="numeric-input" type="number" min="0.1" step="0.1" value={tool.shaftDiameterMm} oninput={e=>setNumber('shaftDiameterMm',e)}/><em>mm</em></span></div></section>
          {#if tool.kind==='drill'}<section class="field-card"><div class="field-block"><b>Spitzenwinkel</b><span class="input-line"><input class="numeric-input" type="number" min="1" max="179" step="1" value={tool.pointAngleDeg} oninput={e=>setNumber('pointAngleDeg',e)}/><em>°</em></span><small>Typischer Spiralbohrer: 118°; Anbohrer können abweichen.</small></div></section>{/if}
          {#if tool.kind==='ball-nose'}<section class="field-card readonly"><div class="field-block"><b>Kugelradius</b><strong>R {n(tool.diameterMm/2,2)} mm</strong><small>Wird aus dem Werkzeugdurchmesser abgeleitet.</small></div></section>{/if}
        {:else if tool.kind==='face-mill'}
          <section class="field-card"><div class="field-block"><b>Max. Schnitttiefe (ap)</b><span class="input-line"><input class="numeric-input" type="number" min="0.05" step="0.1" value={tool.maxDepthOfCutMm} oninput={e=>setNumber('maxDepthOfCutMm',e)}/><em>mm</em></span><small>Technische Werkzeuggrenze, keine automatische CAM-Zustellung.</small></div></section>
        {:else}
          <section class="field-card"><div class="field-block"><b>Spitzenwinkel</b><span class="input-line"><input class="numeric-input" type="number" min="1" max="179" step="1" value={tool.angleDeg} oninput={e=>setNumber('angleDeg',e)}/><em>°</em></span></div></section>
          <section class="field-card"><div class="field-block"><b>Spitzen-Ø</b><span class="input-line"><input class="numeric-input" type="number" min="0.01" step="0.05" value={tool.tipDiameterMm} oninput={e=>setNumber('tipDiameterMm',e)}/><em>mm</em></span></div></section>
        {/if}
        <section class="field-card"><div class="field-block"><b>Auskragung</b><span class="input-line"><input class="numeric-input" type="number" min="0.1" step="0.1" value={tool.stickoutMm} oninput={e=>setNumber('stickoutMm',e)}/><em>mm</em></span><small>Werkzeugspitze bis Unterkante Spannzange/Halter; wird von der Reichweitenprüfung verwendet.</small></div></section>
        <section class="field-card"><div class="field-block"><b>Halter-Ø</b><span class="input-line"><input class="numeric-input" type="number" min="0.1" step="0.1" value={tool.holderDiameterMm} oninput={e=>setNumber('holderDiameterMm',e)}/><em>mm</em></span><small>Konservativer Außendurchmesser von Spannzange bzw. Halter für die Kollisionsprüfung.</small></div></section>
      </div>

      <section class="recognized"><span>✓</span><div><b>{millingToolLabels[tool.kind]}</b><p>{toolGeometrySummary(tool)} · {tool.flutes} Schneide{tool.flutes===1?'':'n'}</p></div></section>
      {#if libraryMessage}<p class="inline-message">{libraryMessage}</p>{/if}
      <button class="formula-toggle" onclick={()=>formulaOpen=!formulaOpen}><span>☷ &nbsp; Formeln &amp; Erklärung</span><b>{formulaOpen?'⌃':'⌄'}</b></button>
      {#if formulaOpen}<section class="formula"><code>n = (vc × 1000) / (π × d)</code><code>fz_material = fz_werkzeug × Materialfaktor</code><code>vf = n × z × fz_material</code><p>Werkzeugdaten trennen Werkzeuggeometrie und Schnittdaten. Der Werkzeugtyp definiert die erforderlichen Geometriefelder; Material und Maschinenlimit beeinflussen anschließend die Schnittdaten.</p></section>{/if}
    </main>

    <aside class="side-column">
      <section class="results"><div class="result-head"><b>AKTUELLER RECHENSTAND</b><span class:warning={!valid||!insideProfile}>{!valid?'Keine gültige Berechnung':insideProfile?'✓ Im Maschinenprofil':'↘ Maschinenlimit aktiv'}</span></div><div class="result-values"><div><p>Drehzahl (n)</p><strong>{n(recommendedRpm)} <small>1/min</small></strong></div><div><p>Vorschub (vf)</p><strong>{n(recommendedFeed)} <small>mm/min</small></strong></div></div></section>
      <section class="card"><h3>Aktiver Fräsertyp</h3><div class="kv"><span>Typ</span><b>{millingToolLabels[tool.kind]}</b></div><p class="body-copy">{millingToolDescriptions[tool.kind]}</p></section>
      <section class="card"><h3>Werkstoffkontext</h3><div class="kv"><span>Rohling</span><b>{materialProfile.label}</b></div><div class="kv"><span>vc Startprofil</span><b>{n(materialProfile.cuttingSpeedMMin)} m/min</b></div><div class="kv"><span>fz-Faktor</span><b>{n(materialProfile.chipLoadFactor,2)}</b></div></section>
      <section class="card"><h3>Nächster Schritt</h3><p class="body-copy">Werkzeug speichern oder zu <b>Drehzahl &amp; Vorschub</b> wechseln. Dort werden Fräser, Werkstoff und Maschinenlimits zusammengeführt.</p><button class="wide-button" onclick={()=>activeTab='calculator'}>Drehzahl &amp; Vorschub öffnen →</button></section>
    </aside>
  </div>

  {:else if activeTab==='calculator'}
  <div class="content-grid">
    <main class="main-column">
      <header class="page-title"><span class="calc-icon">∑</span><div><h1>Drehzahl &amp; Vorschub</h1><p>{millingToolLabels[tool.kind]}, Werkstoff und reale Maschinenlimits getrennt betrachten.</p></div></header>
      <p class="section-label">ZERSPANUNGSDATEN · {materialProfile.label.toUpperCase()}</p>
      <div class="two-cards">
        <section class="field-card"><div class="field-block"><b>Schnittgeschwindigkeit (vc)</b><span class="input-line"><input class="numeric-input" type="number" min="1" step="5" bind:value={cuttingSpeed}/><em>m/min</em></span><small>Startwert aus {materialProfile.label}; bewusst überschreibbar.</small></div></section>
        <section class="field-card"><div class="field-block"><b>Zahnvorschub Werkzeug (fz)</b><span class="input-line"><input class="numeric-input" type="number" min=".001" step=".005" value={tool.chipLoadMm} oninput={e=>setNumber('chipLoadMm',e)}/><em>mm</em></span><small>Wirksam für {materialProfile.label}: {n(effectiveChipLoad,3)} mm/Z.</small></div></section>
      </div>
      {#if tool.kind==='v-bit'}<p class="note-line">Beim V-Fräser erfolgt die Schnittdatenrechnung mit dem maximalen Werkzeugdurchmesser. Eine tiefenabhängige wirksame Schneidenbreite folgt erst mit einer V-Carve-Strategie.</p>{/if}
      {#if valid&&calculated}<section class="hero-result"><div><span>Rechnerisch</span><strong>{n(calculated.spindleRpm)} <small>1/min</small></strong><small>{n(calculated.feedMmMin)} mm/min</small></div><div class="arrow">→</div><div><span>Für Maschinenprofil</span><strong>{n(recommendedRpm)} <small>1/min</small></strong><small>{n(recommendedFeed)} mm/min</small></div></section>{:else}<p class="note-line" role="status">Keine gültige Schnittdatenberechnung. Werkzeugdaten und Eingaben prüfen.</p>{/if}
      <section class="card machine-wide"><h3>Maschinenprofil <small>(optional, aber sichtbar)</small></h3><div class="machine-fields"><label>Max. Drehzahl <span class="mini-input"><input class="machine-input" type="number" min="1" step="500" bind:value={maxSpindleRpm}/><em>1/min</em></span></label><label>Max. Vorschub (XY) <span class="mini-input"><input class="machine-input" type="number" min="1" step="100" bind:value={maxFeedMmMin}/><em>mm/min</em></span></label></div><div class="presets"><button class:active={maxSpindleRpm===12000} onclick={()=>setSpindlePreset(12000)}>12.000</button><button class:active={maxSpindleRpm===18000} onclick={()=>setSpindlePreset(18000)}>18.000</button><button class:active={maxSpindleRpm===24000} onclick={()=>setSpindlePreset(24000)}>24.000</button><button class:active={maxSpindleRpm===30000} onclick={()=>setSpindlePreset(30000)}>30.000</button></div><p class="status" class:warning={!valid||!insideProfile}>{!valid?'Werkzeugdaten oder Eingaben prüfen.':insideProfile?'✓ Rechnerische Werte liegen innerhalb der Maschinenlimits.':'Maschinenlimit reduziert die rechnerischen Werte.'}</p></section>
    </main>
    <aside class="side-column">
      <section class="results"><div class="result-head"><b>EMPFOHLENE EINSTELLUNGEN</b><span class:warning={!valid||!insideProfile}>{!valid?'Keine gültige Berechnung':insideProfile?'✓ Im Maschinenprofil':'↘ Maschinenlimit aktiv'}</span></div><div class="result-values"><div><p>Drehzahl</p><strong>{n(recommendedRpm)} <small>1/min</small></strong></div><div><p>Vorschub</p><strong>{n(recommendedFeed)} <small>mm/min</small></strong></div></div></section>
      <section class="card" aria-label="Bearbeitungsempfehlung">
        <h3>Radiale und axiale Zustellung · Orientierung</h3>
        <label>Maschinensteifigkeit (manuelle Einschätzung)
          <select bind:value={machineRigidity} aria-label="Maschinensteifigkeit" style="display:block;margin-top:7px;max-width:100%;padding:7px">
            <option value="light">Leicht / Hobby-CNC</option>
            <option value="medium">Mittel</option>
            <option value="rigid">Steif</option>
          </select>
        </label>
        {#if !targetOperation}
          <p class="body-copy">Bitte zuerst eine Bearbeitung auswählen.</p>
        {:else if engagementAdvice?.status==='advisory'&&engagementAdvice.radial&&engagementAdvice.axial}
          <div class="kv"><span>ae Startwert</span><b>{n(engagementAdvice.radial.preferredMm,3)} mm</b></div>
          <p class="body-copy">Bereich: {n(engagementAdvice.radial.minMm,3)}–{n(engagementAdvice.radial.maxMm,3)} mm</p>
          <div class="kv"><span>ap Startwert</span><b>{n(engagementAdvice.axial.preferredMm,3)} mm</b></div>
          <p class="body-copy">Bereich: {n(engagementAdvice.axial.minMm,3)}–{n(engagementAdvice.axial.maxMm,3)} mm</p>
          {#if axialCheck}<p class="body-copy">Aktuelle Z-Zustellung: {axialCheck.level.toUpperCase()} – {axialCheck.messages[0]}</p>{/if}
          {#if radialCheck}<p class="body-copy">Bahnabstand-Vergleich: {radialCheck.level.toUpperCase()} – {radialCheck.messages[0]}</p>{/if}
          {#if displayedChip?.status==='advisory'}
            <p class="body-copy">Idealisierte Spanungsdicke bei ae-Startwert: {n(displayedChip.estimatedMaxChipThicknessMm,4)} mm. Kein tatsächlicher Materialkontakt-Nachweis.</p>
          {/if}
          <p class="note-line">Der Bahnabstand ist nicht zwingend der tatsächliche radiale Eingriff (ae). Helix-Zustellung pro Umdrehung ist kein gewöhnliches ap. Die Werte werden nicht automatisch übernommen. Bestehende NC- und Preflight-Prüfungen bleiben maßgeblich.</p>
        {:else}
          <p class="body-copy">{engagementAdvice?.notes[0]??'Für diese Werkzeug- und Operationskombination liegen noch keine Empfehlungen vor.'}</p>
        {/if}
      </section>
      {#if targetOperation&&engagementAdvice?.status==='advisory'&&onEngagementTransfer}
        <section class="apply-card" aria-label="Zustellungsempfehlungen übernehmen">
          <h3>Zustellungen ausdrücklich übernehmen</h3>
          {#if !geometryMatches}<p class="note-line">Bitte Werkzeugtyp, Durchmesser und Schneidenlänge mit der Zieloperation abgleichen. Ohne identische Werkzeuggeometrie ist die Übernahme gesperrt.</p>{/if}
          <label style="display:block;margin:9px 0"><input type="checkbox" checked={selectedAxial} onchange={e=>selectEngagement('axial',e.currentTarget.checked)} disabled={!geometryMatches||!axialAllowed}/> ap als Zustellung übernehmen</label>
          <label style="display:block;margin:9px 0"><input type="checkbox" checked={selectedRadial} onchange={e=>selectEngagement('radial',e.currentTarget.checked)} disabled={!geometryMatches||!radialAllowed}/> ae-Startwert in Bahnabstand umrechnen</label>
          {#if helixDepth}<p class="note-line">Helix: axiale Zustellung pro Umdrehung wird nicht überschrieben.</p>{/if}
          {#if transferPreview?.status==='unavailable'&&(selectedAxial||selectedRadial)}
            <p class="note-line">{transferPreview.reason}</p>
          {/if}
          <p class="body-copy">Nur gewählte Felder werden nach erneuter Prüfung übernommen. Keine Werkzeug-/Drehzahl-/Vorschubübernahme und keine Fertigungsfreigabe. Bahnabstand ist nicht tatsächlicher radialer Eingriff (ae).</p>
          <button class="primary-action apply-button" disabled={!geometryMatches||transferPreview?.status!=='ready'} onclick={transferEngagement}>Ausgewählte Zustellungen übernehmen</button>
        </section>
      {/if}
      <section class="card"><h3>Rechenwerkzeug</h3><div class="kv"><span>Typ</span><b>{millingToolLabels[tool.kind]}</b></div><div class="kv"><span>Name</span><b>{tool.name}</b></div><div class="kv"><span>Rechen-Ø</span><b>{n(calculationDiameter,2)} mm</b></div><div class="kv"><span>Schneiden</span><b>{tool.flutes}</b></div><div class="kv"><span>fz Werkzeug</span><b>{n(tool.chipLoadMm,3)} mm</b></div><div class="kv"><span>fz wirksam</span><b>{n(effectiveChipLoad,3)} mm</b></div></section>
      {#if targetOperationId&&onApplyToOperation}<section class="apply-card"><div><h3>{targetOperationChoice?`In ${targetOperationChoice.label} übernehmen`:'Bearbeitung wählen'}</h3><p>Ziel: <b>{targetOperationChoice?.name??activeOperationName}</b></p><p>Übernommen werden Werkzeugname, Fräsertyp, Rechen-Ø sowie die aus <b>{materialProfile.label}</b> berechnete Drehzahl und der Vorschub. Eintauchvorschub, Zustellung und weitere CAM-Parameter bleiben bewusst Eigentum der Bearbeitung.</p>{#if toolCompatibility}<p class="compatibility" class:compat-pass={toolCompatibility.level==='pass'} class:compat-warn={toolCompatibility.level==='warn'} class:compat-fail={toolCompatibility.level==='fail'}><strong>{toolCompatibility.level.toUpperCase()}:</strong> {toolCompatibility.detail}</p>{/if}</div><button class="primary-action apply-button" disabled={toolTransferBlocked||recommendedRpm==null||recommendedFeed==null} onclick={applyToOperation}>Werkzeug &amp; Schnittdaten übernehmen</button>{#if transferMessage}<p class="transfer-message">✓ {transferMessage}</p>{/if}</section>{/if}
      <section class="card"><h3>Werkstoff des Rohlings</h3><div class="material-grid">{#each materialKinds as material}<button class:active={$stockMaterial===material} aria-pressed={$stockMaterial===material} onclick={()=>chooseMaterial(material)}>{materialProfiles[material].shortLabel}</button>{/each}</div><div class="material-summary"><b>{materialProfile.label}</b><span>vc {n(materialProfile.cuttingSpeedMMin)} m/min · fz-Faktor {n(materialProfile.chipLoadFactor,2)}</span></div></section>
    </aside>
  </div>

  {:else}
  <div class="library-page">
    <header class="library-head"><div><h1>Werkzeugbibliothek</h1><p>Fräser mit Typ und typabhängiger Geometrie lokal speichern und wiederverwenden.</p></div><div class="library-head-actions"><input class="import-file" bind:this={importInput} type="file" accept=".json,application/json" onchange={importLibrary}/><button class="quiet" onclick={reloadLibrary}>Bibliothek neu laden</button><button class="quiet" onclick={()=>importInput?.click()}>JSON importieren</button><button class="quiet" disabled={library.length===0} onclick={exportLibrary}>JSON exportieren</button><button class="primary-action" onclick={newTool}>+ Neues Werkzeug</button></div></header>
    {#if library.length===0}
      <section class="library-empty"><strong>Noch keine Werkzeuge gespeichert.</strong><p>Lege unter „Werkzeugdaten“ dein erstes Werkzeug an.</p><button class="wide-button" onclick={()=>activeTab='data'}>Werkzeug anlegen →</button></section>
    {:else}
      <div class="library-grid">
        {#each library as saved}
          <article class:selected={selectedToolId===saved.id} class="tool-card">
            <div class="tool-card-head"><span class="tool-chip">{millingToolLabels[saved.kind]}</span><button class="delete" title="Werkzeug löschen" onclick={()=>deleteTool(saved.id)}>×</button></div>
            <h3>{saved.name}</h3><p>{toolGeometrySummary(saved)}</p><small>{saved.flutes} Schneide{saved.flutes===1?'':'n'} · fz {n(saved.chipLoadMm,3)} mm</small>
            <div class="tool-actions"><button onclick={()=>editTool(saved)}>Bearbeiten</button><button class="primary-action" onclick={()=>loadTool(saved)}>Auswählen</button></div>
          </article>
        {/each}
      </div>
    {/if}
    {#if libraryMessage}<p class="inline-message library-msg">{libraryMessage}</p>{/if}
    <section class="hint library-hint"><b>Werkzeugtyp</b><p>Ältere Bibliothekswerkzeuge ohne Typ werden einmalig als Schaftfräser migriert. Werkstoffdaten bleiben weiterhin getrennt und gehören zum Rohling.</p></section>
  </div>
  {/if}
</div>

<style>.compatibility{display:block;margin-top:5px;font-size:.7rem;line-height:1.35}.compat-pass{color:#2f6b4d}.compat-warn{color:#8a641f}.compat-fail{color:#9a3e35}.operation-target .compatibility strong{font-size:inherit}
.operation-target{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:12px 0 18px;padding:11px 13px;border:1px solid #deded8;border-radius:8px;background:#f7f7f4}.operation-target div{display:grid;gap:3px}.operation-target b{font-size:.76rem;color:#424a46}.operation-target span{font-size:.7rem;color:#747a76}.operation-target select{min-width:240px;max-width:48%;border:1px solid #d3d5d0;border-radius:7px;background:#fff;padding:7px 9px;color:#424a46}
.context-unavailable{width:min(760px,100%);box-sizing:border-box;margin:22px auto;padding:18px;border:1px solid #dfe1dc;border-radius:11px;background:#fff}.context-unavailable h3{margin:0 0 8px}.context-unavailable p{color:#59605c;line-height:1.45}

:global(.workspace:has(.tools-page)){grid-template-columns:minmax(0,1fr)!important;min-width:0!important}
:global(.workspace:has(.tools-page)>.viewport){display:none!important}
:global(.workspace:has(.tools-page)>.inspector){display:block!important;width:auto!important;min-width:0!important;padding:0!important;border-left:0!important;overflow:auto!important;background:#fbfbf9!important}
.tools-page{box-sizing:border-box;width:100%;min-width:0;min-height:100%;padding:0 34px 30px;color:#202622;font-size:13px}.tabs{height:60px;display:flex;align-items:end;gap:38px;border-bottom:1px solid #dddeda}.tabs button{padding:0 10px 15px;border:0;background:transparent;font:inherit;cursor:pointer;color:#626964}.tabs button.active{font-weight:700;color:#202622;border-bottom:2px solid #275b3d}.count{display:inline-grid;place-items:center;min-width:18px;height:18px;margin-left:5px;border-radius:999px;background:#eef1ec;font-size:10px}.content-grid{display:grid;grid-template-columns:minmax(520px,1.05fr) minmax(430px,.95fr);gap:30px;width:min(1260px,100%);margin:22px auto 0}.main-column{padding-right:28px;border-right:1px solid #e0e1dc;min-width:0}.page-title{display:flex;align-items:center;gap:15px}.page-title h1,.library-head h1{margin:0;font-size:27px}.page-title p,.library-head p{margin:5px 0;color:#656b67}.cutter{font-size:36px;transform:rotate(90deg)}.calc-icon{display:grid;place-items:center;width:42px;height:42px;border:1px solid #ccd2cb;border-radius:9px;font-size:23px}.section-label{margin:28px 0 12px;font-weight:700;letter-spacing:.06em}.type-card,.field-card,.card,.results,.recognized,.hint,.formula,.name-card,.hero-result,.library-empty,.tool-card,.apply-card{border:1px solid #dfe1dc;border-radius:11px;background:#fff}.type-card{padding:10px}.type-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.type-grid button{display:grid;gap:5px;text-align:left;padding:14px;border:1px solid #d7dbd5;border-radius:8px;background:#fff;color:#303833;cursor:pointer}.type-grid button span{font-size:11px;line-height:1.4;color:#6b716d}.type-grid button.active{border-color:#6f8c78;background:#f1f6ef;box-shadow:inset 0 0 0 1px #b5c9b9}.name-card{padding:18px;margin-bottom:14px}.field-label{display:block;margin-bottom:10px}.name-row{display:grid;grid-template-columns:minmax(250px,1fr) auto auto;gap:10px;align-items:center}.name-row input{width:100%;min-width:0;height:42px;padding:0 13px;border:1px solid #cfd3cd;border-radius:7px;background:#fff;font-size:14px}.quiet,.primary-action,.wide-button,.tool-actions button,.delete{height:42px;border:1px solid #d5d9d3;border-radius:7px;background:#fff;padding:0 14px;color:#354039;cursor:pointer;white-space:nowrap}.primary-action{background:#285f40;color:#fff;border-color:#285f40}.primary-action:disabled{background:#dfe5df;border-color:#dfe5df;color:#78807a;cursor:not-allowed}.adaptive-grid,.two-cards{display:grid;grid-template-columns:1fr 1fr;gap:14px}.field-card{padding:18px}.field-card small{color:#656b67}.field-card.readonly{background:#f7f8f5}.field-block{display:grid;gap:12px;min-width:0}.input-line,.mini-input{display:grid;grid-template-columns:minmax(150px,210px) auto;align-items:center;gap:10px}.numeric-input,.machine-input{box-sizing:border-box!important;width:100%!important;min-width:140px!important;height:44px!important;padding:0 12px!important;border:1px solid #cfd3cd!important;border-radius:7px!important;background:#fff!important;text-align:left!important;font-size:16px!important;font-weight:650!important;font-variant-numeric:tabular-nums!important}.input-line em,.mini-input em{font-style:normal;white-space:nowrap}.recognized{display:flex;gap:14px;align-items:center;margin-top:14px;padding:18px;background:#f1f7ed;border-color:#d6e5ce}.recognized>span{display:grid;place-items:center;width:28px;height:28px;border:2px solid #2e704b;border-radius:50%;color:#2e704b;font-weight:700}.recognized p{margin:5px 0 0}.inline-message{margin:10px 0 0;padding:9px 11px;border-radius:7px;background:#eef6ea;color:#2d6342}.formula-toggle{width:100%;height:50px;display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding:0 18px;border:1px solid #dfe1dc;border-radius:10px;background:#fff;cursor:pointer}.formula{display:grid;gap:8px;margin-top:8px;padding:14px}.formula code{padding:7px;background:#f5f5f2;border-radius:5px}.formula p{margin:0;color:#666}.side-column{display:grid;align-content:start;gap:12px;min-width:0}.results{padding:18px;background:#f0f7eb;border-color:#d4e5cc}.result-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.result-head>span,.status{padding:6px 9px;border-radius:7px;background:#e0efda;color:#28623f;font-size:11px}.warning{background:#f8edd1!important;color:#76591f!important}.result-values{display:grid;grid-template-columns:1fr 1fr;margin-top:14px}.result-values>div+div{border-left:1px solid #cfdcc8;padding-left:24px}.result-values p{margin:0 0 8px}.result-values strong{font-size:27px;color:#255c3d}.result-values small,.hero-result small{font-size:11px}.card{padding:16px;min-width:0}.card h3,.apply-card h3{margin:0 0 13px;font-size:14px}.body-copy{line-height:1.55;color:#59605c}.wide-button{width:100%;margin-top:10px}.material-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}.material-grid button,.presets button{padding:8px;border:1px solid #d8dad5;border-radius:6px;background:#fff;cursor:pointer}.material-grid button.active{background:#e9ece8;border-color:#59675f}.material-summary{display:grid;gap:3px;margin-top:10px;padding:9px 10px;border-radius:7px;background:#f3f5f1}.material-summary span{font-size:11px;color:#626963}.machine-wide{margin-top:14px}.machine-fields{display:grid;grid-template-columns:1fr 1fr;gap:16px}.presets{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px}.presets button.active{background:#285f40;color:#fff;border-color:#285f40}.status{margin:12px 0 0}.kv{display:flex;justify-content:space-between;gap:12px;margin:10px 0}.hint{padding:14px 16px;background:#f1f6fb;border-color:#cbdced;color:#275d9b}.hint p{margin:7px 0 0;color:#303b43;line-height:1.45}.hero-result{display:grid;grid-template-columns:1fr auto 1fr;gap:16px;align-items:center;margin-top:14px;padding:22px;background:#f5f8f2}.hero-result>div:not(.arrow){display:grid;gap:7px}.hero-result strong{font-size:26px;color:#285f40}.arrow{font-size:25px;color:#8c948f}.apply-card{padding:16px;background:#f8faf7;border-color:#cfdacf}.apply-card p{margin:6px 0;color:#59605c;line-height:1.45}.apply-button{width:100%;margin-top:10px}.transfer-message{padding:9px 11px!important;border-radius:7px;background:#e9f4e5;color:#28623f!important}.note-line{padding:10px 12px;border-radius:8px;background:#f7f4ea;color:#6b5b2e;font-size:11px;line-height:1.45}.library-page{width:min(1180px,100%);margin:0 auto;padding:28px 0}.library-head{display:flex;align-items:center;justify-content:space-between;gap:18px;margin-bottom:22px}.library-head-actions{display:flex;gap:8px;align-items:center}.import-file{display:none}.library-head-actions .quiet:disabled{opacity:.45;cursor:not-allowed}.library-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.tool-card{padding:16px}.tool-card.selected{border-color:#76947d;background:#f5f8f3}.tool-card-head{display:flex;align-items:center;justify-content:space-between}.tool-chip{padding:5px 8px;border-radius:999px;background:#eef2ed;font-size:11px;font-weight:700}.delete{padding:0 8px;border:0;background:transparent;font-size:18px;color:#8b5d58}.tool-card h3{margin:16px 0 6px}.tool-card p{margin:0 0 6px;color:#69706b;line-height:1.4}.tool-card small{color:#69706b}.tool-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:16px}.library-empty{padding:26px;text-align:center}.library-empty p{color:#666d68}.library-msg{max-width:520px}.library-hint{margin-top:20px}
@media(max-width:1180px){.tools-page{padding-inline:18px}.content-grid{grid-template-columns:1fr;max-width:820px}.main-column{padding-right:0;border-right:0}.library-grid{grid-template-columns:1fr 1fr}.name-row{grid-template-columns:minmax(220px,1fr) auto}.name-row .primary-action{grid-column:1/-1;width:100%}}
@media(max-width:820px){.tabs{gap:12px;overflow:auto}.type-grid,.adaptive-grid,.two-cards,.machine-fields{grid-template-columns:1fr}.name-row{grid-template-columns:1fr 1fr}.name-row input{grid-column:1/-1}.name-row .primary-action{grid-column:1/-1}.library-grid{grid-template-columns:1fr}.library-head{align-items:flex-start;flex-direction:column}.presets{grid-template-columns:1fr 1fr}.result-values{grid-template-columns:1fr}.result-values>div+div{border-left:0;border-top:1px solid #cfdcc8;padding:14px 0 0;margin-top:14px}}
</style>
