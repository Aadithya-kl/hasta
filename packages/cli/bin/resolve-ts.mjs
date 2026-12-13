// A Node module resolution hook used only by hasta-pack.mjs.
//
// The workspace packages are written for bundlers: they import each other with
// extensionless relative paths (`./types`) that point at `.ts` files. Node's own resolver
// wants the exact file name, so when it cannot find a relative import this hook tries
// `<path>.ts` and then `<path>/index.ts`. Everything else is left to Node.
//
// Paths are handled as file URLs, which Node resolves the same way on Windows, macOS and
// Linux.

const KNOWN_EXTENSION = /\.(?:[cm]?[jt]s|json)$/;

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !relative || KNOWN_EXTENSION.test(specifier)) {
      throw error;
    }
    for (const candidate of [`${specifier}.ts`, `${specifier}/index.ts`]) {
      try {
        return await nextResolve(candidate, context);
      } catch {
        // Try the next candidate.
      }
    }
    throw error;
  }
}
