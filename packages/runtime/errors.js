// Keep native exceptions catchable alongside AS3-created errors with IDs.
function asError(Native, name) {
  return class extends Native {
    constructor(message = "", id = 0) {
      super(message);
      this.name = name;
      this.errorID = id | 0;
    }
    static [Symbol.hasInstance](value) {
      return value instanceof Native;
    }
  };
}
class ArgumentError extends Error {
  constructor(message = "", id = 0) {
    super(message);
    this.name = "ArgumentError";
    this.errorID = id | 0;
  }
}

export { asError, ArgumentError };
