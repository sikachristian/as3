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
  function boundedText(value) {
    const result = text(value);
    // Dynamic identifiers and numeric coercions can repeatedly scan the
    // same large string or flattened array without allocating a new one.
    if (result.length >= 128) tick(result.length >> 7);
    return result;
  }
  const key = version === 1 ? (k) => boundedText(k).toLowerCase() : boundedText;
  const movieKey = key("MovieClip");
  const arrayType = globals.get(key("Array")),
    objectType = globals.get(key("Object")),
    errorType = globals.get(key("Error"));
  const nativeBases = new WeakMap();
  // Only values created as script Objects participate. Environment, global
  // and lexical maps are implementation details, never Object instances.
  const objects = new WeakSet([
    get(arrayType, "prototype"),
    get(errorType, "prototype"),
  ]);
  const prototypes = new WeakMap(),
    accessors = new WeakMap();
  const functions = new WeakSet(),
    localFrames = new WeakSet();
  const classes = new WeakSet(),
    contracts = new WeakMap();
  const staticFields = new WeakMap();
  const declarations = new WeakMap();
  let caller = null;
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
  function prototypeOf(object) {
    const explicit = prototypes.get(object);
    if (explicit) return explicit;
    const ctor = Array.isArray(object)
      ? arrayType
      : nativeInstance(object, errorType)
        ? errorType
        : objects.has(object)
          ? objectType
          : null;
    if (ctor) {
      const candidate = get(ctor, "prototype");
      if (
        candidate instanceof Map &&
        candidate !== object &&
        !prototypes.has(candidate) &&
        !isClip(candidate)
      )
        return candidate;
    }
    // MovieClips placed on the stage were created by the player, outside
    // construct(). Keep their extensions local to this movie's constructor.
    const movie = globals.get(movieKey);
    if (movie && (isClip(object) || nativeInstance(object, movie))) {
      const candidate = get(movie, "prototype");
      if (
        candidate instanceof Map &&
        !isClip(candidate) &&
        !nativeInstance(candidate, movie)
      )
        return candidate;
    }
  }
  // Class files may be loaded in either order. Bind all class and package
  // names first, then initialize dependencies when a field or constructor
  // first needs them. Delete before entering to terminate cyclic references.
  function prepare(type) {
    const initialize = staticFields.get(type);
    if (initialize) {
      staticFields.delete(type);
      enter(initialize);
    }
  }
  function holder(object, name) {
    prepare(object);
    while (!owns(object, name)) {
      const parent = prototypeOf(object);
      if (!parent) break;
      tick();
      object = parent;
    }
    return object;
  }
  function lookup(object, property, receiver = object) {
    const name = key(property),
      target = holder(object, name);
    const accessor = accessors.get(target)?.get(name);
    if (accessor) return accessor.get?.call(receiver);
    if (name === "__proto__" && !has(object, name)) {
      const explicit = prototypes.get(object);
      if (explicit instanceof Map) return explicit;
    }
    if (name === key("isPrototypeOf") && receiver != null && !has(target, name))
      return (value) => {
        for (
          let current = prototypeOf(value);
          current;
          current = prototypeOf(current)
        ) {
          tick();
          if (current === receiver) return true;
        }
        return false;
      };
    // Instance fields live on the receiver even for a super.field access.
    return get(
      receiver !== target && !has(target, name) ? receiver : target,
      name,
    );
  }
  function write(object, name, value, receiver = object) {
    const accessor = accessors.get(holder(object, name))?.get(name);
    const length = Array.isArray(receiver) ? receiver.length : null;
    if (accessor) accessor.set?.call(receiver, value);
    else set(receiver, name, value);
    if (length !== null && receiver.length > length)
      tick(1 + ((receiver.length - length) >> 4));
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
      node.object.type === "Super" ? ctx.self : undefined,
    ];
  }
  function call(fn, scope, args) {
    if (typeof fn !== "function")
      throw TypeError("Expected an ActionScript function");
    const result = charge(Reflect.apply(fn, scope, args));
    if (fn === objectType && result !== args[0]) objects.add(result);
    return result;
  }
  function constructor(fn) {
    functions.add(fn);
    const proto = new Map([["constructor", fn]]);
    objects.add(proto);
    set(fn, "prototype", proto);
    return fn;
  }
  function construct(fn, scope, args = []) {
    prepare(fn);
    if (!functions.has(fn)) return call(fn, scope, args);
    // Allocate a true script array or error handle once, even through a
    // chain of user classes. No host prototype is linked to a script object.
    const native = nativeBases.get(fn);
    if (native === arrayType) scope = [];
    if (native === errorType) scope = call(errorType, null, []);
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
    if (fn === globals.get(movieKey) && isClip(object)) return true;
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

  // Function-scoped var bindings exist even before the declaration runs.
  // Inspect statement children only; a nested function owns its own vars.
  function localNames(body) {
    if (declarations.has(body)) return declarations.get(body);
    const names = new Set(),
      pending = [body];
    while (pending.length) {
      tick();
      const node = pending.pop();
      if (node.type === "VariableDeclaration") {
        for (const { id } of node.declarations) names.add(key(id.name));
      } else if (
        node.type !== "FunctionDeclaration" &&
        node.type !== "FunctionExpression" &&
        node.type !== "ClassDeclaration"
      ) {
        for (const field of [
          "body",
          "init",
          "left",
          "consequent",
          "alternate",
          "cases",
          "block",
          "handler",
          "finalizer",
        ]) {
          const child = node[field];
          if (Array.isArray(child)) {
            for (const entry of child) pending.push(entry);
          } else if (child) pending.push(child);
        }
      }
    }
    declarations.set(body, names);
    return names;
  }
  function closure(node, outer, method) {
    const fn = function (...args) {
      return enter(() => {
        tick(1 + node.params.length + args.length);
        const vars = new Map([["arguments", args]]);
        localFrames.add(vars);
        set(args, "callee", fn);
        set(args, "caller", caller);
        if (node.id) vars.set(key(node.id.name), fn);
        node.params.forEach((p, i) => vars.set(key(p.name), args[i]));
        const names = localNames(node.body);
        tick(names.size);
        for (const name of names)
          if (!vars.has(name)) vars.set(name, undefined);
        const self = this ?? outer.scope;
        const chain = method
          ? [vars, self, method.type, ...outer.chain]
          : [vars, ...outer.chain];
        const inner = { vars, chain, self, scope: outer.scope, method };
        const previous = caller;
        caller = fn;
        try {
          method?.initialize?.(inner);
          return block(node.body.body, inner)?.value;
        } finally {
          caller = previous;
        }
      });
    };
    return constructor(fn);
  }

  function defineClass(node, ctx) {
    tick(1 + node.body.body.length);
    const base = node.superClass && expr(node.superClass, ctx);
    if (node.superClass && typeof base !== "function")
      throw TypeError("Unknown base class " + node.id.name);
    const fields = [],
      statics = [];
    function initializeBase(owner, args) {
      if (base === errorType)
        set(
          owner,
          "message",
          args[0] === undefined ? "" : boundedText(args[0]),
        );
      else if (base === arrayType) {
        const array = call(arrayType, owner, args);
        set(owner, "length", array.length);
        for (const index of Object.keys(array)) set(owner, index, array[index]);
      } else call(base, owner, args);
    }
    function initialize(owner, members) {
      const inner = { ...ctx, chain: [owner, type, ...ctx.chain], self: owner };
      for (const field of members) {
        const name = key(field.key.name);
        // A typed declaration in a linked MovieClip often refers to a
        // child already placed on the timeline. Preserve its live handle.
        if (field.value || !has(owner, name))
          set(owner, name, expr(field.value, inner));
      }
    }
    let init;
    const type = constructor(function (...args) {
      return enter(() => {
        if (node.contract)
          throw TypeError("Cannot instantiate interface " + node.id.name);
        if (init) call(init, this, args);
        else {
          if (base) initializeBase(this, args);
          initialize(this, fields);
        }
      });
    });
    const proto = get(type, "prototype");
    if (base === arrayType || base === errorType) nativeBases.set(type, base);
    else if (nativeBases.has(base))
      nativeBases.set(type, nativeBases.get(base));
    classes.add(type);
    if (node.interfaces?.length)
      contracts.set(proto, { scope: ctx.vars, names: node.interfaces });
    const inherited = base && get(base, "prototype");
    if (inherited instanceof Map) prototypes.set(proto, inherited);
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
    for (const member of node.body.body) {
      const target = member.static ? type : proto;
      const name = key(member.key.name);
      if (member.type === "ClassProperty") {
        (member.static ? statics : fields).push(member);
        continue;
      }
      const method = {
        type,
        parent: member.static ? base : inherited,
      };
      if (member.kind === "constructor") {
        // Evaluate super arguments with constructor parameters in scope.
        // Derived field initializers can then observe the fully built base.
        const body = member.body.body;
        const first = body[0]?.expression;
        const args = first?.callee?.type === "Super" ? first.arguments : null;
        method.initialize = (inner) => {
          if (base)
            initializeBase(
              inner.self,
              args ? args.map((a) => expr(a, inner)) : [],
            );
          initialize(inner.self, fields);
        };
        init = closure(
          args ? { ...member, body: { body: body.slice(1) } } : member,
          ctx,
          method,
        );
        continue;
      }
      const fn = closure(member, ctx, method);
      if (member.kind === "method") set(target, name, fn);
      else {
        if (!accessors.has(target)) accessors.set(target, new Map());
        const fields = accessors.get(target),
          descriptor = fields.get(name) ?? {};
        descriptor[member.kind] = fn;
        fields.set(name, descriptor);
      }
    }
    if (ctx.deferred) {
      staticFields.set(type, () => {
        prepare(base);
        initialize(type, statics);
      });
      ctx.deferred.push(type);
    } else initialize(type, statics);
  }

  // Keep references intact for identity comparisons. Other operators can
  // coerce an Array recursively, which requires the library's bounded join.
  const primitive = (v) =>
    Array.isArray(v) ||
    v instanceof Map ||
    typeof v === "function" ||
    typeof v === "string"
      ? boundedText(v)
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
      const [owner, name, receiver = owner] = reference(target, ctx);
      self = receiver;
      fn = lookup(owner, name, self);
    } else if (target.type === "Super") {
      throw TypeError("super() must be the first constructor statement");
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
    if (classes.has(fn) || fn === globals.get(movieKey))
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
        objects.add(value);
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
        const [o, k, receiver] = reference(node.argument, ctx);
        const old = +primitive(lookup(o, k, receiver));
        const next = write(
          o,
          k,
          old + (node.operator === "++" ? 1 : -1),
          receiver,
        );
        return node.prefix ? next : old;
      }
      case "AssignmentExpression": {
        const [o, k, receiver] = reference(node.left, ctx);
        const value =
          node.operator === "="
            ? expr(node.right, ctx)
            : binary(
                node.operator.slice(0, -1),
                lookup(o, k, receiver),
                expr(node.right, ctx),
              );
        return write(o, k, value, receiver);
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
  function iteration(body, ctx, labels) {
    const flow = statement(body, ctx);
    if (flow?.jump === CONTINUE && labels?.has(flow.name)) return CONTINUE;
    return flow;
  }
  function loop(node, ctx, labels) {
    if (node.init) statement(node.init, ctx);
    let first = node.type === "DoWhileStatement";
    while (first || !node.test || expr(node.test, ctx)) {
      first = false;
      const flow = iteration(node.body, ctx, labels);
      if (flow === BREAK) break;
      if (flow && flow !== CONTINUE) return flow;
      if (node.update) expr(node.update, ctx);
    }
  }
  function forIn(node, ctx, labels) {
    const object = expr(node.right, ctx);
    const names = new Set(charge(keys(object)));
    // Include enumerable prototype properties once. An own, non-enumerable
    // property also shadows an inherited name; don't expose it by accident.
    for (let owner = prototypeOf(object); owner; owner = prototypeOf(owner)) {
      tick();
      for (const name of charge(keys(owner))) {
        if (name !== "constructor" && holder(object, name) === owner)
          names.add(name);
      }
    }
    for (const name of names) {
      if (node.left.type === "VariableDeclaration")
        set(ctx.vars, key(node.left.declarations[0].id.name), name);
      else {
        const [owner, key, receiver] = reference(node.left, ctx);
        write(owner, key, name, receiver);
      }
      const flow = iteration(node.body, ctx, labels);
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
  function catches(value, type, ctx) {
    tick();
    if (!type || type === "*") return true;
    if (type === "Object") return value != null;
    if (type === "Boolean" || type === "String" || type === "Number")
      return typeof value === type.toLowerCase();
    const target = local(ctx, type) ?? globals;
    return instance(value, lookup(target, type));
  }
  function statement(node, ctx, labels) {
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
      case "LabeledStatement": {
        const targets = new Set();
        let body = node;
        while (body.type === "LabeledStatement") {
          tick();
          targets.add(body.label.name);
          body = body.body;
        }
        const flow = statement(body, ctx, targets);
        if (flow?.jump === BREAK && targets.has(flow.name)) break;
        return flow;
      }
      case "BreakStatement":
      case "ContinueStatement": {
        const jump = node.type === "BreakStatement" ? BREAK : CONTINUE;
        return node.label ? { jump, name: node.label.name } : jump;
      }
      case "ThrowStatement":
        throw new Thrown(expr(node.argument, ctx));
      case "TryStatement": {
        try {
          return statement(node.block, ctx);
        } catch (err) {
          if (!(err instanceof Thrown)) throw err;
          let handler = node.handler;
          while (handler && !catches(err.value, handler.catchType, ctx))
            handler = handler.next;
          if (!handler) throw err;
          const slot = new Map();
          if (handler.param) slot.set(key(handler.param.name), err.value);
          return statement(handler.body, {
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
      case "WithStatement": {
        const target = expr(node.object, ctx);
        const tell = node.object.callee?.name === "__target" && isClip(target);
        return statement(node.body, {
          ...ctx,
          self: tell ? target : ctx.self,
          scope: tell ? target : ctx.scope,
          chain: [target, ...ctx.chain],
        });
      }
      case "ForInStatement":
        return forIn(node, ctx, labels);
      case "ForStatement":
      case "WhileStatement":
      case "DoWhileStatement":
        return loop(node, ctx, labels);
      case "SwitchStatement":
        return select(node, ctx);
      default:
        expr(node, ctx);
    }
  }
  function run(body, scope) {
    return enter(() => {
      const deferred = body.every((n) => n.type === "ClassDeclaration")
        ? []
        : null;
      const flow = block(body, {
        chain: [scope],
        self: scope,
        scope,
        vars: scope,
        deferred,
      });
      if (deferred) for (const type of deferred) prepare(type);
      return flow;
    });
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
    assign: external((object, property, value) =>
      write(object, key(property), value),
    ),
    charge: tick,
  };
}
