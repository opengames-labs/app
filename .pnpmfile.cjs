// `openapi-typescript@7` requires the TypeScript 5 JS compiler API (`ts.factory`),
// whereas this workspace uses native TypeScript 7 (`tsgo`). Rebind `typescript`
// from a peerDependency to a scoped direct dependency on `openapi-typescript` so
// it stays locked in `pnpm-lock.yaml` without downgrading workspace TypeScript.
module.exports = {
  hooks: {
    readPackage(pkg) {
      if (pkg.name === "openapi-typescript") {
        if (pkg.peerDependencies) {
          delete pkg.peerDependencies.typescript;
        }
        pkg.dependencies = {
          ...pkg.dependencies,
          typescript: "5.9.3",
        };
      }
      return pkg;
    },
  },
};
