import { parse } from "@babel/parser";

// The parser discards source annotations when the VM's data is serialized.
// Keep a compact signature long enough to check the project-local contract.
function annotation(node) {
  const info = node?.typeAnnotation;
  if (!info || info.type === "TSAnyKeyword") return "*";
  const name = info.typeName;
  if (name) return name.right?.name ?? name.name;
  if (info.type === "TSArrayType") return "Array";
  return info.type.slice(2).replace(/Keyword$/, "");
}

function signatures(node, contract) {
  const fields = new Map(),
    members = [];
  for (const member of node.body.body) {
    if (member.kind === "constructor") continue;
    if (member.computed || member.key?.type !== "Identifier")
      throw Error("Expected a named member in " + node.id.name);
    const name = member.key.name;
    const qualified = (member.static ? "static " : "") + name;
    // One getter / setter pair may share a name, but a property, method
    // or second getter must never silently overwrite an existing member.
    const mask = member.kind === "get" ? 1 : member.kind === "set" ? 2 : 3;
    const seen = fields.get(qualified) ?? 0;
    if (seen & mask)
      throw Error("Duplicate member " + node.id.name + "." + qualified);
    fields.set(qualified, seen | mask);
    if (member.type === "ClassProperty" || member.static) continue;
    const params = contract ? member.parameters : member.params;
    const args = params.map((p) => annotation(p.typeAnnotation));
    const result =
      member.kind === "set"
        ? "Void"
        : annotation(contract ? member.typeAnnotation : member.returnType);
    const id = (member.kind === "method" ? "" : member.kind + " ") + name;
    members.push([
      id,
      "(" + args.join(",") + "):" + result,
      member.accessibility ?? "public",
    ]);
  }
  return members;
}

// Project files may be provided in any order. Resolve interfaces by name
// and check inherited methods before the first frame of an export can run.
export function validateClasses(ordered) {
  const nodes = new Map(ordered.map((n) => [n.id.name, n]));
  const methods = new Map(
    ordered.map((n) => [
      n,
      new Map(
        n.signatures.map(([k, signature, access]) => [
          k,
          { signature, access },
        ]),
      ),
    ]),
  );
  const resolved = new Map(),
    visiting = new Set();
  let budget = 200000;
  function limit() {
    if (--budget < 0 || visiting.size > 128)
      throw Error("AS2 class graph too complex");
  }
  const parent = (node) => nodes.get(node.superClass?.name);
  function required(node) {
    if (resolved.has(node)) return resolved.get(node);
    const name = node.id.name;
    if (visiting.has(node))
      throw Error("Circular AS2 interface inheritance at " + name);
    visiting.add(node);
    limit();
    const needs = new Map();
    function include(entries) {
      for (const [id, signature] of entries) {
        limit();
        if (needs.has(id) && needs.get(id) !== signature)
          throw Error(
            "Conflicting AS2 interface signatures for " + name + "." + id,
          );
        needs.set(id, signature);
      }
    }
    const base = parent(node);
    if (base?.contract)
      throw Error(name + " must implement interface " + base.id.name);
    if (base) include(required(base));
    for (const id of node.interfaces) {
      const contract = nodes.get(id);
      if (!contract?.contract)
        throw Error("Expected AS2 interface " + id + " for " + name);
      include(required(contract));
    }
    if (node.contract) include(node.signatures);
    else
      for (const [id, expected] of needs) {
        let found;
        for (let owner = node; owner && !found; owner = parent(owner)) {
          limit();
          found = methods.get(owner).get(id);
        }
        if (found?.access !== "public" || found.signature !== expected)
          throw Error(name + " must implement public " + id + expected);
      }
    visiting.delete(node);
    resolved.set(node, needs);
    return needs;
  }
  for (const node of ordered) required(node);
  return ordered;
}

// AS2 and TypeScript have similar type annotations but different member
// declarations. Change only class-level tokens. Nested functions, comments
// and strings must survive intact, as must the original line numbers.
// Imports can only refer to the project's in-memory classes and builtins.
const tokens =
  /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|\[(?:Inspectable(?:List)?|Event|Style|IconFile|Collection|Component|TagName|Bindable|DefaultProperty)\b(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^"'\[\]])*\](?=\s*(?:\[|(?:class|interface|dynamic|public|private|static|var|function)\b))|\bimport\s+(?:[\w$]+\.)*(?:[\w$]+|\*)\s*;?|\bdynamic\s+class\b|[\w$]+(?:\.[\w$]+)*|[^\s]/g;
export function normalizeClasses(source, packages = new Map()) {
  let declaration = false,
    depth = 0,
    memberDepth = -1,
    grouping = 0,
    field = false,
    modifiers = "",
    previous,
    setter = false,
    skipReturn = false,
    name,
    method;
  return source.replace(tokens, (token) => {
    if (token.startsWith("/")) return token;
    const before = previous;
    previous = token;
    // Component metadata is used by the authoring inspector. It has no
    // executable meaning; never evaluate its argument expressions.
    if (
      /^import\s/.test(token) ||
      (token.startsWith("[") && token.length > 1 && before !== "=")
    )
      return token.replace(/[^\r\n]/g, " ");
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
      if (depth === memberDepth) {
        memberDepth = -1;
        field = false;
        modifiers = "";
      }
      depth--;
    } else if (depth === memberDepth) {
      if (method) {
        method = false;
        setter = token === "set";
        if (token === name) return "constructor";
      }
      // AS2 permits comma-separated declarations. Repeat any modifiers,
      // but leave commas inside calls, array literals and objects intact.
      if (token === "(" || token === "[") grouping++;
      else if (token === ")" || token === "]") grouping--;
      if (grouping) return token;
      // Babel rejects explicit return types on interface setters, while
      // AS2 commonly spells them as function set value(v:Number):Void.
      if (skipReturn) {
        skipReturn = false;
        if (!/^(Void|void)$/.test(token))
          throw Error("AS2 setters must return Void");
        return "";
      }
      if (setter && token === ":" && before === ")") {
        setter = false;
        skipReturn = true;
        return "";
      }
      if (token === ";") {
        field = false;
        modifiers = "";
      }
      if (field && token === ",") return "; " + modifiers;
      if (/^(public|private|static)$/.test(token)) {
        if (field) modifiers = "";
        field = false;
        if (modifiers.length > 8) throw Error("Too many AS2 member modifiers");
        modifiers += token + " ";
      }
      if (token === "var") {
        field = true;
        return "";
      }
      if (token === "function" && before !== "=") {
        method = true;
        field = false;
        modifiers = "";
        return "";
      }
    }
    return token;
  });
}

// AS2 permits a sequence of typed catch clauses. Babel accepts just one,
// so temporarily nest additional clauses at the end of the preceding
// block. Keep their exact offsets to distinguish a real nested try.
function catches(source) {
  const markers = new Set(),
    changes = new Map(),
    blocks = [];
  let pending, closed;
  for (const { 0: token, index } of source.matchAll(tokens)) {
    if (token.startsWith("//") || token.startsWith("/*")) continue;
    if (token === "catch") {
      pending = 0;
      if (closed) {
        changes.set(closed.index, ";try{}");
        pending = closed.extra + 1;
      }
    }
    closed = undefined;
    if (token === "{") {
      blocks.push(pending);
      pending = undefined;
    } else if (token === "}") {
      const extra = blocks.pop();
      if (extra !== undefined) {
        closed = { index, extra };
        if (extra > 0) changes.set(index, extra);
      }
    }
  }
  let result = "",
    offset = 0;
  for (const [index, insert] of changes) {
    result += source.slice(offset, index);
    if (typeof insert === "number") result += "}".repeat(insert + 1);
    else {
      markers.add(result.length + 1);
      result += insert;
    }
    offset = index + 1;
  }
  return { source: result + source.slice(offset), markers };
}

function restoreCatches(program, markers) {
  const nodes = [program];
  while (nodes.length) {
    const node = nodes.pop();
    if (node.type === "CatchClause") {
      node.catchType = annotation(node.param?.typeAnnotation);
      const body = node.body.body;
      if (markers.has(body.at(-1)?.start)) node.next = body.pop().handler;
    }
    for (const field of Object.values(node)) {
      if (Array.isArray(field)) {
        for (const child of field) if (child?.type) nodes.push(child);
      } else if (field?.type) nodes.push(field);
    }
  }
}

export function parseClassScript(source) {
  const packages = new Map();
  const normalized = normalizeClasses(source, packages);
  const handlers = normalized.includes("catch") && catches(normalized);
  const ast = parse(handlers ? handlers.source : normalized, {
    plugins: ["typescript"],
    attachComment: false,
  });
  if (handlers) restoreCatches(ast.program, handlers.markers);
  for (const node of ast.program.body) {
    const contract = node.type === "TSInterfaceDeclaration";
    if (!contract && node.type !== "ClassDeclaration") continue;
    const bases = contract ? node.extends : node.implements;
    node.interfaces = (bases ?? []).map(
      ({ expression: e }) => e.right?.name ?? e.name,
    );
    delete node.implements;
    if (contract && node.body.body.some((m) => m.type !== "TSMethodSignature"))
      throw Error("Expected interface method signatures in " + node.id.name);
    node.signatures = signatures(node, contract);
    if (contract) {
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
