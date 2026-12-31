// Qualification reporting only. A blocked workflow is never a successful
// workflow, and a failed static resource must never be hidden as navigation.
const staticTypes=new Set(['image','stylesheet','font','script','media','manifest']);
export function classifyPublicResponse({pathname,status,resourceType,knownProtectedWorkflow}) {
  if(status<400)return null;
  if(pathname.startsWith('/api/'))return 'api_failure';
  if(status===503 && knownProtectedWorkflow && !staticTypes.has(resourceType))return 'protected_workflow_blocker';
  return 'asset_failure';
}
