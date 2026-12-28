import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const app=fs.readFileSync('src/App.svelte','utf8');
const preflightSource=fs.readFileSync('src/lib/JobPreflightPanel.svelte','utf8');
const preflightLogic=fs.readFileSync('src/lib/jobPreflight.ts','utf8');
const gcodeSource=fs.readFileSync('src/lib/jobGcode.ts','utf8');
assert.match(app,/validateJob\(\{summary:importSummary[^\n]*operations:operationsProject\.operations/);
assert.match(app,/<JobPreflightPanel result=\{jobPreflight\}/);
assert.match(app,/activeStep==='Prüfen'\}\{#if importSummary\}/);
assert.match(preflightLogic,/const level:JobPreflightLevel=opErrors\.length\?'fail':opWarnings\.length\?'warn':'pass'/);
assert.match(gcodeSource,/if\(preflight\.level==='fail'\)return\{ok:false/);
assert.match(preflightSource,/op\.errors\[0\]/);
assert.match(preflightSource,/op\.warnings\[0\]/);
assert.match(preflightSource,/op\.errors as message/);
assert.match(preflightSource,/op\.warnings as message/);

const vite=await createServer({configFile:false,plugins:[svelte()],logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}});
try{
  const {render}=await vite.ssrLoadModule('svelte/server');
  const {default:JobPreflightPanel}=await vite.ssrLoadModule('/src/lib/JobPreflightPanel.svelte');
  const result={level:'warn',operations:[{id:'op-1',index:1,kind:'contour',label:'Kontur',detail:'3 mm tief',canonical:'1 Werkzeugbahn',level:'warn',errors:['Blocker bleibt sichtbar'],warnings:['Manuell prüfen'],toolAssembly:null,fixtureCollision:null,machineEnvelope:null,spindleHead:null,toolpath:null}],enabledCount:1,toolChanges:0,errors:[],warnings:['Manuell prüfen'],stockSimulation:null};
  const html=render(JobPreflightPanel,{props:{result}}).body;
  assert.match(html,/<strong[^>]*>WARN<\/strong>/);
  assert.ok(html.includes('Blocker bleibt sichtbar'));
  assert.ok(html.includes('Manuell prüfen'));
  assert.match(html,/details/,'complete operation diagnostics remain available in the expandable detail');
}finally{await vite.close();}

console.log('PASS 011-G4-C3: active Job Preflight rendering, diagnostics and fail-closed NC boundary');
