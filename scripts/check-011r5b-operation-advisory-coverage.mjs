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
  const { default: OperationAdvisor } = await vite.ssrLoadModule('/src/lib/OperationAdvisor.svelte');
  const { default: JobPreflightPanel } = await vite.ssrLoadModule('/src/lib/JobPreflightPanel.svelte');
  const types = await vite.ssrLoadModule('/src/lib/types.ts');
  const { defaultTrochoidalContourContract } = await vite.ssrLoadModule('/src/lib/trochoidalContourContract.ts');
  const { evaluateOperationAdvisory } = await vite.ssrLoadModule('/src/lib/operationAdvisory.ts');
  const { recommendCuttingEngagement } = await vite.ssrLoadModule('/src/lib/cuttingEngagementRecommendation.ts');
  const { prepareEngagementTransfer } = await vite.ssrLoadModule('/src/lib/engagementTransfer.ts');
  const { validateJob } = await vite.ssrLoadModule('/src/lib/jobPreflight.ts');
  const { generateFacingGcode } = await vite.ssrLoadModule('/src/lib/facingGcode.ts');
  const { buildFacingToolpath } = await vite.ssrLoadModule('/src/lib/facingToolpath.ts');
  const app = fs.readFileSync('src/App.svelte', 'utf8');
  const advisorSource = fs.readFileSync('src/lib/OperationAdvisor.svelte', 'utf8');
  const preflightPanelSource = fs.readFileSync('src/lib/JobPreflightPanel.svelte', 'utf8');

  const supportedAxial = [
    ['pocket', 'pocket-axial-stepdown-outside-range'],
    ['facing', 'facing-axial-stepdown-outside-range'],
    ['contour', 'contour-axial-stepdown-outside-range'],
    ['trochoidal-contour-roughing', 'trochoidal-axial-stepdown-outside-range'],
    ['z-level-roughing', 'z-level-axial-level-spacing-outside-range'],
    ['3d-roughing', '3d-axial-level-spacing-outside-range']
  ];
  const supportedLateral = [
    ['pocket', 'pocket-radial-stepover-outside-range'],
    ['facing', 'facing-lateral-lane-spacing-outside-range']
  ];
  const material = 'steel';
  const machineRigidity = 'medium';
  const tool = { kind: 'end-mill', diameterMm: 100, cuttingLengthMm: 100 };
  const contextFor = (operationKind, parameters = {}) => ({
    operationKind, material, machineRigidity, tool,
    parameters: {
      stepDownMm: 10, stepoverPercent: 50, spindleRpm: 12000,
      feedMmMin: 600, plungeMmMin: 200,
      entry: operationKind === 'pocket' ? 'plunge' : null,
      ...parameters
    }
  });
  const recommendationFor = operation => recommendCuttingEngagement({
    material, machineRigidity, operation, toolKind: tool.kind,
    diameterMm: tool.diameterMm, cuttingLengthMm: tool.cuttingLengthMm
  });
  const hintsFor = (operation, parameters) => evaluateOperationAdvisory(contextFor(operation, parameters));
  const parameterHints = (hints, parameter) => hints.filter(hint => hint.parameter === parameter);
  const renderHint = hint => render(OperationAdvisor, { props: { hint, toolDiameterMm: 100 } }).body;

  for (const [operation, id] of supportedAxial) {
    const recommendation = recommendationFor(operation);
    assert.equal(recommendation.status, 'advisory', `${operation} reuses the supported recommendation kernel`);
    const range = recommendation.axial;
    assert.ok(range);
    const entry = operation === 'pocket' ? 'ramp' : null;
    const evalAt = value => evaluateOperationAdvisory(contextFor(operation, { stepDownMm: value, entry }));
    assert.deepEqual(parameterHints(evalAt(range.minMm), 'stepDownMm'), [], `${operation}: exact lower boundary`);
    assert.deepEqual(parameterHints(evalAt(range.maxMm), 'stepDownMm'), [], `${operation}: exact upper boundary`);
    assert.deepEqual(parameterHints(evalAt((range.minMm + range.maxMm) / 2), 'stepDownMm'), [], `${operation}: inside range`);
    assert.equal(parameterHints(evalAt(range.minMm - 0.001), 'stepDownMm')[0]?.id, id, `${operation}: below range`);
    assert.equal(parameterHints(evalAt(range.maxMm + 0.001), 'stepDownMm')[0]?.id, id, `${operation}: above range`);
    assert.equal(parameterHints(evalAt(null), 'stepDownMm').length, 0, `${operation}: missing axial value fails closed`);
    assert.equal(parameterHints(evalAt(Number.NaN), 'stepDownMm').length, 0, `${operation}: invalid axial value fails closed`);
    assert.equal(parameterHints(evalAt(0), 'stepDownMm').length, 0, `${operation}: non-positive axial value fails closed`);
  }
  console.log('PASS 011-R5b: all six approved axial parameter contracts check both boundaries, in-range values, and invalid input');

  for (const [operation, id] of supportedLateral) {
    const recommendation = recommendationFor(operation);
    const range = recommendation.radial;
    assert.ok(range);
    const asPercent = mm => mm * 100 / tool.diameterMm;
    const evalAt = value => hintsFor(operation, { stepoverPercent: value });
    assert.deepEqual(parameterHints(evalAt(asPercent(range.minMm)), 'stepoverPercent'), [], `${operation}: exact lower boundary`);
    assert.deepEqual(parameterHints(evalAt(asPercent(range.maxMm)), 'stepoverPercent'), [], `${operation}: exact upper boundary`);
    assert.deepEqual(parameterHints(evalAt(asPercent((range.minMm + range.maxMm) / 2)), 'stepoverPercent'), [], `${operation}: inside range`);
    assert.equal(parameterHints(evalAt(asPercent(range.minMm) - 0.001), 'stepoverPercent')[0]?.id, id, `${operation}: below range`);
    assert.equal(parameterHints(evalAt(asPercent(range.maxMm) + 0.001), 'stepoverPercent')[0]?.id, id, `${operation}: above range`);
    assert.equal(parameterHints(evalAt(null), 'stepoverPercent').length, 0, `${operation}: missing lateral value fails closed`);
    assert.equal(parameterHints(evalAt(Number.NaN), 'stepoverPercent').length, 0, `${operation}: invalid lateral value fails closed`);
  }
  console.log('PASS 011-R5b: pocket and facing lateral ranges use the exact decimal-product boundary check');

  const facingRecommendation = recommendationFor('facing');
  const facingPercentForMm = mm => mm * 100 / tool.diameterMm;
  const facingLateralAt = stepoverPercent => evaluateOperationAdvisory(contextFor('facing', { stepoverPercent }))
    .find(hint => hint.id === 'facing-lateral-lane-spacing-outside-range');
  const facingAbove = facingLateralAt(facingPercentForMm(facingRecommendation.radial.maxMm) + 0.001);
  const facingBelow = facingLateralAt(facingPercentForMm(facingRecommendation.radial.minMm) - 0.001);
  assert.equal(facingAbove?.deviation, 'above', 'Facing over-range spacing produces a directed hint');
  assert.equal(facingBelow?.deviation, 'below', 'Facing under-range spacing produces a directed hint');
  assert.equal(facingLateralAt(facingPercentForMm((facingRecommendation.radial.minMm + facingRecommendation.radial.maxMm) / 2)), undefined, 'Facing in-range spacing produces no hint');
  assert.equal(evaluateOperationAdvisory({ ...contextFor('facing', { stepoverPercent: 90 }), tool: { ...tool, kind: 'face-mill' } }).some(hint => hint.parameter === 'stepoverPercent'), false, 'Facing with unsupported face mill produces no lateral hint');
  assert.match(renderHint(facingAbove), /Geringeren Bahnabstand prüfen\./);
  assert.match(renderHint(facingAbove), /Orientierungsbereich: .* %/);
  assert.match(renderHint(facingBelow), /Bahnabstand liegt unter dem Orientierungsbereich\./);
  console.log('PASS 011-R5b: Facing spacing over/under/in-range behavior and percent-rendered messages');

  const boundaryTool = { kind: 'end-mill', diameterMm: 3, cuttingLengthMm: 10 };
  const boundaryRecommendation = recommendCuttingEngagement({ material, machineRigidity, operation: 'pocket', toolKind: boundaryTool.kind, diameterMm: 3, cuttingLengthMm: 10 });
  assert.equal(boundaryRecommendation.radial.minMm, 0.141);
  assert.equal(boundaryRecommendation.radial.maxMm, 0.294);
  const pocketAt = stepoverPercent => evaluateOperationAdvisory({
    operationKind: 'pocket', material, machineRigidity, tool: boundaryTool,
    parameters: { stepDownMm: boundaryRecommendation.axial.preferredMm, stepoverPercent, spindleRpm: 12000, feedMmMin: 600, plungeMmMin: 200, entry: 'plunge' }
  }).map(hint => hint.parameter);
  assert.deepEqual(pocketAt(4.7), []);
  assert.deepEqual(pocketAt(9.8), []);
  assert.deepEqual(pocketAt(4.7001), []);
  assert.deepEqual(pocketAt(9.7999), []);
  assert.deepEqual(pocketAt(4.6999), ['stepoverPercent']);
  assert.deepEqual(pocketAt(9.8001), ['stepoverPercent']);
  console.log('PASS 011-R5b: R3 exact radial boundaries and true out-of-range values are preserved');

  for (const operation of ['pocket', 'facing', 'contour', 'trochoidal-contour-roughing', 'z-level-roughing', '3d-roughing']) {
    assert.deepEqual(evaluateOperationAdvisory({ ...contextFor(operation), material: null }), [], `${operation}: missing material`);
    assert.deepEqual(evaluateOperationAdvisory({ ...contextFor(operation), machineRigidity: null }), [], `${operation}: missing rigidity`);
    assert.deepEqual(evaluateOperationAdvisory({ ...contextFor(operation), tool: { ...tool, cuttingLengthMm: null } }), [], `${operation}: missing cutting length`);
    assert.deepEqual(evaluateOperationAdvisory({ ...contextFor(operation), tool: { ...tool, kind: 'face-mill' } }), [], `${operation}: unsupported face mill`);
    assert.deepEqual(evaluateOperationAdvisory({ ...contextFor(operation), tool: { ...tool, diameterMm: 0 } }), [], `${operation}: invalid diameter`);
  }
  for (const operation of ['surface-finishing', 'drill', 'carve']) {
    assert.deepEqual(hintsFor(operation, { stepDownMm: 1000, stepoverPercent: 0.01 }), [], `${operation} remains unsupported`);
  }
  assert.deepEqual(parameterHints(hintsFor('pocket', { entry: 'helix', stepDownMm: 1000 }), 'stepDownMm'), [], 'pocket helix pitch is not evaluated as ordinary ap');
  assert.deepEqual(parameterHints(hintsFor('pocket', { entry: 'unknown', stepDownMm: 1000 }), 'stepDownMm'), [], 'unknown pocket entry semantics fail closed');
  assert.deepEqual(parameterHints(hintsFor('contour', { stepoverPercent: 0.01 }), 'stepoverPercent'), [], 'contour has no lateral advisory');
  assert.deepEqual(parameterHints(hintsFor('trochoidal-contour-roughing', { stepoverPercent: 0.01 }), 'stepoverPercent'), [], 'trochoid geometry parameters are not lateral engagement');
  assert.deepEqual(parameterHints(hintsFor('z-level-roughing', { stepoverPercent: 0.01 }), 'stepoverPercent'), [], 'Z-level raster step is outside lateral advisory scope');
  assert.deepEqual(parameterHints(hintsFor('3d-roughing', { stepoverPercent: 0.01 }), 'stepoverPercent'), [], '3D eligibility raster is outside lateral advisory scope');
  assert.ok(recommendationFor('trochoidal-contour-roughing').notes.some(note => note.includes('140°')));
  const trochoidStateSource = fs.readFileSync('src/lib/trochoidalOperationState.ts', 'utf8');
  assert.match(trochoidStateSource, /stepDownMm:args\.operation\.stepDownMm/);
  assert.match(trochoidStateSource, /allowedExposedAngleDeg:140/);
  console.log('PASS 011-R5b: strategy gates, unsupported operations, and independent trochoidal 140-degree limit');

  const base = contextFor('pocket');
  const before = JSON.stringify(base);
  const medium = evaluateOperationAdvisory(base);
  assert.equal(JSON.stringify(base), before, 'advisor evaluation does not mutate its context');
  assert.deepEqual(hintsFor('pocket', { stepDownMm: 10, stepoverPercent: 50 }), hintsFor('pocket', { stepDownMm: 10, stepoverPercent: 50 }), 'identical input is deterministic');
  assert.notDeepEqual(hintsFor('pocket', { stepDownMm: 10, stepoverPercent: 50 }), hintsFor('pocket', { stepDownMm: 10, stepoverPercent: 50, entry: 'helix' }), 'strategy change updates pocket output');
  assert.notDeepEqual(evaluateOperationAdvisory({ ...contextFor('facing', { stepDownMm: 10 }), material: 'aluminium' }), hintsFor('facing', { stepDownMm: 10 }), 'material is part of the computed recommendation context');
  assert.notDeepEqual(evaluateOperationAdvisory({ ...contextFor('contour', { stepDownMm: 20 }), machineRigidity: 'rigid' }), hintsFor('contour', { stepDownMm: 20 }), 'machine rigidity changes recommendations');
  assert.notDeepEqual(
    hintsFor('facing', { stepDownMm: 100, stepoverPercent: 50 }),
    evaluateOperationAdvisory({ ...contextFor('facing', { stepDownMm: 100, stepoverPercent: 50 }), tool: { ...tool, diameterMm: 90 } }),
    'tool diameter changes recommendation ranges'
  );
  assert.ok(medium.length > 0);
  console.log('PASS 011-R5b: deterministic, immutable evaluation reacts to strategy, material, and rigidity changes');

  for (const operation of ['pocket', 'contour']) {
    const sameContext = contextFor(operation, { stepDownMm: 20, stepoverPercent: 25 });
    assert.deepEqual(evaluateOperationAdvisory(sameContext), evaluateOperationAdvisory({ ...sameContext, sourceFormat: 'step' }));
    assert.deepEqual(evaluateOperationAdvisory(sameContext), evaluateOperationAdvisory({ ...sameContext, sourceFormat: 'dxf' }));
  }
  console.log('PASS 011-R5b: STEP/DXF advisory results match for the shared pocket and contour parameter contexts');

  const transferCases = [
    ['pocket', { ...types.defaultPocketOperation, entry: 'ramp' }, { applyAxial: true, applyRadial: true }],
    ['facing', { ...types.defaultFacingOperation, tool: { ...types.defaultFacingOperation.tool, kind: 'end-mill', diameterMm: 6, cuttingLengthMm: 15 } }, { applyAxial: true, applyRadial: true }],
    ['contour', types.defaultContourOperation, { applyAxial: true, applyRadial: false }],
    ['trochoidal-contour-roughing', defaultTrochoidalContourContract, { applyAxial: true, applyRadial: false }],
    ['z-level-roughing', types.defaultZLevelRoughingOperation, { applyAxial: true, applyRadial: false }],
    ['3d-roughing', types.defaultThreeDRoughingOperation, { applyAxial: true, applyRadial: false }]
  ];
  for (const [kind, sourceOperation, selected] of transferCases) {
    const operation = { ...sourceOperation, tool: { ...sourceOperation.tool, kind: 'end-mill', diameterMm: 6, cuttingLengthMm: 15 } };
    const advice = recommendCuttingEngagement({
      material, machineRigidity, operation: kind, toolKind: operation.tool.kind,
      diameterMm: operation.tool.diameterMm, cuttingLengthMm: operation.tool.cuttingLengthMm
    });
    const transferred = prepareEngagementTransfer(operation, advice, selected);
    assert.equal(transferred.status, 'ready', `${kind}: actual opt-in transfer path prepares the recommendation`);
    const result = evaluateOperationAdvisory({
      operationKind: kind, material, machineRigidity,
      tool: { kind: transferred.operation.tool.kind, diameterMm: transferred.operation.tool.diameterMm, cuttingLengthMm: transferred.operation.tool.cuttingLengthMm },
      parameters: {
        stepDownMm: transferred.operation.stepDownMm,
        stepoverPercent: 'stepoverPercent' in transferred.operation ? transferred.operation.stepoverPercent : null,
        spindleRpm: transferred.operation.spindleRpm,
        feedMmMin: transferred.operation.feedMmMin,
        plungeMmMin: transferred.operation.plungeMmMin,
        entry: kind === 'pocket' ? transferred.operation.entry : null
      }
    });
    for (const parameter of selected.applyAxial ? ['stepDownMm'] : []) assert.equal(parameterHints(result, parameter).length, 0, `${kind}: transferred axial preferred value is not flagged`);
    for (const parameter of selected.applyRadial ? ['stepoverPercent'] : []) assert.equal(parameterHints(result, parameter).length, 0, `${kind}: rounded transferred lateral preferred value is not flagged`);
  }
  console.log('PASS 011-R5b: active-operation transfer uses the same kernel and transferred in-range values remain unflagged');

  const renderHints = hints => hints.map(renderHint).join('');
  const renderedExpectations = [
    ['pocket-axial-stepdown-outside-range', 'Zustellung je Z-Pass', 'Richtbereich:'],
    ['pocket-radial-stepover-outside-range', 'Bahnabstand', 'Orientierungsbereich:'],
    ['facing-axial-stepdown-outside-range', 'Zustellung je Z-Pass', 'Richtbereich:'],
    ['contour-axial-stepdown-outside-range', 'Zustellung je Z-Pass', 'Richtbereich:'],
    ['trochoidal-axial-stepdown-outside-range', 'Zustellung je Z-Pass', 'Richtbereich:'],
    ['z-level-axial-level-spacing-outside-range', 'Z-Ebenenabstand', 'Orientierungsbereich:'],
    ['3d-axial-level-spacing-outside-range', 'Z-Ebenenabstand', 'Orientierungsbereich:'],
    ['facing-lateral-lane-spacing-outside-range', 'Bahnabstand', 'Orientierungsbereich:']
  ];
  for (const [operation, id] of [...supportedAxial, ...supportedLateral]) {
    const sample = evaluateOperationAdvisory(contextFor(operation, { stepDownMm: 1000, stepoverPercent: 0.01 })).find(hint => hint.id === id);
    assert.ok(sample, `${id} is produced by the real evaluator`);
    const html = renderHint(sample);
    assert.match(html, new RegExp(`data-advisory-id="${id}"`));
    const expectation = renderedExpectations.find(([expectedId]) => expectedId === id);
    assert.ok(expectation);
    assert.match(html, new RegExp(expectation[1]));
    assert.match(html, new RegExp(expectation[2]));
    if (sample.parameter === 'stepoverPercent') {
      assert.match(html, /Der tatsächliche radiale Eingriff \(ae\) kann abweichen\./);
      assert.match(html, /%/);
    }
  }
  const zBelow = evaluateOperationAdvisory(contextFor('z-level-roughing', { stepDownMm: 0.001 })).find(hint => hint.parameter === 'stepDownMm');
  assert.match(renderHint(zBelow), /Z-Ebenenabstand liegt unter dem Orientierungsbereich/);
  assert.match(renderHint(zBelow), /Der tatsächliche axiale Eingriff kann geometrieabhängig abweichen\./);
  assert.equal(renderHints(evaluateOperationAdvisory(contextFor('contour', { stepDownMm: 10 }))), '', 'no hint renders no placeholder');
  const contourBelow = evaluateOperationAdvisory(contextFor('contour', { stepDownMm: 0.001 })).find(hint => hint.parameter === 'stepDownMm');
  assert.match(renderHint(contourBelow), /Zustellung je Z-Pass liegt unter dem Richtbereich/);
  console.log('PASS 011-R5b: SSR renders parameter-specific German messages, directions, units, and orientation caveats');

  const preflightResult = {
    level: 'warn', enabledCount: 1, toolChanges: 0, errors: [], warnings: [], stockSimulation: null,
    operations: [{ id: 'z-op', index: 1, kind: 'z-level-roughing', label: 'Z-Level', detail: 'Kontext', canonical: 'Bahn', level: 'warn', errors: [], warnings: ['004Z-B: 2 Inneninseln bleiben beim Flächenschruppen stehen.'], toolAssembly: null, fixtureCollision: null, machineEnvelope: null, spindleHead: null, toolpath: null }]
  };
  const preflightBefore = JSON.stringify(preflightResult);
  const preflightHtml = render(JobPreflightPanel, { props: { result: preflightResult } }).body;
  assert.doesNotMatch(preflightHtml, /004Z-B/);
  assert.match(preflightHtml, /2 Inneninseln bleiben beim Flächenschruppen stehen/);
  assert.equal(JSON.stringify(preflightResult), preflightBefore, 'preflight warning data and identity are not mutated by display formatting');
  assert.match(preflightPanelSource, /message\.replace\(\/\^004Z-B:/);
  console.log('PASS 011-R5b: 004Z-B is removed only from rendered warning text; preflight payload stays unchanged');

  const appOperationAdvisory = (app.match(/evaluateOperationAdvisory\(/g) ?? []).length;
  assert.equal(appOperationAdvisory, 1, 'App evaluates one advisory list from the active operation');
  assert.match(app, /operationKind: operation\.kind/);
  assert.match(app, /\{#if axialOperationAdvisory\}<OperationAdvisor hint=\{axialOperationAdvisory\}/);
  const facingInputIndex = app.indexOf('oninput={updateFacingStepover}');
  const facingBranchStart = app.lastIndexOf("{#if operation.kind==='facing'}", facingInputIndex);
  const facingBranchEnd = app.indexOf("{:else if operation.kind==='trochoidal-contour-roughing'}", facingInputIndex);
  assert.ok(facingInputIndex >= 0 && facingBranchStart >= 0 && facingBranchEnd > facingInputIndex, 'Facing strategy branch is located');
  const facingBranch = app.slice(facingBranchStart, facingBranchEnd);
  assert.match(facingBranch, /<label>Bahnabstand <input[^>]*oninput=\{updateFacingStepover\}[^>]*\/> % Werkzeugdurchmesser<\/label>\{#if radialOperationAdvisory\}<OperationAdvisor hint=\{radialOperationAdvisory\} toolDiameterMm=\{operation\.tool\.diameterMm\}\/>{\/if}/, 'Facing radial advisory is directly below its Bahnabstand field and uses the active tool diameter');
  const pocketInputIndex = app.indexOf('oninput={updatePocketStepover}');
  const pocketBranchStart = app.lastIndexOf("{:else if operation.kind==='pocket'}", pocketInputIndex);
  const pocketBranchEnd = app.indexOf("{:else if operation.kind==='z-level-roughing'}", pocketInputIndex);
  assert.ok(pocketInputIndex >= 0 && pocketBranchStart >= 0 && pocketBranchEnd > pocketInputIndex, 'Pocket strategy branch is located');
  const pocketBranch = app.slice(pocketBranchStart, pocketBranchEnd);
  assert.match(pocketBranch, /<label>Bahnabstand <input[^>]*oninput=\{updatePocketStepover\}[^>]*\/> % Werkzeugdurchmesser<\/label>\{#if radialOperationAdvisory\}<OperationAdvisor hint=\{radialOperationAdvisory\} toolDiameterMm=\{operation\.tool\.diameterMm\}\/>{\/if}/, 'Pocket radial advisory remains directly below its field');
  assert.ok((app.match(/Bahnabstand/g) ?? []).length >= 2, 'pocket and facing use the approved shared term');
  assert.match(app, /Zustellung je Z-Pass/);
  assert.match(app, /Z-Ebenenabstand/);
  assert.doesNotMatch(advisorSource, /<details|evaluateOperationAdvisory/);
  assert.doesNotMatch(fs.readFileSync('src/lib/jobPreflight.ts', 'utf8'), /operationAdvisory|evaluateOperationAdvisory/);
  assert.doesNotMatch(fs.readFileSync('src/lib/jobGcode.ts', 'utf8'), /operationAdvisory|evaluateOperationAdvisory/);
  console.log('PASS 011-R5b: active UI integration is field-bound and isolated from preflight and G-code');

  const facingOperation = {
    ...types.defaultFacingOperation,
    tool: { ...types.defaultFacingOperation.tool, kind: 'end-mill', diameterMm: 6, cuttingLengthMm: 15 },
    stepDownMm: 0.4, stepoverPercent: 20
  };
  const productionArgs = {
    summary: { kind: 'dxf', fileName: 'r5b-fixed-context.dxf', backend: 'test', status: 'ready', entities: {} },
    stock: types.defaultStock, stockMode: 'manual', placement: types.defaultPartPlacement,
    orientation: types.defaultPartOrientation, wcs: types.defaultWcs, operations: [facingOperation]
  };
  const preflightBeforeAdvice = validateJob(productionArgs);
  const gcodeBeforeAdvice = generateFacingGcode({ stock: types.defaultStock, stockMode: 'manual', wcs: types.defaultWcs, operation: facingOperation });
  const toolpathBeforeAdvice = buildFacingToolpath({ stock: types.defaultStock, wcs: types.defaultWcs, operation: facingOperation });
  evaluateOperationAdvisory({
    operationKind: 'facing', material, machineRigidity,
    tool: { kind: facingOperation.tool.kind, diameterMm: facingOperation.tool.diameterMm, cuttingLengthMm: facingOperation.tool.cuttingLengthMm },
    parameters: { stepDownMm: 99, stepoverPercent: 1, spindleRpm: facingOperation.spindleRpm, feedMmMin: facingOperation.feedMmMin, plungeMmMin: facingOperation.plungeMmMin, entry: null }
  });
  assert.deepEqual(validateJob(productionArgs), preflightBeforeAdvice, 'advisor evaluation does not alter production preflight result');
  assert.deepEqual(generateFacingGcode({ stock: types.defaultStock, stockMode: 'manual', wcs: types.defaultWcs, operation: facingOperation }), gcodeBeforeAdvice, 'advisor evaluation does not alter production G-code');
  assert.deepEqual(buildFacingToolpath({ stock: types.defaultStock, wcs: types.defaultWcs, operation: facingOperation }), toolpathBeforeAdvice, 'advisor evaluation does not alter production toolpath');
  console.log('PASS 011-R5b: fixed facing context preserves preflight, G-code, and toolpath results');
} finally {
  await vite.close();
}
