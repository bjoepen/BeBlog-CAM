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
  const { decodeStepEdges } = await load('stepEdgeView');
  const { buildStepSideFaceContour } = await load('stepSideFaceContour');

  const displayEdges = [
    [0, 0, 0, 1, 0, 0],
    [],
    [5, 0, 10, 3.5355339059, 3.5355339059, 10, 0, 5, 10],
    [0, 5, 10, -5, 0, 10]
  ];
  const decoded = decodeStepEdges(displayEdges);
  assert.deepEqual(decoded.map(edge => edge.edgeId), [0, 2, 3]);
  assert.deepEqual(decoded.map(edge => edge.points), [displayEdges[0], displayEdges[2], displayEdges[3]]);
  assert.ok(!decoded.some(edge => edge.edgeId === 1), 'the empty native slot must not resolve another display edge');

  const summary = {
    kind: 'step', fileName: '011g4d1-reference.step', status: 'ready', backend: 'OCCT test fixture',
    entities: {},
    brep: {
      backend: 'OCCT test fixture', nativeBrep: true, faces: 1, edges: 4, vertices: 5, solids: 1,
      surfaceTypes: [], cylinderRadiiMm: [], displayTriangles: 0, displayVertices: [], displayFaceIds: [],
      displayEdges,
      manufacturingFaces: [{ faceId: 0, kind: 'cylinder', orientation: 'forward', axisOrigin: [0, 0, 0], axisDirection: [0, 0, 1], radiusMm: 5 }],
      manufacturingEdges: [
        { edgeId: 0, kind: 'line', orientation: 'forward', start: [0, 0, 0], end: [1, 0, 0], closed: false, degenerated: false },
        { edgeId: 1, kind: 'other', orientation: 'forward', start: [0, 0, 10], end: [0, 0, 10], closed: true, degenerated: true, degeneratedPoint: [0, 0, 10] },
        { edgeId: 2, kind: 'circle', orientation: 'forward', start: [5, 0, 10], end: [0, 5, 10], closed: false, degenerated: false, center: [0, 0, 10], axisDirection: [0, 0, 1], radiusMm: 5 },
        { edgeId: 3, kind: 'line', orientation: 'forward', start: [0, 5, 10], end: [-5, 0, 10], closed: false, degenerated: false }
      ],
      manufacturingWires: [{ wireId: 0, faceId: 0, orientation: 'forward', closed: false, outer: true, edgeIds: [1, 2, 3] }],
      note: 'Native edge reference regression fixture'
    }
  };

  const contour = buildStepSideFaceContour(summary, [0]);
  assert.ok(contour.target, contour.errors.join('; '));
  assert.deepEqual(contour.target.edgeIds, [2, 3]);
  assert.deepEqual(contour.target.segments.find(edge => edge.edgeId === 2).points, [
    { x: 5, y: 0 }, { x: 3.5355339059, y: 3.5355339059 }, { x: 0, y: 5 }
  ]);
  assert.ok(!contour.target.segments.some(edge => edge.edgeId === 1));
  console.log('PASS decoder preserves native IDs and point arrays across empty slots');
  console.log('PASS STEP side-face contour resolves the referenced display geometry only');
} finally {
  await vite.close();
}
