import { Event, EventDispatcher } from "./events.js";
import { ByteArray } from "./bytes.js";
// URLLoader keeps cancellation scoped to the owning player. The browser's
// existing content security policy still applies, including in Test Movie.
const URLLoaderDataFormat = Object.freeze({
  TEXT: "text",
  BINARY: "binary",
  VARIABLES: "variables",
});
class URLVariables {
  constructor(source = null) {
    if (source !== null) this.decode(source);
  }
  decode(source) {
    for (const [name, value] of new URLSearchParams(source)) {
      if (Object.hasOwn(this, name)) this[name] = [].concat(this[name], value);
      else
        Object.defineProperty(this, name, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
    }
  }
  toString() {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(this))
      for (const item of [].concat(value)) params.append(name, item);
    return params.toString();
  }
}
class URLRequest {
  constructor(url = null) {
    this.url = url;
    this.data = null;
    this.method = "GET";
  }
}
class ProgressEvent extends Event {
  static PROGRESS = "progress";
  constructor(
    type,
    bubbles = false,
    cancelable = false,
    bytesLoaded = 0,
    bytesTotal = 0,
  ) {
    super(type, bubbles, cancelable);
    this.bytesLoaded = bytesLoaded;
    this.bytesTotal = bytesTotal;
  }
  clone() {
    return new ProgressEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.bytesLoaded,
      this.bytesTotal,
    );
  }
}
class HTTPStatusEvent extends Event {
  static HTTP_STATUS = "httpStatus";
  constructor(type, bubbles = false, cancelable = false, status = 0) {
    super(type, bubbles, cancelable);
    this.status = status;
  }
  clone() {
    return new HTTPStatusEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.status,
    );
  }
}
class ErrorEvent extends Event {
  static ERROR = "error";
  constructor(type, bubbles = false, cancelable = false, text = "", id = 0) {
    super(type, bubbles, cancelable);
    this.text = text;
    this.errorID = id;
  }
  clone() {
    return new this.constructor(
      this.type,
      this.bubbles,
      this.cancelable,
      this.text,
      this.errorID,
    );
  }
}
class IOErrorEvent extends ErrorEvent {
  static IO_ERROR = "ioError";
}
class SecurityErrorEvent extends ErrorEvent {
  static SECURITY_ERROR = "securityError";
}
function loaderClass(loaders) {
  return class URLLoader extends EventDispatcher {
    constructor(request = null) {
      super();
      this.bytesLoaded = this.bytesTotal = 0;
      this.data = null;
      this.dataFormat = URLLoaderDataFormat.TEXT;
      if (request) this.load(request);
    }
    close() {
      if (!loaders.delete(this)) throw Error("Invalid stream");
      this.controller.abort();
    }
    load(request) {
      if (!request?.url) throw new TypeError("Missing request URL");
      if (request.method !== "GET")
        throw new TypeError("Only GET is supported");
      if (!Object.values(URLLoaderDataFormat).includes(this.dataFormat))
        throw new TypeError("Invalid data format");
      const url = new URL(request.url, document.baseURI);
      if (request.data !== null) {
        const params = new URLSearchParams(String(request.data));
        for (const [k, v] of params) url.searchParams.append(k, v);
      }
      if (loaders.has(this)) this.close();
      this.data = null;
      this.bytesLoaded = this.bytesTotal = 0;
      this.controller = new AbortController();
      loaders.add(this);
      const { signal } = this.controller;
      queueMicrotask(() => this.receive(url, signal));
    }
    async receive(url, signal) {
      if (signal.aborted) return;
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.origin !== location.origin
      ) {
        loaders.delete(this);
        this.dispatchEvent(
          new SecurityErrorEvent(
            SecurityErrorEvent.SECURITY_ERROR,
            false,
            false,
            "Same-origin HTTP(S) required",
            2048,
          ),
        );
        return;
      }
      const fail = (error) => {
        if (!signal.aborted) {
          loaders.delete(this);
          this.dispatchEvent(
            new IOErrorEvent(
              IOErrorEvent.IO_ERROR,
              false,
              false,
              error.message,
              2032,
            ),
          );
        }
      };
      const response = await fetch(url, {
        signal,
        mode: "same-origin",
        credentials: "omit",
        redirect: "error",
      }).catch(fail);
      if (!response || signal.aborted) return;
      this.dispatchEvent(
        new HTTPStatusEvent(
          HTTPStatusEvent.HTTP_STATUS,
          false,
          false,
          response.status,
        ),
      );
      if (signal.aborted) return;
      if (!response.ok) {
        this.controller.abort();
        loaders.delete(this);
        this.dispatchEvent(
          new IOErrorEvent(
            IOErrorEvent.IO_ERROR,
            false,
            false,
            "HTTP " + response.status,
            2032,
          ),
        );
        return;
      }
      this.bytesTotal = Number(response.headers.get("Content-Length"));
      this.dispatchEvent(new Event(Event.OPEN));
      if (signal.aborted) return;
      const bytes = new ByteArray();
      const reader = response.body?.getReader();
      while (reader) {
        const part = await reader.read().catch(fail);
        if (!part || signal.aborted) return;
        if (part.done) break;
        bytes._put(part.value, bytes.length);
        this.bytesLoaded = bytes.length;
        this.dispatchEvent(
          new ProgressEvent(
            ProgressEvent.PROGRESS,
            false,
            false,
            this.bytesLoaded,
            this.bytesTotal,
          ),
        );
        if (signal.aborted) return;
      }
      this.bytesTotal = this.bytesLoaded;
      this.data =
        this.dataFormat === URLLoaderDataFormat.BINARY
          ? bytes
          : this.dataFormat === URLLoaderDataFormat.VARIABLES
            ? new URLVariables(bytes.toString())
            : bytes.toString();
      loaders.delete(this);
      this.dispatchEvent(new Event(Event.COMPLETE));
    }
  };
}

export {
  URLLoaderDataFormat,
  URLVariables,
  URLRequest,
  ProgressEvent,
  HTTPStatusEvent,
  ErrorEvent,
  IOErrorEvent,
  SecurityErrorEvent,
  loaderClass,
};
