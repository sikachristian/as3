import { nativeHandle, number, text } from "./classic-library.js";

// Component display objects stay in the ordinary player tree. Only Maps and
// converted labels cross the script boundary. Native option nodes stay private.
export function classicControls({ lib, vm, table, host, place }) {
  const { globals, set, get, addProperty } = lib;
  const initialize = get(get(globals, "EventDispatcher"), "initialize");
  const controls = new Map();
  for (const name of ["ComboBox", "List", "Button", "CheckBox", "Label"]) {
    function Component() {
      throw TypeError("Use createClassObject to place " + name);
    }
    controls.set(name, Component);
    set(globals, name, Component);
  }
  set(get(globals, "mx"), "controls", table(Object.fromEntries(controls)));
  function create(parent, type, id, depth, init) {
    const kind = [...controls].find(([, ctor]) => ctor === type)?.[0];
    if (!kind) throw TypeError("Unknown component constructor");
    const list = kind === "ComboBox" || kind === "List";
    const clip = list
      ? new host.fl.controls.ComboBox()
      : new host.flash.display.MovieClip();
    const scope = nativeHandle(place(parent, clip, id, depth), type);
    initialize(scope);
    const dispatch = get(scope, "dispatchEvent");
    const event = kind === "Label" ? null : list ? "change" : "click";
    const api = (k, fn) => set(scope, k, fn);
    const property = (k, read, write) => addProperty(scope, k, read, write);
    let width = 120,
      height = kind === "List" ? 120 : 24;
    let label = "",
      selected = false,
      toggle = kind === "CheckBox";
    function refresh() {
      if (list) {
        clip.setSize(width, height);
        if (kind === "List")
          clip.button.size = Math.max(2, Math.floor(height / 20));
        return;
      }
      clip.def = {
        frames: 1,
        w: width,
        h: height,
        canvasText: true,
        size: 14,
        ink: "#20242b",
        weight: 400,
        align: kind === "Label" ? "left" : "center",
        art:
          kind === "Button"
            ? [
                [
                  "rect",
                  0,
                  0,
                  width,
                  height,
                  selected ? "#a5d6ff" : "#e1e6ef",
                  3,
                ],
              ]
            : [],
      };
      if (kind === "CheckBox") {
        // Canvas text carries no clickable vector path. Give the full
        // checkbox label an independent, non-rendered hit state.
        const area = clip.hitArea ?? new host.flash.display.MovieClip();
        area.def = {
          frames: 1,
          w: width,
          h: height,
          art: [["rect", 0, 0, width, height, "#000000", 0]],
        };
        clip.hitArea = area;
      }
      clip.text = (kind === "CheckBox" ? (selected ? "☑ " : "☐ ") : "") + label;
    }
    if (event) {
      clip.buttonMode = true;
      clip.mouseChildren = false;
      clip.addEventListener(event, () => {
        if (!clip.enabled) return;
        if (toggle) {
          selected = !selected;
          refresh();
        }
        vm.call(dispatch, scope, [table({ type: event })]);
      });
    }
    api("setSize", (w, h) => {
      width = Math.max(1, Math.min(8192, number(w) | 0));
      height = Math.max(1, Math.min(8192, number(h) | 0));
      refresh();
    });
    api("move", (x, y) => {
      clip.x = number(x);
      clip.y = number(y);
    });
    property("width", () => width, null);
    property("height", () => height, null);
    if (list) {
      let items = [],
        field = "label";
      function redraw() {
        vm.charge(items.length + 8);
        clip.dataProvider = new host.fl.data.DataProvider(
          items.map((item) => ({
            label: text(get(item, field) ?? item),
            data: item,
          })),
        );
      }
      function index(i, extra = 0) {
        const n = number(i) | 0;
        if (n < 0 || n >= items.length + extra)
          throw RangeError("Invalid component index");
        return n;
      }
      function insert(i, value) {
        if (items.length >= 1024) throw RangeError("Too many list items");
        items.splice(index(i, 1), 0, value);
        redraw();
      }
      property(
        "dataProvider",
        () => items.slice(),
        (rows) => {
          if (!Array.isArray(rows) || rows.length > 1024)
            throw TypeError("Expected up to 1024 list items");
          items = Array.from(rows);
          redraw();
        },
      );
      property(
        "labelField",
        () => field,
        (v) => {
          field = text(v);
          redraw();
        },
      );
      property(
        "selectedIndex",
        () => clip.selectedIndex,
        (i) => {
          clip.selectedIndex = number(i) | 0;
        },
      );
      property(
        "selectedItem",
        () => items[clip.selectedIndex],
        (item) => {
          clip.selectedIndex = items.indexOf(item);
        },
      );
      property("selectedLabel", () => clip.selectedLabel, null);
      property("value", () => get(items[clip.selectedIndex], "data"), null);
      api("addItem", (item) => insert(items.length, item));
      api("addItemAt", insert);
      api("getItemAt", (i) => items[index(i)]);
      api("getItemIndex", (item) => items.indexOf(item));
      api("removeItemAt", (i) => {
        const [item] = items.splice(index(i), 1);
        redraw();
        return item;
      });
      api("replaceItemAt", (i, item) => {
        items[index(i)] = item;
        redraw();
      });
      api("removeAll", () => {
        items = [];
        redraw();
      });
    } else {
      property(
        "label",
        () => label,
        (v) => {
          label = text(v);
          refresh();
        },
      );
      property(
        "toggle",
        () => toggle,
        (v) => {
          toggle = !!v;
        },
      );
      property(
        "selected",
        () => selected,
        (v) => {
          selected = !!v;
          refresh();
        },
      );
    }
    refresh();
    if (init instanceof Map)
      for (const [key, value] of init) vm.assign(scope, key, value);
    return scope;
  }
  return {
    createClassObject: create,
    attach(parent, kind, ...args) {
      if (controls.has(kind))
        return create(parent, controls.get(kind), ...args);
    },
  };
}
