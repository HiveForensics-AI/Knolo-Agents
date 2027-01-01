export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@knolo/core") {
    throw new Error("optional @knolo/core peer is absent");
  }
  return nextResolve(specifier, context);
}
