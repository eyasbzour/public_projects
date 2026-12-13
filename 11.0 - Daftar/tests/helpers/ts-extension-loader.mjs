// Node's ESM loader requires a file extension, but some app modules import each other
// extensionlessly ('./pay'). Vite resolves those in the browser; this hook resolves them
// for the node:test runner by retrying relative specifiers with '.ts' appended.
export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier)) {
    try { return await nextResolve(`${specifier}.ts`, context) } catch { /* fall through to the real error below */ }
  }
  return nextResolve(specifier, context)
}
