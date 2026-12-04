// PostgreSQL COLLATE "C" compares UTF-8 bytes, not the host JavaScript locale.
export const compareCatalogNames=(a,b)=>Buffer.compare(Buffer.from(a,'utf8'),Buffer.from(b,'utf8'));
const own=(object,key)=>Object.hasOwn(object,key);
const ordered=(items,key)=>items.every((item,index)=>index===0||compareCatalogNames(key(items[index-1]),key(item))<=0);
export function prepareRelationPins(rows,forced,requiredNames){
 if(!Array.isArray(rows)||rows.length!==requiredNames.size)throw Error('CANONICAL_RELATION_CAPTURE_INCOMPLETE');
 const names=new Set();
 const pins=rows.map(({relation_name:name,state})=>{
  if(!requiredNames.has(name)||names.has(name)||!state||state.name!==name)throw Error('CANONICAL_RELATION_IDENTITY_INVALID');
  names.add(name);
  for(const key of ['owner','kind','rls','forceRls','options','columns','policies','triggers'])if(!own(state,key))throw Error('CANONICAL_RELATION_FIELD_MISSING');
  if(!Array.isArray(state.columns)||state.columns.some(column=>!own(column,'default')||!own(column,'notNull')||typeof column.name!=='string'||typeof column.type!=='string'))throw Error('CANONICAL_COLUMN_CAPTURE_INCOMPLETE');
  if(state.policies!==null){
   if(!Array.isArray(state.policies)||!ordered(state.policies,policy=>policy.name))throw Error('CANONICAL_POLICY_ORDER_INVALID');
   for(const policy of state.policies){
    for(const key of ['name','command','permissive','roles','using','check'])if(!own(policy,key))throw Error('CANONICAL_POLICY_CAPTURE_INCOMPLETE');
    if(!Array.isArray(policy.roles)||policy.roles.some(role=>typeof role!=='string'||!/^\D/.test(role))||!ordered(policy.roles,role=>role))throw Error('CANONICAL_POLICY_ROLES_INVALID');
   }
  }
  if(state.triggers!==null&&(!Array.isArray(state.triggers)||!ordered(state.triggers,trigger=>trigger.name)||state.triggers.some(trigger=>!own(trigger,'enabled')||!own(trigger,'definition'))))throw Error('CANONICAL_TRIGGER_CAPTURE_INCOMPLETE');
  // Preserve the database-produced arrays, expressions, defaults and resolved
  // role names exactly. Only the reviewed prospective RLS DDL changes flags.
  const expected=structuredClone(state);
  if(forced.has(name)&&['r','p'].includes(state.kind)){expected.rls=true;expected.forceRls=true;}
  return {relation_name:name,expected_state:expected};
 });
 return pins.sort((a,b)=>compareCatalogNames(a.relation_name,b.relation_name));
}
