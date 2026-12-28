import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const vite = await createServer({
  configFile: false,
  plugins: [svelte()],
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }
});

try {
  const { render } = await vite.ssrLoadModule('svelte/server');
  const { default: Calculator } = await vite.ssrLoadModule('/src/lib/FeedsSpeedsCalculator.svelte');
  const libraryStore = await vite.ssrLoadModule('/src/lib/advisorToolLibrary.ts');
  const toolTypes = await vite.ssrLoadModule('/src/lib/toolTypes.ts');
  const toolContext = await vite.ssrLoadModule('/src/lib/assignedToolContext.ts');
  const feedsSpeeds = await vite.ssrLoadModule('/src/lib/feedsSpeeds.ts');
  const material = await vite.ssrLoadModule('/src/lib/materialContext.ts');
  const types = await vite.ssrLoadModule('/src/lib/types.ts');
  const app = fs.readFileSync('src/App.svelte', 'utf8');
  const wrapper = fs.readFileSync('src/lib/FeedsSpeedsCalculator.svelte', 'utf8');
  const core = fs.readFileSync('src/lib/FeedsSpeedsCalculatorCore.svelte', 'utf8');

  const assigned3 = {
    ...toolTypes.createMillingTool('end-mill', 'tool-assigned-3'),
    name: 'Schaftfräser 3 mm', diameterMm: 3, flutes: 3, chipLoadMm: 0.06,
    cuttingLengthMm: 12, shaftDiameterMm: 3, stickoutMm: 20, holderDiameterMm: 20
  };
  const calculator6 = toolTypes.createMillingTool('end-mill', 'tool-library-6');
  calculator6.name = 'Schaftfräser 6 mm';
  const operation3 = {
    ...types.defaultDrillOperation,
    id: 'drill-3mm', method: 'helical-mill',
    tool: { id: assigned3.id, name: assigned3.name, kind: assigned3.kind,
      diameterMm: assigned3.diameterMm, cuttingLengthMm: assigned3.cuttingLengthMm,
      stickoutMm: assigned3.stickoutMm, shaftDiameterMm: assigned3.shaftDiameterMm,
      holderDiameterMm: assigned3.holderDiameterMm }
  };
  const beforeOperation = JSON.stringify(operation3);

  const resolved = toolContext.resolveAssignedTool(operation3.tool, [assigned3, calculator6], true);
  assert.equal(resolved.status, 'resolved');
  assert.equal(resolved.tool.id, 'tool-assigned-3');
  assert.equal(resolved.tool.diameterMm, 3);
  assert.equal(resolved.tool.flutes, 3);
  assert.equal(resolved.tool.chipLoadMm, 0.06);
  assert.deepEqual(toolContext.resolveAssignedTool(operation3.tool, [calculator6], true), { status: 'unavailable', reason: 'tool-not-found' });
  assert.deepEqual(toolContext.resolveAssignedTool(operation3.tool, [assigned3], false), { status: 'unavailable', reason: 'library-unavailable' });
  assert.equal(toolContext.resolveAssignedTool(operation3.tool, [assigned3, { ...assigned3 }], true).reason, 'tool-id-ambiguous');
  assert.equal(toolContext.resolveAssignedTool(operation3.tool, [{ ...assigned3, diameterMm: 4, shaftDiameterMm: 4 }], true).reason, 'diameter-mismatch');
  assert.equal(toolContext.resolveAssignedTool(operation3.tool, [{ ...assigned3, kind: 'ball-nose' }], true).reason, 'tool-kind-mismatch');
  assert.equal(toolContext.resolveAssignedTool(operation3.tool, [{ ...assigned3, cuttingLengthMm: 14 }], true).reason, 'geometry-mismatch');
  assert.equal(toolContext.resolveAssignedTool(operation3.tool, [{ ...assigned3, holderDiameterMm: 25 }], true).reason, 'geometry-mismatch');
  assert.equal(toolContext.resolveAssignedTool({ ...operation3.tool, kind: undefined, cuttingLengthMm: undefined, shaftDiameterMm: undefined, stickoutMm: undefined, holderDiameterMm: undefined }, [assigned3], true).status, 'resolved', 'missing optional snapshot fields are not treated as contradictions');
  assert.equal(toolContext.resolveAssignedTool({ ...operation3.tool, id: 'different-id', name: assigned3.name }, [calculator6], true).reason, 'tool-not-found', 'same-name/same-diameter tools never replace a different ID');
  assert.equal(toolContext.resolveAssignedTool(operation3.tool, [{ id: assigned3.id, kind: 'end-mill' }], true).reason, 'invalid-library-tool');

  const faceMill = toolTypes.createMillingTool('face-mill', 'face-a');
  assert.equal(toolContext.assignedToolSnapshotMatches({ id: faceMill.id, name: faceMill.name,
    kind: faceMill.kind, diameterMm: faceMill.diameterMm, cuttingLengthMm: faceMill.maxDepthOfCutMm,
    stickoutMm: faceMill.stickoutMm, holderDiameterMm: faceMill.holderDiameterMm }, faceMill), true,
  'face-mill snapshot cuttingLengthMm retains its maxDepthOfCut meaning');
  const vBit = toolTypes.createMillingTool('v-bit', 'v-a');
  assert.equal(toolContext.assignedToolSnapshotMatches({ id: vBit.id, name: vBit.name, kind: vBit.kind,
    diameterMm: vBit.maxDiameterMm, cuttingLengthMm: vBit.stickoutMm, stickoutMm: vBit.stickoutMm,
    shaftDiameterMm: vBit.maxDiameterMm, holderDiameterMm: vBit.holderDiameterMm }, vBit), true,
  'V-bit snapshot fields retain the effective max-diameter and stickout mapping');
  console.log('PASS 011-R5b-A2: assigned-tool resolver checks identity, complete records, conflicts, optional fields, and tool-specific geometry semantics');

  libraryStore.publishAdvisorToolLibrary([assigned3, calculator6]);
  material.stockMaterial.set('wood-mdf');
  const rendered = render(Calculator, { props: {
    operation: operation3, operationId: operation3.id,
    operationLabel: 'Helixfräsen · Bohrungen', machineRigidity: 'light',
    operationChoices: [{ id: operation3.id, label: 'Helixfräsen', name: operation3.name, summary: 'DXF-Bohrungen · Ø 3 mm' }]
  } }).body;
  assert.match(rendered, /Zugewiesenes Werkzeug geladen\./);
  assert.match(rendered, /Werkzeug-Ø \(d\)/);
  assert.match(rendered, /value="Schaftfräser 3 mm"/);
  assert.match(rendered, /Schaftfräser 3 mm/);
  assert.match(rendered, /18\.000/);
  assert.doesNotMatch(rendered, /Schaftfräser 6 mm/);
  assert.equal(JSON.stringify(operation3), beforeOperation, 'calculator initialization never mutates the operation snapshot');

  const unresolvedOperation = { ...operation3, tool: { ...operation3.tool, id: 'missing-tool' } };
  const unresolved = render(Calculator, { props: {
    operation: unresolvedOperation, operationId: unresolvedOperation.id,
    operationLabel: 'Helixfräsen · Bohrungen', machineRigidity: 'light',
    operationChoices: [{ id: unresolvedOperation.id, label: 'Helixfräsen', name: unresolvedOperation.name, summary: 'DXF-Bohrungen' }]
  } }).body;
  assert.match(unresolved, /Kein Rechenwerkzeug geladen/);
  assert.match(unresolved, /Das zugewiesene Werkzeug ist nicht in der Werkzeugbibliothek verfügbar/);
  assert.doesNotMatch(unresolved, /AKTUELLER RECHENSTAND|EMPFOHLENE EINSTELLUNGEN/);
  assert.equal(JSON.stringify(unresolvedOperation), JSON.stringify({ ...operation3, tool: { ...operation3.tool, id: 'missing-tool' } }));
  console.log('PASS 011-R5b-A2: rendered calculator initializes from matching 3 mm library tool and hides results for unresolved assignments');

  const raw3 = feedsSpeeds.calculateFeedsSpeeds({ toolDiameterMm: resolved.tool.diameterMm,
    cuttingSpeedMMin: 250, flutes: resolved.tool.flutes, chipLoadMm: resolved.tool.chipLoadMm });
  assert.ok(Math.abs(raw3.spindleRpm - 26525.823848649224) < 1e-8);
  assert.equal(Math.min(raw3.spindleRpm, 18000), 18000);
  assert.equal(Math.min(18000 * resolved.tool.flutes * resolved.tool.chipLoadMm * material.materialProfiles['wood-mdf'].chipLoadFactor, 2000), 2000);
  const raw6 = feedsSpeeds.calculateFeedsSpeeds({ toolDiameterMm: calculator6.diameterMm,
    cuttingSpeedMMin: 250, flutes: calculator6.flutes, chipLoadMm: calculator6.chipLoadMm });
  assert.ok(Math.abs(raw6.spindleRpm - 13262.911924324612) < 1e-8);
  assert.equal(Math.min(raw6.spindleRpm, 18000), 13262.911924324612);
  assert.equal(Math.min(raw6.spindleRpm * calculator6.flutes * calculator6.chipLoadMm, 2000), 1326.2911924324612);
  console.log('PASS 011-R5b-A2: 3 mm and 6 mm rpm/feed math uses each complete tool record and the configured limits');

  assert.doesNotMatch(wrapper, /selectedTool(Id|Kind|Name|DiameterMm|CuttingLengthMm|StickoutMm|ShaftDiameterMm|HolderDiameterMm)/);
  assert.match(wrapper, /targetOperation=\{operation\}/);
  assert.match(wrapper, /bind:hasUnsavedToolChanges/);
  assert.match(core, /contextKey!==lastContextKey\|\|libraryRevision!==lastContextLibraryRevision/);
  assert.ok(core.includes("}else if(toolContextState!=='independent'){"), 'independent calculator context is preserved during target synchronization');
  assert.match(core, /Zugewiesenes Werkzeug laden/);
  assert.match(core, /if\(toolDraftDirty&&!window\.confirm/);
  assert.match(core, /function loadTool\(saved:MillingTool\):boolean\{if\(toolDraftDirty&&!window\.confirm/);
  assert.match(core, /function newTool\(\)\{if\(toolDraftDirty&&!window\.confirm/);
  assert.match(core, /hasUnsavedToolChanges=!savedToDisk/);
  assert.match(core, /<h3>Rechenwerkzeug<\/h3>/);
  assert.match(core, /!calculatorContextReady\|\|!valid/);
  assert.match(app, /bind:hasUnsavedToolChanges=\{calculatorHasUnsavedToolChanges\}/);
  assert.match(app, /activeStep==='Werkzeuge'&&step!=='Werkzeuge'&&calculatorHasUnsavedToolChanges/);
  assert.doesNotMatch(app, /selectedToolId=\{importSummary\?/);
  assert.match(app, /tool: \{[\s\S]{0,180}kind: operation\.tool\.kind[\s\S]{0,100}diameterMm: operation\.tool\.diameterMm/);
  console.log('PASS 011-R5b-A2: wrapper/core and navigation preserve one assigned-tool source, explicit independent mode, and guarded transfers');
} finally {
  await vite.close();
}
