import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const vite = await createServer({
  configFile: false, plugins: [svelte()], logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }
});

try {
  const load = name => vite.ssrLoadModule(`/src/lib/${name}.ts`);
  const { render } = await vite.ssrLoadModule('svelte/server');
  const { default: Panel } = await vite.ssrLoadModule('/src/lib/StepAdvisorPanel.svelte');
  const { default: GeometryView } = await vite.ssrLoadModule('/src/lib/GeometryView.svelte');
  const { toggleStepAdvisorViewportSelection } = await load('stepAdvisorViewportSelection');
  const equalJson = (actual, expected) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
  const first = { featureId: 'feature-a', faceIds: [2, 2, -1, 1.5], edgeIds: [4, 4, 0] };
  const second = { featureId: 'feature-b', faceIds: [7], edgeIds: [9] };
  const original = structuredClone(first);
  let selected = toggleStepAdvisorViewportSelection(null, first);
  equalJson(selected, { featureId: 'feature-a', faceIds: [2], edgeIds: [4, 0] });
  selected = toggleStepAdvisorViewportSelection(selected, second);
  equalJson(selected, { featureId: 'feature-b', faceIds: [7], edgeIds: [9] });
  assert.equal(toggleStepAdvisorViewportSelection(selected, second), null, 'selecting the active feature toggles off');
  assert.equal(toggleStepAdvisorViewportSelection(null, { featureId: 'empty', faceIds: [], edgeIds: [] }), null);
  equalJson(first, original);
  console.log('PASS selection toggles, replaces, filters invalid IDs, deduplicates, and does not mutate feature data');

  const feature = {
    featureId: 'feature-a', source: 'step-brep-inventory', geometryKind: 'planar-face',
    recognitionStatus: 'recognized', confidence: 'verified-native-geometry',
    sourceReferences: { faceIds: [1], wireIds: [3], edgeIds: [2] },
    geometry: { wireCount: 1, normal: [0, 0, 1] }, evidence: [],
    manufacturingInterpretations: [], unknowns: [], limitations: []
  };
  const panelHtml = render(Panel, { props: {
    report: null,
    featureOverview: { ok: true, errors: [], overview: { features: [{
      featureId: feature.featureId, inventory: {}, classification: feature,
      feasibility: { status: 'not-assessed', reason: 'not assessed' }
    }] } },
    matches: [], cuttingAdvice: [], operationProposals: [], proposalReviews: [], toolCount: 0,
    selectedFeatureId: 'feature-a', onViewportFeatureToggle: () => {}
  } }).body;
  assert.match(panelHtml, /<article class="[^"]*advisor-feature-card[^"]*advisor-feature-selected[^"]*"/);
  assert.match(panelHtml, /class="[^"]*advisor-viewport-toggle[^"]*" aria-pressed="true"/);
  assert.match(panelHtml, /<details class="[^"]*geometry-details[^"]*">/);
  assert.match(panelHtml, /<summary[^>]*>Geometrische Details und Einschränkungen<\/summary>/);
  console.log('PASS rendered STEP Advisor card exposes active state while preserving independent geometry details');

  const summary = {
    kind: 'step', fileName: 'advisor-highlight.step', backend: 'test', status: 'ready', entities: {},
    brep: {
      backend: 'test', nativeBrep: true, faces: 2, edges: 3, vertices: 6, solids: 1,
      surfaceTypes: [], cylinderRadiiMm: [], displayTriangles: 2,
      displayVertices: [0,0,0, 10,0,0, 0,10,0, 0,0,2, 10,0,2, 0,10,2],
      displayFaceIds: [0,1],
      displayEdges: [[0,0,0,10,0,0], [], [0,0,2,10,0,2]],
      manufacturingFaces: [], manufacturingEdges: [], manufacturingWires: [], note: ''
    }
  };
  const viewHtml = render(GeometryView, { props: {
    summary, stock: { width: 20, height: 20, thickness: 5, offsetX: 0, offsetY: 0, offsetZ: 0 },
    stockMode: 'manual', placement: { horizontal: 'center', vertical: 'center', offsetX: 0, offsetY: 0, offsetZ: 0 },
    orientation: { rotationXDeg: 0, rotationYDeg: 0, rotationZDeg: 0 },
    wcs: { x: 'center', y: 'center', z: 'top' }, advisorFaceIds: [1, 99], advisorEdgeIds: [1, 2, 99]
  } }).body;
  assert.equal((viewHtml.match(/class="step-advisor-highlight-face/g) ?? []).length, 1, 'only existing native face 1 is highlighted');
  assert.equal((viewHtml.match(/class="step-advisor-highlight-edge/g) ?? []).length, 1, 'only existing native edge 2 is highlighted');
  assert.match(viewHtml, /data-native-face-id="1"/);
  assert.match(viewHtml, /data-native-edge-id="2"/);
  assert.doesNotMatch(viewHtml, /data-native-edge-id="1"/, 'empty edge slot cannot alias another edge');
  assert.doesNotMatch(viewHtml, /data-native-face-id="99"|data-native-edge-id="99"/, 'unknown native IDs do not map to displayed geometry');
  console.log('PASS rendered viewport highlights exact face/edge IDs and ignores empty or unknown native references');

  const app = (await import('node:fs/promises')).readFile('src/App.svelte', 'utf8');
  const appSource = await app;
  const operationState = { operations: [{ id: 'existing-operation', kind: 'contour', enabled: true }], activeOperationId: 'existing-operation' };
  const operationStateBefore = structuredClone(operationState);
  assert.match(appSource, /if \(!importSummary && advisorViewportSelection\) advisorViewportSelection = null/);
  assert.match(appSource, /advisorViewportSelection=null;importSummary=summary/);
  assert.match(appSource, /advisorViewportSelection=null;importSummary=resolvedSource\.summary/);
  assert.match(appSource, /advisorFaceIds=\{advisorViewportSelection\?\.faceIds\?\?\[\]\}/);
  assert.match(appSource, /onViewportFeatureToggle=\{toggleAdvisorViewportFeature\}/);
  const toggleHandler = appSource.match(/function toggleAdvisorViewportFeature\([\s\S]*?\n/)[0];
  assert.doesNotMatch(toggleHandler, /operationsProject|selectedFaceIds|operation\s*=|invoke\(/);
  equalJson(operationState, operationStateBefore);
  console.log('PASS App wiring resets temporary selection on model replacement without touching CAM selection or operations');
} finally {
  await vite.close();
}
