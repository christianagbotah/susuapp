import {mkdirSync,copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const dir=new URL('../src/generated/',import.meta.url);
mkdirSync(fileURLToPath(dir),{recursive:true});
copyFileSync(fileURLToPath(new URL('../../mobile-native/src/api.ts',import.meta.url)),fileURLToPath(new URL('api.ts',dir)));
