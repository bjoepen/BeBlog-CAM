import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Compile the actual Svelte template with the project's installed Svelte/Vite pair.
const vite = await createServer({
  configFile: false, plugins: [svelte()], logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }
});
const { render } = await vite.ssrLoadModule('svelte/server');
const load = name => vite.ssrLoadModule(`/src/lib/${name}.ts`);
const { default: Panel } = await vite.ssrLoadModule('/src/lib/StepAdvisorPanel.svelte');
const { buildStepAdvisorGeometryPipeline } = await load('stepAdvisorGeometryPipeline');
const { classifyStepManufacturingFeatures } = await load('stepFeatureClassification');
const { buildStepAdvisorFeatureOverview } = await load('stepAdvisorFeatureOverview');
const { screenStepFeasibility, captureAdvisorContext } = await load('advisorStepFeasibility');
const { matchStepTools } = await load('stepToolMatching');
const { adviseStepCuttingData } = await load('stepCuttingAdvice');
const { proposeStepOperations } = await load('stepOperationProposals');
const { reviewStepProposals } = await load('stepProposalReview');
const { buildStepAdvisorFeatureCards } = await load('stepAdvisorInspector');
const { createMillingTool } = await load('toolTypes');
const { defaultOperationsProject } = await load('types');
const operationsBefore = structuredClone(defaultOperationsProject);

const messages = await load('stepAdvisorMessages');
await vite.close();

const html = props => render(Panel, { props }).body;
const includes = (output, expected) => assert.ok(output.includes(expected), `Missing: ${expected}`);
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
};

// One planar face with outer loop, optional island and open profile; a recognized
// hole and a cylinder with only one circular boundary on separate faces.
function fixture(islands = true) {
  const edges = [], wires = [];
  function wire(faceId, closed, outer, ...curves) {
    const edgeIds = curves.map(curve => {
      const edgeId = edges.length;
      edges.push({edgeId, orientation:'forward', closed:false, degenerated:false,
        center:null, axisDirection:null, radiusMm:null, ...structuredClone(curve)});
      return edgeId;
    });
    wires.push({wireId:wires.length, faceId, orientation:'forward', closed, outer, edgeIds});
  }
  function circle(x, z, radiusMm) {
    return {kind:'circle', start:[x+radiusMm,5,z], end:[x+radiusMm,5,z],
      center:[x,5,z], closed:true, axisDirection:[0,0,1], radiusMm};
  }
  const line = (start,end) => ({kind:'line',start,end});
  const corners = [[0,0,0],[10,0,0],[10,10,0],[0,10,0]];
  wire(0,true,true,...corners.map((start,i) => line(start,corners[(i+1)%4])));
  wire(0,false,false,line([0,5,0],[10,5,0]));
  wire(1,true,true,circle(15,0,2));
  wire(1,true,true,circle(15,8,2));
  wire(2,true,true,circle(22,0,1.5));
  if (islands) wire(0,true,false,circle(5,0,1));
  const faces = [
    {faceId:0,kind:'plane',orientation:'forward',origin:[0,0,0],normal:[0,0,1]},
    {faceId:1,kind:'cylinder',orientation:'forward',axisOrigin:[15,5,0],axisDirection:[0,0,1],radiusMm:2},
    {faceId:2,kind:'cylinder',orientation:'forward',axisOrigin:[22,5,0],axisDirection:[0,0,1],radiusMm:1.5}
  ];
  return {kind:'step',status:'ready',fileName:'advisor.step',sourceContentSha256:'c'.repeat(64),
    brep:{nativeBrep:true,faces:faces.length,edges:edges.length,
      manufacturingFaces:faces,manufacturingEdges:edges,manufacturingWires:wires}};
}

const tools = [
  {...createMillingTool('drill','Drill-4'),name:'Through drill <A>',diameterMm:4},
  {...createMillingTool('end-mill','End Mill'),diameterMm:2}
];
const orientation = {rotationXDeg:0,rotationYDeg:0,rotationZDeg:0};
function pipeline(summary, library = tools) {
  const currentContext = {geometryIdentity:'sha256:'+summary.sourceContentSha256,
    capabilityRevision:'011-G4-C4',summary,orientation,stockMode:'manual',
    stockSnapshot:{width:40,height:20,thickness:10},wcs:{origin:'stock-min',z:'top'},
    material:'aluminium',tools:library};
  assert.ok(captureAdvisorContext(currentContext));
  const geometry = buildStepAdvisorGeometryPipeline(summary,orientation);
  const report = screenStepFeasibility(currentContext);
  const args = {...geometry,report,reviewedContext:captureAdvisorContext(currentContext),currentContext};
  const featureOverview = buildStepAdvisorFeatureOverview(args);
  assert.ok(featureOverview.ok,featureOverview.errors.join(' '));
  const matches = matchStepTools(report,library,true);
  const cuttingAdvice = adviseStepCuttingData(matches,library,currentContext.material,true);
  const operationProposals = proposeStepOperations(report,matches,cuttingAdvice);
  const proposalReviews = reviewStepProposals(operationProposals);
  return {args,props:{report,featureOverview,matches,cuttingAdvice,operationProposals,proposalReviews,toolCount:library.length}};
}

freeze(defaultOperationsProject);
const {props,args} = pipeline(fixture());
const snapshot = structuredClone({props,args});
freeze(props);
const output = html(props);
const entries = props.featureOverview.overview.features;
const hole = entries.find(entry => entry.classification.geometryKind === 'hole');
const kinds = new Set(), topologies = new Set(), islandCases = new Set(), reasons = new Set();
const covered = new Set();

function checkGeometry(data) {
  const page = html(data);
  for (const {classification:f} of data.featureOverview.overview.features) {
    kinds.add(f.geometryKind);
    if (f.geometryKind === 'contour-wire') topologies.add(f.geometry.topology);
    if (f.geometryKind === 'planar-region') islandCases.add(f.geometry.islandCount > 0);
    if (f.geometryKind === 'unresolved-boundary') reasons.add(f.geometry.resolution);
    const statements = [
      ...f.evidence.map(item => ['evidence',item,item.statement]),
      ...f.manufacturingInterpretations.map(item => ['interpretation',item,item.explanation]),
      ...f.unknowns.map(item => ['unknown',item,item.statement]),
      ...f.limitations.map(item => ['limitation',item,item])
    ];
    const card = page.slice(page.indexOf(`data-feature-id="${f.featureId}"`)).split('<article class="advisor-feature-card')[0];
    assert.ok(page.includes(`data-feature-id="${f.featureId}"`), f.featureId);
    for (const [field,item,raw] of statements) {
      const german = messages.geometryMessage(f,field,item);
      assert.notEqual(german,raw,`${f.geometryKind}:${field} ${raw}`);
      assert.ok(!page.includes(raw),raw);
      includes(card,german);
      covered.add(raw);
    }
    const detail = card.split('</details>').find(part => part.includes('geometry-details'));
    assert.ok(detail?.includes(messages.geometryMessage(f,'evidence',f.evidence[0])),f.featureId);
  }
}

checkGeometry(props);
checkGeometry(pipeline(fixture(false)).props);
for (const mutate of [
  edges => { edges[0].kind = 'ellipse'; },
  edges => { edges[3].end = [0,0.01,0]; },
  edges => { edges[1].start = [10,0,0.01]; edges[0].end = [10,0,0.01]; },
  edges => { edges[1].start = [13,0,0]; edges[1].end = [13,10,0]; }
]) {
  const input = fixture();
  mutate(input.brep.manufacturingEdges);
  checkGeometry(pipeline(input).props);
}
assert.equal(kinds.size,6);
assert.equal(covered.size,56);
assert.equal(output.split('Es ist nicht geklärt, ob eine Sackbohrung oder eine Durchgangsbohrung vorliegt.').length-1,2);
for (const phrase of ['nicht nachgewiesen','ausdrücklich','nicht bewiesen','keine Fertigung frei', 'ungeklärt','nicht bewertet']) includes(output,phrase);
assert.ok(!output.includes('Preflight noch nicht'));
assert.deepEqual(topologies,new Set(['open','closed']));
assert.deepEqual(islandCases,new Set([true,false]));
assert.deepEqual(reasons,new Set(['unsupported-curve','reconstruction-failed','geometric-closure-mismatch','plane-inconsistent']));
console.log('PASS geometry',covered.size);
// Every new geometric sentence must be exercised by the producer fixtures.
// This supplements (and cannot replace) the per-card rendered checks above.
const source = name => readFileSync(new URL(`../src/lib/${name}.ts`,import.meta.url),'utf8');
for (const name of ['stepManufacturingFeatureInventory','stepFeatureClassification']) {
  for (const [,sentence] of source(name).matchAll(/['`]([A-Z][^'`\n]+\.)['`]/g)) {
    if (sentence.startsWith('STEP ')) continue;
    for (const topology of ['open','closed']) {
      includes([...covered],sentence.replace(/\$\{[^}]+\.topology\}/,topology));
    }
  }
}

includes(output,'Es ist nicht geklärt, ob eine Sackbohrung oder eine Durchgangsbohrung vorliegt.');
includes(output,'Werkzeugreichweite');
includes(output,'Kantenzüge');
includes(output,'keine CAM-Operation');
includes(output,'Bedingte Abdeckung');
includes(output,'Bedingter Operationsvorschlag · nicht übernommen');
includes(output,'4.00 mm');
includes(output,'8.00 mm');
includes(output,'mm²');
includes(output,'Through drill &lt;A');
assert.doesNotMatch(output.replace(/<[^>]*>|step-[^\s<]+/g,' '),/\b(Wires?|Face|Toolpath|Connected|Preflight noch|native BRep wire|unresolved|holder|recognition|verified)\b/);
assert.equal((output.match(/<button\b/g)??[]).length,(output.match(/class="[^"]*advisor-viewport-toggle/g)??[]).length,'rendered buttons are limited to temporary visual feature selection');
assert.doesNotMatch(output,/<(?:form|input)\b/);
assert.ok(props.operationProposals.length >= 2);
assert.equal(props.report.status,'screened');
assert.equal(hole.feasibility.status,'assessed');
assert.equal(hole.feasibility.assessment.coverage,'CONDITIONAL');
assert.equal(html(props),output);
assert.deepEqual({props,args},snapshot);

const cards = p => buildStepAdvisorFeatureCards(p.featureOverview,p.matches,p.cuttingAdvice,p.operationProposals,p.proposalReviews);
const rows = p => cards(p).find(c => c.featureId === hole.featureId).details.matchRows.flatMap(match => match.rows);
const options = rows(props);
assert.deepEqual(new Set(options.map(row => row.method)),new Set(['drill','helical-mill']));
for (const row of options) {
  const block = output.split(`data-tool-id="${row.toolId}"`)[1].split('</article>')[0];
  assert.equal(row.proposal.status,'conditional');
  assert.equal(row.review.status,'requires-review');
  assert.ok(row.review.checks.every(check => check.status === 'open'));
  includes(block,`${row.spindleRpm.toFixed(0)} U/min`);
  includes(block,`${row.feedMmMin.toFixed(0)} mm/min`);
  includes(block,`${row.review.checks.length} offene Prüfungen`);
  const [head,detail] = block.split('<details');
  const first = row.review.checks[0];
  includes(head,messages.reviewLabel(first));
  includes(head,messages.reviewReason(first));
  for (const check of row.review.checks) {
    includes(detail,messages.reviewLabel(check));
    includes(detail,messages.reviewReason(check));
  }
  includes(head,'Werkzeugauskraglänge');
  includes(detail,'Werkzeugbahn und Vorprüfung');
  includes(detail,'Keine Werkzeugbahn');
  includes(detail,'nicht freigegeben');
  includes(detail,'noch nicht geprüft');
  assert.doesNotMatch(block,/Preflight|Werkzeugweg|Auskragung/);
  const items = [...detail.matchAll(/<li[^>]*>([^<]+)<\/li>/g)].map(match=>match[1]);
  assert.deepEqual(items,[
    ...row.candidateReasons.map(messages.candidateNotice),
    ...row.adviceNotes.map(messages.candidateNotice),
    ...row.proposalCautions.map(messages.proposalCaution)
  ]);
}

// The model has already removed duplicate cautions. Equal German outputs must
// remain twice if two different original strings survived that step.
const origin = options[0].candidateReasons.at(-1);
const translated = messages.candidateNotice(origin);
assert.notEqual(origin,translated);
const withNotes = structuredClone(props);
withNotes.cuttingAdvice[0].notes = [origin,translated,'Unknown · -3.140 mm',origin];
const notePage = html(withNotes);
includes(notePage,'Unknown · -3.140 mm');
const diagnostic = html({...withNotes,cuttingAdvice:[...withNotes.cuttingAdvice,withNotes.cuttingAdvice[0]]});
includes(diagnostic,'Nicht eindeutig zuordenbare Schnittdaten');
includes(diagnostic,[translated,translated,'Unknown · -3.140 mm',translated].join(' '));
assert.equal(rows({...props,cuttingAdvice:[...props.cuttingAdvice,props.cuttingAdvice[0]]})[0].proposal,null);
const duplicate = {...props,operationProposals:[...props.operationProposals,props.operationProposals[0]]};
assert.equal(rows(duplicate)[0].proposal,null);
includes(html(duplicate),'Vorschlagszuordnung mehrdeutig');
const reviews = {...props,proposalReviews:[...props.proposalReviews,props.proposalReviews[0]]};
assert.equal(rows(reviews)[0].review,null);
const missing = {...props,cuttingAdvice:[],operationProposals:[],proposalReviews:[]};
assert.ok(rows(missing).every(r => r.spindleRpm === null && r.feedMmMin === null && !r.proposal));
includes(html(missing),'Drehzahl nicht verfügbar');
includes(html(missing),'Vorschub nicht verfügbar');
assert.equal(matchStepTools(props.report,[tools[0],tools[0]],true).length,0);
assert.deepEqual(proposeStepOperations(props.report,props.matches,[]),[]);
const unnamed = reviewStepProposals([{...props.operationProposals[0],toolName:''}]);
assert.equal(unnamed[0].checks.length,6);
assert.equal(unnamed[0].checks[0].status,'open');
const firstChecks = html({...props,proposalReviews:unnamed});
assert.equal(firstChecks.split(unnamed[0].checks[0].reason).length-1,2);
assert.deepEqual({props,args},snapshot);
console.log('PASS candidate identity, cutting data, proposal, reviews, diagnostics and immutable results');

// Exercise fail-closed paths through the same join that supplies the inspector.
const overview = patch => buildStepAdvisorFeatureOverview({...args,...patch});
const finding = hole.feasibility.assessment;
const withReport = patch => overview({report:{...props.report,...patch}});
const missingFinding = withReport({features:[]});
const ambiguous = withReport({features:[finding,finding]});
const unavailable = withReport({status:'unavailable'});
const reasonsDE = new Set();
for (const result of [missingFinding,ambiguous,unavailable,props.featureOverview]) {
  const page = html({...props,featureOverview:result});
  for (const {feasibility} of result.overview.features) {
    if (feasibility.status !== 'not-assessed') continue;
    const value = messages.assessmentReason(feasibility.reason);
    assert.notEqual(value,feasibility.reason);
    includes(page,value);
    reasonsDE.add(value);
  }
  if (result !== props.featureOverview) {
    assert.ok(!page.includes('data-tool-id='));
    assert.ok(!page.includes('Bedingter Operationsvorschlag'));
    includes(page,'nicht bewertet');
  }
}
assert.equal(reasonsDE.size,4);
includes(html({...props,featureOverview:ambiguous}),'mehrdeutig');
includes(html(pipeline(fixture(),[]).props),'Nicht abgedeckt');
for (const coverage of ['DIRECT','ALTERNATIVE','CONDITIONAL','NOT_COVERED','UNKNOWN']) {
  const state = withReport({features:[{...finding,coverage}]});
  const label = {DIRECT:'Direkte Abdeckung',ALTERNATIVE:'Alternative Abdeckung',
    CONDITIONAL:'Bedingte Abdeckung',NOT_COVERED:'Nicht abgedeckt',UNKNOWN:'Unbekannt'}[coverage];
  const page = html({...props,featureOverview:state});
  includes(page,'Advisor · '+label);
  assert.ok(!page.includes('FAIL'));
  assert.equal(state.overview.features[0].feasibility.assessment.coverage,coverage);
}

const errorSet = new Set();
function checkErrors(result) {
  assert.equal(result.ok,false);
  const htmlText = html({...props,featureOverview:result});
  assert.ok(!htmlText.includes('data-feature-id='));
  let offset = 0;
  for (const error of result.errors) {
    const display = messages.overviewError(error);
    assert.notEqual(display,error,error);
    const index = htmlText.indexOf(display,offset);
    assert.ok(index>=offset,error);
    offset = index+display.length;
    errorSet.add(error);
  }
}
checkErrors(overview({inventoryResult:null,classificationResult:null,report:null,currentContext:null,reviewedContext:null}));
checkErrors(overview({currentContext:{...args.currentContext,material:'plastic'}}));
checkErrors(overview({currentContext:{...args.currentContext,geometryIdentity:'stale'}}));
const inventory = args.inventoryResult.inventory;
checkErrors(overview({inventoryResult:{...args.inventoryResult,inventory:{...inventory,orientation:{...orientation,rotationYDeg:5}}}}));
checkErrors(overview({inventoryResult:{...args.inventoryResult,inventory:{...inventory,entries:[]}}}));
const badId = structuredClone(args.classificationResult);
badId.classification.features[0].featureId = 'wrong';
checkErrors(overview({classificationResult:badId}));
const classify = value => {
  const classificationResult = classifyStepManufacturingFeatures(value);
  assert.equal(classificationResult.ok,false);
  checkErrors(overview({classificationResult}));
};
classify(null);
classify({version:0,source:'invalid',orientation:{rotationXDeg:NaN}});
classify({...inventory,orientation:null,entries:[null,{}, {kind:'hole'}]});
classify({...inventory,entries:[inventory.entries[0],inventory.entries[0]]});
const broken = structuredClone(inventory);
broken.entries = [...broken.entries,...pipeline(fixture(false)).args.inventoryResult.inventory.entries];
for (const item of broken.entries) {
  item.sourceReferences = {faceIds:[],wireIds:[],edgeIds:[]};
  item.classification = 'invalid';
  item.featureId = '';
  item.source = 'invalid';
  item.measurements = {};
  item.evidence = [];
  item.limitations = [null];
}
classify(broken);
const bad = fixture();
bad.brep.manufacturingEdges[0].start = null;
bad.brep.manufacturingFaces[0].normal = null;
bad.brep.manufacturingWires[0].wireId = -12;
bad.brep.manufacturingWires[0].edgeIds = [];
bad.brep.edges = 123;
bad.brep.faces = 12;
const g1 = buildStepAdvisorGeometryPipeline(bad,orientation);
assert.equal(g1.classificationResult,null);
const errors = overview(g1);
checkErrors(errors);
const errorHtml = html({...props,featureOverview:errors});
for (const word of ['Fläche 0','Kante 0','Kantenzug -12','123','12']) includes(errorHtml,word);
const combined = screenStepFeasibility({...args.currentContext,summary:bad}).notes.at(-1);
includes(html({...props,report:{...props.report,notes:[combined]}}),messages.reportNote(combined));
assert.notEqual(messages.reportNote(combined),combined);
console.log('PASS assessment and overview diagnostics with preserved order and parameters',errorSet.size);


// Negative, changed and mixed messages are passed through as complete units.
const feature = hole.classification;
const evidence = feature.evidence[0];
assert.equal(messages.geometryMessage(feature,'evidence',{...evidence,kind:'future'}),evidence.statement);
assert.equal(messages.geometryMessage({...feature,geometryKind:'future'},'evidence',evidence),evidence.statement);
assert.equal(messages.geometryMessage({...feature,geometryKind:'planar-face'},'evidence',evidence),evidence.statement);
const changed = 'Unknown finding · -0.0250 mm & <X>';
const badBoundary = fixture();
badBoundary.brep.manufacturingEdges[0].kind = 'ellipse';
const modified = structuredClone(pipeline(badBoundary).props);
const copy = modified.featureOverview.overview.features;
const boundary = copy.find(c => c.classification.geometryKind === 'unresolved-boundary');
boundary.classification.geometry.resolution = 'unknown-code';
boundary.classification.limitations = [changed];
const f = copy.find(c => c.featureId === hole.featureId).classification;
f.evidence[0].statement = changed;
f.unknowns[0].kind = 'other';
f.manufacturingInterpretations[0].explanation += ' Extra requirement.';
const fallback = html(modified);
includes(fallback,'unknown-code');
includes(fallback,'Unknown finding · -0.0250 mm &amp; &lt;X');
includes(fallback,f.unknowns[0].statement);
includes(fallback,f.manufacturingInterpretations[0].explanation);
assert.ok(!fallback.includes('Ebene stimmt nicht mit Begrenzung überein'));
for (const raw of [changed,'STEP inventory entry 12: unknown.','STEP inventory entry 03: limitations are invalid.',
  'STEP Wire 9: enthält keine Kanten. Extra', 'STEP Wire 9.01: enthält keine Kanten.',
  'STEP BRep Face 2: ungültige edgeId.', 'STEP BRep Face 2: ungültige faceId.\n',
  'STEP Manufacturing Face Count 9 stimmt nicht mit BRep Edge Count 3 überein.']) {
  for (const fn of [messages.overviewError,messages.assessmentReason,messages.reportNote,messages.candidateNotice,messages.proposalCaution])
    assert.equal(fn(raw),raw);
}
assert.equal(messages.reportNote(combined+' | '+changed),combined+' | '+changed);
assert.equal(messages.candidateNotice(evidence.statement),evidence.statement);
assert.equal(messages.assessmentReason([...errorSet][0]),[...errorSet][0]);
assert.equal(messages.reviewReason({...options[0].review.checks[0],status:'future'}),options[0].review.checks[0].reason);
assert.ok(!html({...props,reason:changed}).includes('data-feature-id='));
assert.deepEqual({props,args},snapshot);

// Additional checks for exact templates, precision, UI fallbacks and release semantics.
const errorHtmlFor = errors => html({...props,featureOverview:{ok:false,overview:null,errors}});
const many = {...inventory,entries:Array.from({length:14},() => ({}))};
const countErrors = classifyStepManufacturingFeatures(many).errors;
includes(errorHtmlFor(countErrors),'STEP-Inventareintrag 13');
const thirteen = countErrors.find(e => e.includes('13:'));
for (const raw of [thirteen+' suffix','prefix '+thirteen,thirteen.replace('13:', '13.0:'),thirteen.replace('13:', '-13:')])
  assert.equal(messages.overviewError(raw),raw);
const custom = 'Original text 3.14150 mm · -5.001 mm';
includes(errorHtmlFor([custom]),custom);
includes(html({...props,reason:custom}),custom);
const mismatch = structuredClone(args.classificationResult);
mismatch.classification.features[3].sourceReferences.faceIds.push(999);
const mismatched = overview({classificationResult:mismatch});
checkErrors(mismatched);
includes(html({...props,featureOverview:mismatched}),'Merkmal 3');
const off = structuredClone(args.classificationResult);
off.classification.features[0].geometry.depthMm = -3.125;
const signed = html({...props,featureOverview:overview({classificationResult:off})});
includes(signed,(-3.125).toFixed(2)+' mm');
assert.deepEqual({props,args},snapshot);

assert.deepEqual(defaultOperationsProject,operationsBefore);
assert.deepEqual(props.report.features.map(f=>f.coverage),['CONDITIONAL','UNKNOWN']);
assert.equal((output.match(/Sackbohrung/g)??[]).length,2,'two independent producer statements survive translation');
includes(output,'nicht nachgewiesen');
includes(output,'keine Fertigung frei');
assert.equal(output.match(/class="advisor-feature-card[ "]/g).length,entries.length);
assert.equal(output.match(/data-tool-id="/g).length,options.length);
console.log('PASS original CAM project, exact diagnostics, units and status preserved');

// Domain-specific messages must not leak into unrelated original fields.
for (const raw of errorSet) {
  assert.equal(messages.overviewError(raw + ' (new detail)'),raw + ' (new detail)');
}
const changedCheck = {...options[0].review.checks[3],reason:'Unknown warning.'};
assert.equal(messages.reviewLabel(changedCheck),changedCheck.label);
assert.equal(messages.reviewReason(changedCheck),changedCheck.reason);
const originalWire = entries.find(c=>c.classification.geometryKind==='contour-wire').classification;
const opposite = originalWire.geometry.topology==='closed' ? 'open' : 'closed';
assert.equal(messages.geometryMessage({...originalWire,geometry:{...originalWire.geometry,topology:opposite}},
  'evidence',originalWire.evidence[0]),originalWire.evidence[0].statement);
assert.equal(messages.geometryMessage({...boundary.classification,geometry:{...boundary.classification.geometry,resolution:'future'}},
  'evidence',boundary.classification.evidence[0]),boundary.classification.evidence[0].statement);
const mismatchedAdvice = structuredClone(props);
mismatchedAdvice.cuttingAdvice[0].toolName += ' (other)';
assert.equal(rows(mismatchedAdvice)[0].proposal,null);
mismatchedAdvice.cuttingAdvice[0].toolName = props.cuttingAdvice[0].toolName;
mismatchedAdvice.cuttingAdvice[0].spindleRpm = NaN;
assert.equal(rows(mismatchedAdvice)[0].spindleRpm,null);
assert.deepEqual(proposeStepOperations(props.report,props.matches,[...props.cuttingAdvice,props.cuttingAdvice[0]]).map(p=>p.toolId),
  props.operationProposals.filter(p=>p.toolId!==props.cuttingAdvice[0].toolId).map(p=>p.toolId));
// Verify all static G2/G3 error variants against their producer literals as a
// drift guard in addition to the malformed inventories and contexts above.
for (const name of ['stepFeatureClassification','stepAdvisorFeatureOverview']) {
  for (const [,raw] of source(name).matchAll(/['`]([^'`\n]+\.)['`]/g)) {
    if (raw.startsWith('${prefix}: ')) {
      const error = raw.replace('${prefix}', 'STEP inventory entry 15');
      assert.notEqual(messages.overviewError(error),error,error);
    } else if (raw.startsWith('STEP ') || (name==='stepAdvisorFeatureOverview' && !raw.includes('${'))) {
      if (messages.assessmentReason(raw) === raw) assert.notEqual(messages.overviewError(raw),raw,raw);
    }
  }
}
console.log('PASS 011-G4-C4 German STEP Advisor messages');
