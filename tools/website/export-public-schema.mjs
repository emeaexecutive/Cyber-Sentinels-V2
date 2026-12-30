import {writeFileSync,mkdirSync} from 'node:fs';
import {publicApiOpenApi} from '../../lib/public-api/v1/openapi.ts';
mkdirSync('public/documents',{recursive:true});
writeFileSync('public/documents/cyber-sentinels-public-api.openapi.json',JSON.stringify(publicApiOpenApi,null,2)+'\n');
