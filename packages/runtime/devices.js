import { EventDispatcher, Event, KeyboardEvent } from "./events.js";
import { Point } from "./graphics.js";
class AccelerometerEvent extends Event {
  static UPDATE = "update";
  constructor(
    type,
    bubbles = false,
    cancelable = false,
    timestamp = 0,
    accelerationX = 0,
    accelerationY = 0,
    accelerationZ = 0,
  ) {
    super(type, bubbles, cancelable);
    Object.assign(this, {
      timestamp,
      accelerationX,
      accelerationY,
      accelerationZ,
    });
  }
  clone() {
    return new AccelerometerEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.timestamp,
      this.accelerationX,
      this.accelerationY,
      this.accelerationZ,
    );
  }
}
class GeolocationEvent extends Event {
  static UPDATE = "update";
  constructor(
    type,
    bubbles = false,
    cancelable = false,
    latitude = 0,
    longitude = 0,
    altitude = 0,
    horizontalAccuracy = 0,
    verticalAccuracy = 0,
    speed = 0,
    heading = 0,
    timestamp = 0,
  ) {
    super(type, bubbles, cancelable);
    Object.assign(this, {
      latitude,
      longitude,
      altitude,
      horizontalAccuracy,
      verticalAccuracy,
      speed,
      heading,
      timestamp,
    });
  }
  clone() {
    return new GeolocationEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.latitude,
      this.longitude,
      this.altitude,
      this.horizontalAccuracy,
      this.verticalAccuracy,
      this.speed,
      this.heading,
      this.timestamp,
    );
  }
}
class TouchEvent extends Event {
  static TOUCH_BEGIN = "touchBegin";
  static TOUCH_MOVE = "touchMove";
  static TOUCH_END = "touchEnd";
  constructor(
    type,
    bubbles = true,
    cancelable = false,
    touchPointID = 0,
    isPrimaryTouchPoint = false,
    localX = NaN,
    localY = NaN,
    sizeX = NaN,
    sizeY = NaN,
    pressure = NaN,
  ) {
    super(type, bubbles, cancelable);
    Object.assign(this, {
      touchPointID,
      isPrimaryTouchPoint,
      localX,
      localY,
      sizeX,
      sizeY,
      pressure,
    });
  }
  clone() {
    return new TouchEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.touchPointID,
      this.isPrimaryTouchPoint,
      this.localX,
      this.localY,
      this.sizeX,
      this.sizeY,
      this.pressure,
    );
  }
}

// Simulator input belongs to one preview. Never request the host's location
// or hardware permissions, or listen for parent messages in published movies.
function simulator(hit) {
  const enabled = !!document.querySelector('meta[name="as3-preview"]');
  const motion = new Set(),
    location = new Set();
  function sensor(list) {
    return class extends EventDispatcher {
      static isSupported = enabled;
      muted = !enabled;
      constructor() {
        super();
        list.add(this);
      }
    };
  }
  const Multitouch = {
    inputMode: "none",
    supportsTouchEvents: enabled,
    maxTouchPoints: enabled ? 2 : 0,
  };
  return {
    sensors: { Accelerometer: sensor(motion), Geolocation: sensor(location) },
    ui: {
      Multitouch,
      MultitouchInputMode: { NONE: "none", TOUCH_POINT: "touchPoint" },
    },
    attach(root) {
      function receive({ source, data }) {
        if (source !== parent || !data?.as3Simulation) return;
        const { kind, values } = data.as3Simulation;
        const now = performance.now();
        if (kind === "key") {
          for (const type of ["keyDown", "keyUp"])
            root.dispatchEvent(
              new KeyboardEvent(type, true, true, 0, values[0]),
            );
        } else if (kind === "motion") {
          for (const item of motion)
            item.dispatchEvent(
              new AccelerometerEvent("update", false, false, now, ...values),
            );
        } else if (kind === "location") {
          for (const item of location)
            item.dispatchEvent(
              new GeolocationEvent(
                "update",
                false,
                false,
                ...values,
                0,
                0,
                0,
                0,
                0,
                now,
              ),
            );
        } else if (kind === "touch" && Multitouch.inputMode === "touchPoint") {
          for (const type of ["touchBegin", "touchMove", "touchEnd"]) {
            for (const id of [1, 2]) {
              const x =
                  values[0] +
                  (id === 1 ? -1 : 1) * (type === "touchBegin" ? 8 : 32),
                y = values[1];
              const stage = new Point(x, y);
              const target = hit(root, stage, true, true) ?? root;
              const local = target.globalToLocal(stage);
              const event = new TouchEvent(
                type,
                true,
                false,
                id,
                id === 1,
                local.x,
                local.y,
                8,
                8,
                1,
              );
              event.stageX = x;
              event.stageY = y;
              target.dispatchEvent(event);
            }
          }
        }
      }
      if (enabled) window.addEventListener("message", receive);
      return () => window.removeEventListener("message", receive);
    },
  };
}

export { AccelerometerEvent, GeolocationEvent, TouchEvent, simulator };
