import { nodeResolve } from "@rollup/plugin-node-resolve";

export default {
  input: "src/index.js",
  external: (id) =>
    id !== "." &&
    !id.startsWith("./") &&
    !id.startsWith("../") &&
    !id.startsWith("/"),
  output: [
    { file: "dist/index.js", format: "es", sourcemap: true },
    { file: "dist/index.cjs", format: "cjs", sourcemap: true },
  ],
  plugins: [nodeResolve()],
};
