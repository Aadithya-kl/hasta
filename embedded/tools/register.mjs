// Lets plain Node run this folder's TypeScript tools without extra dependencies.
// Node strips (or, with --experimental-transform-types, transforms) the types itself;
// this hook only adds the `.ts` extension the workspace's imports leave out.
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
