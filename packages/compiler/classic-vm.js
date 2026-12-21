import { nativeInstance, text } from "./classic-library.js";

// Host property access goes exclusively through the supplied capabilities.
// No source string is run by JS and AVM1 prototypes are private to one movie.
const BREAK = Symbol(),
  CONTINUE = Symbol();
class Thrown extends Error {
  constructor(value) {
    super(text(value));
    this.value = value;
  }
}

export function classicVM(
  version,
  { get, set, has, remove, keys, globals, isClip = () => false },
) {
  const key = version === 1 ? (k) => text(k).toLowerCase() : text;
  const prototypes = new WeakMap(),
    accessors = new WeakMap();
  const functions = new WeakSet(),
    localFrames = new WeakSet();
  const classes = new WeakSet(),
    contracts = new WeakMap();
  let depth = 0,
    fuel;
  // Synchronous gotoAndPlay, recursive calls and callbacks from native array
  // operations must all spend the same budget until control returns to Flash.
  function enter(fn) {
    if (!depth) fuel = 100000;
    if (depth >= 64) throw RangeError("ActionScript call depth exceeded");
    depth++;
    try {
      return fn();
    } finally {
      depth--;
    }
  }
  function tick(cost = 1) {
    if ((fuel -= cost) < 0)
      throw RangeError("ActionScript instruction limit exceeded");
  }
  // Account for potentially large results which a single native call or
  // concatenation can allocate without executing many interpreted instructions.
  function charge(result) {
    if (Array.isArray(result)) tick(1 + (result.length >> 4));
    else if (typeof result === "string") tick(1 + (result.length >> 7));
    return result;
  }

  function owns(object, name) {
    return has(object, name) || accessors.get(object)?.has(name);
  }
  function holder(object, name) {
    while (prototypes.has(object) && !owns(object, name)) {
      tick();
      object = prototypes.get(object);
    }
    return object;
  }
  function lookup(object, property) {
    const name = key(property),
      target = holder(object, name);
    const accessor = accessors.get(target)?.get(name);
    return accessor ? accessor.get?.call(object) : get(target, name);
  }
  function write(object, name, value) {
    const accessor = accessors.get(holder(object, name))?.get(name);
    const length = Array.isArray(object) ? object.length : null;
    if (accessor) accessor.set?.call(object, value);
    else set(object, name, value);
    if (length !== null && object.length > length)
      tick(1 + ((object.length - length) >> 4));
    return value;
  }
  function local(ctx, name) {
    return ctx.chain.find((obj) => owns(holder(obj, name), name));
  }
  function reference(node, ctx) {
    if (node.type === "Identifier") {
      const name = key(node.name);
      return [local(ctx, name) ?? ctx.scope, name];
    }
    return [
      expr(node.object, ctx),
      key(node.computed ? expr(node.property, ctx) : node.property.name),
    ];
  }
  function call(fn, scope, args) {
    if (typeof fn !== "function")
      throw TypeError("Expected an ActionScript function");
    return charge(Reflect.apply(fn, scope, args));
  }
  function constructor(fn) {
    functions.add(fn);
    set(fn, "prototype", new Map([["constructor", fn]]));
    return fn;
  }
  function construct(fn, scope, args = []) {
    if (!functions.has(fn)) return call(fn, scope, args);
    const proto = get(fn, "prototype");
    if (proto instanceof Map) prototypes.set(scope, proto);
    const result = call(fn, scope, args);
    return result != null && typeof result === "object" ? result : scope;
  }
  function instance(object, fn) {
    if (typeof fn !== "function") return false;
    if (nativeInstance(object, fn)) return true;
    if (fn === globals.get(key("Array"))) return Array.isArray(object);
    if (fn === globals.get(key("Date"))) return object instanceof Date;
    if (fn === globals.get(key("Object"))) return object instanceof Object;
    if (fn === globals.get(key("MovieClip")) && isClip(object)) return true;
    const prototype = get(fn, "prototype"),
      layers = new Set([object]);
    // Resolve interfaces lazily so a project can list them after its classes.
    // A Set also terminates a circular interface hierarchy.
    for (const layer of layers) {
      tick();
      const parent = prototypes.get(layer);
      if (parent) {
        if (parent === prototype) return true;
        layers.add(parent);
      }
      const contract = contracts.get(layer);
      if (contract)
        for (const name of contract.names) {
          tick();
          const target = lookup(contract.scope, name) ?? globals.get(name);
          if (target === fn) return true;
          layers.add(get(target, "prototype"));
        }
    }
    return false;
  }

  function closure(node, outer, method) {
    const fn = function (...args) {
      return enter(() => {
        tick(1 + node.params.length + args.length);
        const vars = new Map([["arguments", args]]);
        localFrames.add(vars);
        set(args, "callee", fn);
        if (node.id) vars.set(key(node.id.name), fn);
        node.params.forEach((p, i) => vars.set(key(p.name), args[i]));
        const self = this ?? outer.scope;
        const chain = method
          ? [vars, self, method.type, ...outer.chain]
          : [vars, ...outer.chain];
        const inner = { vars, chain, self, scope: outer.scope, method };
        return block(node.body.body, inner)?.value;
      });
    };
    return constructor(fn);
  }

  function defineClass(node, ctx) {
    tick(1 + node.body.body.length);
    const base = node.superClass && expr(node.superClass, ctx);
    if (node.superClass && typeof base !== "function")
      throw TypeError("Unknown base class " + node.id.name);
    const fields = [];
    let init;
    const type = constructor(function (...args) {
      return enter(() => {
        if (node.contract)
          throw TypeError("Cannot instantiate interface " + node.id.name);
        if (base && !explicitSuper) call(base, this, args);
        const inner = { ...ctx, chain: [this, type, ...ctx.chain], self: this };
        for (const field of fields)
          set(this, key(field.key.name), expr(field.value, inner));
        if (init) call(init, this, args);
      });
    });
    const proto = get(type, "prototype");
    classes.add(type);
    if (node.interfaces?.length)
      contracts.set(proto, { scope: ctx.vars, names: node.interfaces });
    const inherited = base && get(base, "prototype");
    if (inherited) prototypes.set(proto, inherited);
    if (base) prototypes.set(type, base);
    set(ctx.vars, key(node.id.name), type);
    if (node.path?.length) {
      let namespace = ctx.vars;
      for (const segment of node.path) {
        if (!has(namespace, segment)) set(namespace, segment, new Map());
        namespace = get(namespace, segment);
        if (!(namespace instanceof Map))
          throw TypeError("Invalid package " + segment);
      }
      set(namespace, node.id.name, type);
    }
    let explicitSuper = false;
    for (const member of node.body.body) {
      const target = member.static ? type : proto;
      const name = key(member.key.name);
      if (member.type === "ClassProperty") {
        if (member.static)
          set(
            type,
            name,
            expr(member.value, {
              ...ctx,
              chain: [type, ...ctx.chain],
              self: type,
            }),
          );
        else fields.push(member);
        continue;
      }
      const fn = closure(member, ctx, {
        type,
        base,
        parent: member.static ? base : inherited,
      });
      if (member.kind === "constructor") {
        init = fn;
        explicitSuper =
          member.body.body[0]?.expression?.callee?.type === "Super";
      } else if (member.kind === "method") set(target, name, fn);
      else {
        if (!accessors.has(target)) accessors.set(target, new Map());
        const fields = accessors.get(target),
          descriptor = fields.get(name) ?? {};
        descriptor[member.kind] = fn;
        fields.set(name, descriptor);
      }
    }
  }

  // Keep references intact for identity comparisons. Other operators can
  // coerce an Array recursively, which requires the library's bounded join.
  const primitive = (v) =>
    Array.isArray(v) || v instanceof Map || typeof v === "function"
      ? text(v)
      : v;
  const operations = new Map(
    Object.entries({
      "+": (a, b) => a + b,
      "-": (a, b) => a - b,
      "*": (a, b) => a * b,
      "/": (a, b) => a / b,
      "%": (a, b) => a % b,
      ">": (a, b) => a > b,
      "<": (a, b) => a < b,
      ">=": (a, b) => a >= b,
      "<=": (a, b) => a <= b,
      "&": (a, b) => a & b,
      "|": (a, b) => a | b,
      "^": (a, b) => a ^ b,
      "<<": (a, b) => a << b,
      ">>": (a, b) => a >> b,
      ">>>": (a, b) => a >>> b,
    }),
  );
  function binary(op, left, right) {
    if (op === "instanceof") return instance(left, right);
    if (op === "in") {
      const name = key(left);
      return !!owns(holder(right, name), name);
    }
    if (op === "===") return left === right;
    if (op === "!==") return left !== right;
    if (op === "==" || op === "!=") {
      const equal =
        typeof left === typeof right
          ? left === right
          : primitive(left) == primitive(right);
      return op === "==" ? equal : !equal;
    }
    const operation = operations.get(op);
    if (!operation) throw Error("Unsupported ActionScript operator " + op);
    const result = operation(primitive(left), primitive(right));
    if (typeof result === "string" && result.length > 1048576)
      throw RangeError("ActionScript value too large");
    return charge(result);
  }
  function unary(node, ctx) {
    if (node.operator === "delete")
      return remove(...reference(node.argument, ctx));
    const value = expr(node.argument, ctx);
    switch (node.operator) {
      case "!":
        return !value;
      case "-":
        return -primitive(value);
      case "+":
        return +primitive(value);
      case "~":
        return ~primitive(value);
      case "typeof":
        return isClip(value)
          ? "movieclip"
          : value === null
            ? "null"
            : typeof value;
      case "void":
        return undefined;
    }
  }
  function invoke(node, ctx) {
    const target = node.callee;
    let self = ctx.scope,
      fn;
    if (target.type === "MemberExpression") {
      const [owner, name] = reference(target, ctx);
      self = target.object.type === "Super" ? ctx.self : owner;
      fn = lookup(owner, name);
    } else if (target.type === "Super") {
      self = ctx.self;
      fn = ctx.method.base;
    } else if (target.type === "Identifier") {
      const name = key(target.name),
        owner = local(ctx, name) ?? globals;
      if (owner !== globals && !localFrames.has(owner)) self = owner;
      fn = lookup(owner, name);
    } else fn = expr(target, ctx);
    if (typeof fn !== "function")
      throw TypeError(
        "Unsupported ActionScript call " +
          (target.name ?? target.property?.name ?? "expression"),
      );
    const args = node.arguments.map((arg) => expr(arg, ctx));
    if (node.type === "NewExpression") return construct(fn, new Map(), args);
    if (
      target.type !== "Super" &&
      (classes.has(fn) || fn === globals.get(key("MovieClip")))
    )
      return instance(args[0], fn) ? args[0] : null;
    return call(fn, self, args);
  }
  function expr(node, ctx) {
    tick();
    if (!node) return undefined;
    switch (node.type) {
      case "NumericLiteral":
      case "StringLiteral":
      case "BooleanLiteral":
        return node.value;
      case "NullLiteral":
        return null;
      case "ThisExpression":
        return ctx.self;
      case "Super":
        return ctx.method.parent;
      case "Identifier": {
        const name = key(node.name);
        const target = local(ctx, name) ?? globals;
        return lookup(target, name);
      }
      case "FunctionExpression":
        return closure(node, ctx);
      case "MemberExpression":
        return lookup(...reference(node, ctx));
      case "ObjectExpression": {
        const value = new Map();
        for (const p of node.properties) {
          const name = p.computed
            ? expr(p.key, ctx)
            : (p.key.name ?? p.key.value);
          set(value, key(name), expr(p.value, ctx));
        }
        return value;
      }
      case "ArrayExpression": {
        if (node.elements.length > 65536)
          throw RangeError("Array literal too large");
        return node.elements.map((v) => expr(v, ctx));
      }
      case "UnaryExpression":
        return unary(node, ctx);
      case "BinaryExpression":
        return binary(
          node.operator,
          expr(node.left, ctx),
          expr(node.right, ctx),
        );
      case "LogicalExpression": {
        const left = expr(node.left, ctx);
        if (node.operator === "&&") return left && expr(node.right, ctx);
        if (node.operator === "||") return left || expr(node.right, ctx);
        return left ?? expr(node.right, ctx);
      }
      case "ConditionalExpression":
        return expr(
          expr(node.test, ctx) ? node.consequent : node.alternate,
          ctx,
        );
      case "SequenceExpression": {
        let value;
        for (const e of node.expressions) value = expr(e, ctx);
        return value;
      }
      case "UpdateExpression": {
        const [o, k] = reference(node.argument, ctx);
        const old = +primitive(lookup(o, k));
        const next = write(o, k, old + (node.operator === "++" ? 1 : -1));
        return node.prefix ? next : old;
      }
      case "AssignmentExpression": {
        const [o, k] = reference(node.left, ctx);
        const value =
          node.operator === "="
            ? expr(node.right, ctx)
            : binary(
                node.operator.slice(0, -1),
                lookup(o, k),
                expr(node.right, ctx),
              );
        return write(o, k, value);
      }
      case "CallExpression":
      case "NewExpression":
        return invoke(node, ctx);
      default:
        throw Error("Unsupported ActionScript expression " + node.type);
    }
  }

  // A return (even return with no value) must cross every block and loop.
  // Break and continue are consumed only by their own switch or loop.
  function block(body, ctx) {
    tick(1 + body.length);
    for (const n of body)
      if (n.type === "FunctionDeclaration")
        set(ctx.vars, key(n.id.name), closure(n, ctx));
    for (const n of body) {
      const flow = statement(n, ctx);
      if (flow) return flow;
    }
  }
  function loop(node, ctx) {
    if (node.init) statement(node.init, ctx);
    let first = node.type === "DoWhileStatement";
    while (first || !node.test || expr(node.test, ctx)) {
      first = false;
      const flow = statement(node.body, ctx);
      if (flow === BREAK) break;
      if (flow && flow !== CONTINUE) return flow;
      if (node.update) expr(node.update, ctx);
    }
  }
  function forIn(node, ctx) {
    for (const name of charge(keys(expr(node.right, ctx)))) {
      if (node.left.type === "VariableDeclaration")
        set(ctx.vars, key(node.left.declarations[0].id.name), name);
      else write(...reference(node.left, ctx), name);
      const flow = statement(node.body, ctx);
      if (flow === BREAK) break;
      if (flow && flow !== CONTINUE) return flow;
    }
  }
  function select(node, ctx) {
    const value = expr(node.discriminant, ctx);
    let start = node.cases.findIndex(
      (c) => c.test && expr(c.test, ctx) === value,
    );
    if (start < 0) start = node.cases.findIndex((c) => !c.test);
    for (let i = start; i >= 0 && i < node.cases.length; i++) {
      const flow = block(node.cases[i].consequent, ctx);
      if (flow === BREAK) break;
      if (flow) return flow;
    }
  }
  function statement(node, ctx) {
    tick();
    switch (node.type) {
      case "BlockStatement":
        return block(node.body, ctx);
      case "EmptyStatement":
      case "FunctionDeclaration":
        break;
      case "ClassDeclaration":
        defineClass(node, ctx);
        break;
      case "VariableDeclaration":
        for (const { id, init } of node.declarations) {
          const name = key(id.name);
          if (init || !has(ctx.vars, name))
            write(ctx.vars, name, expr(init, ctx));
        }
        break;
      case "ExpressionStatement":
        expr(node.expression, ctx);
        break;
      case "ReturnStatement":
        return { value: expr(node.argument, ctx) };
      case "BreakStatement":
        return BREAK;
      case "ContinueStatement":
        return CONTINUE;
      case "ThrowStatement":
        throw new Thrown(expr(node.argument, ctx));
      case "TryStatement": {
        try {
          return statement(node.block, ctx);
        } catch (err) {
          if (!(err instanceof Thrown) || !node.handler) throw err;
          const slot = new Map([[key(node.handler.param.name), err.value]]);
          return statement(node.handler.body, {
            ...ctx,
            chain: [slot, ...ctx.chain],
          });
        } finally {
          if (node.finalizer) {
            const flow = statement(node.finalizer, ctx);
            if (flow) return flow;
          }
        }
      }
      case "IfStatement":
        if (expr(node.test, ctx)) return statement(node.consequent, ctx);
        if (node.alternate) return statement(node.alternate, ctx);
        break;
      case "WithStatement":
        return statement(node.body, {
          ...ctx,
          chain: [expr(node.object, ctx), ...ctx.chain],
        });
      case "ForInStatement":
        return forIn(node, ctx);
      case "ForStatement":
      case "WhileStatement":
      case "DoWhileStatement":
        return loop(node, ctx);
      case "SwitchStatement":
        return select(node, ctx);
      default:
        expr(node, ctx);
    }
  }
  function run(body, scope) {
    return enter(() =>
      block(body, { chain: [scope], self: scope, scope, vars: scope }),
    );
  }
  // External event dispatch may look up or invoke methods long after a frame
  // script spent its last instruction. Each outer entry gets its own budget.
  const external =
    (fn) =>
    (...args) =>
      enter(() => fn(...args));
  return {
    run,
    call: external(call),
    construct: external(construct),
    lookup: external(lookup),
    charge: tick,
  };
}
