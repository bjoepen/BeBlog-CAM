import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('src/App.svelte', 'utf8');
const view = fs.readFileSync('src/lib/GeometryView.svelte', 'utf8');

// 011-R2 supersedes the active Advisor viewport behavior. The old pure
// selection helper remains in the repository until the planned 011-R6 cleanup;
// this gate now guards that it is no longer connected to App or GeometryView.
assert.doesNotMatch(app, /StepAdvisorPanel|advisorViewportSelection|toggleAdvisorViewportFeature|advisorFaceIds|stepAdvisorViewportSelection/);
assert.doesNotMatch(view, /advisorFaceIds|advisorFaceSet|step-advisor-highlight|selectedAdvisorFaceIds/);
assert.match(view, /selectedFaceIds\.includes\(triangle\.faceId\)/);
assert.match(view, /class="toolpath-preview"/);

console.log('011-G4-D2 retired active integration: Advisor viewport wiring removed; CAM face selection and toolpath rendering remain');
