import path from 'node:path';
import {fileURLToPath} from 'node:url';
import base from '../../../psyflow-web-task139/vite.config.ts';
const workspace=fileURLToPath(new URL('../../../',import.meta.url));
export default env=>{
  const config=base(env);
  return {...config,cacheDir:path.join(workspace,'tmp/at139-vite-cache'),
    build:{...config.build,outDir:path.join(workspace,'tmp/at139-dist'),emptyOutDir:true},
    preview:{host:'127.0.0.1',port:4199,strictPort:true}};
};
