import fs from 'node:fs';
const read=path=>fs.readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const need=(s,t,l)=>{if(!s.includes(t))throw new Error(`008H-A24-A2b1 contract failed: ${l}`);};
const forbid=(s,t,l)=>{if(s.includes(t))throw new Error(`008H-A24-A2b1 contract failed: ${l}`);};
const native=read('src-tauri/native/occt_bridge.cpp');
const features=read('src/lib/stepManufacturingFeatures.ts');
const state=read('src/lib/threeDSurfaceTargetState.ts');
const target=read('src/lib/curvedFaceTarget.ts');

need(native,'const bool degenerated=BRep_Tool::Degenerated(edge)','native OCCT degeneracy remains authoritative');
need(native,'TopExp::MapShapes(edge,TopAbs_VERTEX,vertex_map)','degenerated-edge topology must enumerate native BRep vertices');
need(native,'vertex_map.Extent()!=1','ambiguous or missing collapsed vertex must not produce a location');
need(native,'BRep_Tool::Pnt(TopoDS::Vertex(vertex_map(1)))','degenerated-edge location must come from the unique native BRep vertex truth');
need(native,'\\\"degeneratedPoint\\\":','native bridge must export the collapsed topology location explicitly');
need(native,"if(!first_edge)out<<',';first_edge=false;",'every edge-map entry must retain its positional display slot');
need(native,'if(BRep_Tool::Degenerated(edge)){out<<"[]";return;}','a degenerated edge must retain an empty display slot without curve sampling');
need(native,'if(!std::isfinite(a)||!std::isfinite(b)||b<a){out<<"[]";return;}','an unsampleable edge must retain an empty display slot');
need(native,'i<=edge_map.Extent();++i)append_display_edge','display serialization must visit every native edge-map position');
need(features,'degeneratedPoint?:Point3Tuple','typed manufacturing edge must carry native degeneracy location');
need(features,'native Lage der degenerierten Kante fehlt oder ist ungültig.','degenerated edge without native location must fail closed');
need(features,'widerspricht der nativen Degenerated-Location.','compatibility start/end values must not contradict native degeneracy location');
need(features,'nicht degenerierte Kante darf keine Degenerated-Location tragen.','location truth must not appear on regular edges');
need(features,'degeneratedPoint:orientTuple3(edge.degeneratedPoint,orientation)','native degeneracy location must follow part orientation');

need(state,'selectedCurvedFaceTargetNeedsBoundaryProof','A23 boundary authority remains unchanged');
need(target,'verticalBoundaryCandidates','A19 candidates remain pending classification');
need(target,'if(Math.abs(hit-z)>1e-4)return null','multi-Z ambiguity remains fail closed');

for(const bad of [
  "kind==='sphere'&&edge.degenerated",
  "face.kind==='sphere'&&edge.degenerated",
])forbid(features,bad,`A2b1 native source must not infer classification from exported truth: ${bad}`);
forbid(state,'edge.degeneratedPoint','A24-A7 analytic sphere singularity must not require A2b1 edge-location truth');
forbid(state,'distance3(point,pole)<=tolerance','A24-A7 must not gate analytic sphere singularity on degenerated-edge location');

console.log('008H-A24-A2b1 native degenerated-edge location truth contract PASS');
