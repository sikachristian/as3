import { parse } from "@babel/parser";

// AS2 and TypeScript have similar type annotations but different member
// declarations. Change only class-level tokens. Nested functions, comments
// and strings must survive intact, as must the original line numbers.
// Imports can only refer to the project's in-memory classes and builtins.
const tokens =
  /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|\bimport\s+(?:[\w$]+\.)*(?:[\w$]+|\*)\s*;?|\bdynamic\s+class\b|[\w$]+(?:\.[\w$]+)*|[^\s]/g;
export function normalizeClasses(source, packages = new Map()) {
  let declaration = false,
    depth = 0,
    memberDepth = -1,
    name,
    method;
  return source.replace(tokens, (token) => {
    if (token.startsWith("/")) return token;
    if (/^import\s/.test(token)) return token.replace(/[^\r\n]/g, " ");
    if (/^dynamic\s/.test(token)) {
      declaration = true;
      return token.replace("dynamic", "       ");
    }
    if (token === "class" || token === "interface") declaration = true;
    else if (declaration) {
      const path = token.split(".");
      name = path.pop();
      packages.set(name, path);
      memberDepth = depth + 1;
      declaration = false;
      return name;
    } else if (token === "{") depth++;
    else if (token === "}") {
      if (depth === memberDepth) memberDepth = -1;
      depth--;
    } else if (depth === memberDepth) {
      if (method) {
        method = false;
        if (token === name) return "constructor";
      }
      if (token === "function" || token === "var") {
        method = token === "function";
        return "";
      }
    }
    return token;
  });
}

export function parseClassScript(source) {
  const packages = new Map();
  const ast = parse(normalizeClasses(source, packages), {
    plugins: ["typescript"],
    attachComment: false,
  });
  for (const node of ast.program.body) {
    const contract = node.type === "TSInterfaceDeclaration";
    if (!contract && node.type !== "ClassDeclaration") continue;
    const bases = contract ? node.extends : node.implements;
    node.interfaces = (bases ?? []).map(
      ({ expression: e }) => e.right?.name ?? e.name,
    );
    delete node.implements;
    if (contract) {
      if (node.body.body.some((m) => m.type !== "TSMethodSignature"))
        throw Error("Expected interface method signatures in " + node.id.name);
      node.contract = true;
      node.type = "ClassDeclaration";
      node.body = { type: "ClassBody", body: [] };
      delete node.extends;
    }
    // Class files are keyed by their simple name. Keep the qualified target
    // for resolution and the final segment for dependency ordering.
    node.path = packages.get(node.id.name);
    if (node.superClass?.type === "MemberExpression")
      node.superClass.name = node.superClass.property.name;
  }
  return ast;
}
