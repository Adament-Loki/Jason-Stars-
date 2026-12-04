import { defaultTechRoot, loadTechLibrary } from "./tech-library.js";

const root = process.argv[2] ?? defaultTechRoot();
const result = loadTechLibrary(root);
if (!result.ok) {
  console.error(`${result.problems.length} PROBLEM(S):`);
  for (const problem of result.problems) console.error(` - ${problem}`);
  process.exit(1);
}
const { registry, warnings } = result;
console.log(`components: ${registry.componentCount}   hulls: ${registry.hullCount}`);
if (warnings.length > 0) {
  console.log(`${warnings.length} warning(s):`);
  for (const warning of warnings) console.log(` - ${warning}`);
}
console.log("OK: scale42 library valid.");
