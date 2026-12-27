export type StepAdvisorViewportSelection=Readonly<{
  featureId:string;
  faceIds:readonly number[];
  edgeIds:readonly number[];
}>;

const nativeIds=(ids:readonly number[])=>[...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>=0))];

export function toggleStepAdvisorViewportSelection(
  current:StepAdvisorViewportSelection|null,
  next:StepAdvisorViewportSelection
):StepAdvisorViewportSelection|null{
  if(current?.featureId===next.featureId)return null;
  if(typeof next.featureId!=='string'||!next.featureId)return null;
  const faceIds=nativeIds(next.faceIds),edgeIds=nativeIds(next.edgeIds);
  return faceIds.length||edgeIds.length?{featureId:next.featureId,faceIds,edgeIds}:null;
}
