import { parse } from "@babel/parser";
import { decode, encode } from "@jridgewell/sourcemap-codec";
import assert from "node:assert/strict";

// Royale maps to generated AS3 classes. Rebase those positions to the
// original frame scripts before esbuild composes the final bundle map.
export function debugProject(files, ranges, sources, request) {
  const names = Object.keys(sources);
  const lines = [[]]; // project.js opens the link factory on line one
  const pending = new Set(request.lines);
  const output = [];
  for (const { name, js, map } of files) {
    const mapped = decode(map.mappings);
    const statements = new Map();
    // Only stop at statements in a block. An insertion in an expression
    // or a single-line if without braces would alter the program.
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.type === "BlockStatement")
        for (const statement of node.body)
          if (statement.type !== "FunctionDeclaration")
            statements.set(
              statement.loc.start.line,
              statement.loc.start.column,
            );
      for (const child of Object.values(node)) visit(child);
    }
    visit(parse(js).program);
    const local = ranges.filter((range) => range.className === name);
    for (const [i, line] of js.split("\n").entries()) {
      const segments = [];
      for (const [column, , row, col] of mapped[i] ?? []) {
        if (row === undefined) continue;
        const range = local.find(
          (r) => row >= r.line - 1 && row < r.line - 1 + r.count,
        );
        const file = range?.file ?? name + ".as";
        const original = range ? row + 1 - range.line : row;
        if (
          !range &&
          (!sources[file] || row >= sources[file].split("\n").length)
        )
          continue;
        segments.push([column, names.indexOf(file), original, col]);
      }
      const first = segments[0];
      const start = statements.get(i + 1);
      if (
        first &&
        start !== undefined &&
        names[first[1]] === request.file &&
        pending.delete(first[2] + 1)
      ) {
        const pause = "debugger; ";
        for (const segment of segments) segment[0] += pause.length;
        segments.unshift([start, ...first.slice(1)]);
        output.push(line.slice(0, start) + pause + line.slice(start));
      } else output.push(line);
      lines.push(segments);
    }
  }
  assert(
    !pending.size,
    "Choose executable lines for breakpoints: " + [...pending].join(", "),
  );
  const data = {
    version: 3,
    sources: names.map((n) => "as3://studio/" + n),
    sourcesContent: Object.values(sources),
    names: [],
    mappings: encode(lines),
  };
  return {
    code: output.join("\n"),
    suffix:
      "\n//# sourceMappingURL=data:application/json;base64," +
      Buffer.from(JSON.stringify(data)).toString("base64") +
      "\n",
  };
}
