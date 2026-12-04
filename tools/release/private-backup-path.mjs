import fs from 'node:fs';
import path from 'node:path';

/** Resolve the existing parent before creating a new private export directory. */
export function privateBackupDirectory(repository, directory) {
  const root=fs.realpathSync(repository);
  const requested=path.resolve(directory);
  const parent=fs.realpathSync(path.dirname(requested));
  const destination=path.join(parent,path.basename(requested));
  const relative=path.relative(root,destination);
  if(relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep)))throw new Error('Storage backup must be outside Git');
  try{fs.lstatSync(requested);throw new Error('Storage backup requires a new private directory');}
  catch(error){if(error.code!=='ENOENT')throw error;}
  return destination;
}
