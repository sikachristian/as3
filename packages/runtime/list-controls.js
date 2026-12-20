import { EventDispatcher, Event, FocusEvent } from "./events.js";
import { Sprite } from "./display-list.js";

// A shared provider retains object identity while each list owns its selection.
export class DataProvider extends EventDispatcher {
  constructor(value = null) {
    super();
    this.items =
      value instanceof DataProvider ? value.toArray() : Array.from(value ?? []);
    this.views = new Set();
  }
  get length() {
    return this.items.length;
  }
  getItemAt(index) {
    if (index < 0 || index >= this.length)
      throw new RangeError("Invalid item index");
    return this.items[index];
  }
  getItemIndex(item) {
    return this.items.indexOf(item);
  }
  toArray() {
    return this.items.slice();
  }
  change(index, count, ...items) {
    if (index < 0 || index + count > this.length)
      throw new RangeError("Invalid item index");
    const prior = Array.from(this.views, (view) => [view, view.selectedItem]);
    const [removed] = this.items.splice(index, count, ...items);
    for (const [view, selection] of prior) view.refreshOptions(selection);
    return removed;
  }
  addItem(item) {
    this.addItemAt(item, this.length);
  }
  addItemAt(item, index) {
    this.change(index, 0, item);
  }
  removeItemAt(index) {
    return this.change(index, 1);
  }
  removeAll() {
    this.change(0, this.length);
  }
  replaceItemAt(item, index) {
    return this.change(index, 1, item);
  }
}

export class ComboBox extends Sprite {
  constructor() {
    super();
    this.setSize(120, 24);
    this.button = document.createElement("select");
    this.button.style.cssText = "position:absolute;box-sizing:border-box";
    this.button.onfocus = () =>
      this.dispatchEvent(new FocusEvent(FocusEvent.FOCUS_IN, true));
    this.button.onblur = () =>
      this.dispatchEvent(new FocusEvent(FocusEvent.FOCUS_OUT, true));
    this.button.onchange = () => this.dispatchEvent(new Event(Event.CHANGE));
    this._field = "label";
    this.dataProvider = new DataProvider();
  }
  setSize(width, height) {
    this.def.w = width;
    this.def.h = height;
  }
  get dataProvider() {
    return this._provider;
  }
  set dataProvider(provider) {
    this._provider?.views.delete(this);
    this._provider = provider;
    provider.views.add(this);
    this.refreshOptions(null);
  }
  refreshOptions(previous) {
    const index = this.dataProvider.getItemIndex(previous);
    this.button.replaceChildren(
      ...this.dataProvider.items.map(
        (item) => new Option(String(item[this.labelField] ?? item)),
      ),
    );
    this.selectedIndex = Math.max(0, index);
  }
  get labelField() {
    return this._field;
  }
  set labelField(label) {
    this._field = label;
    this.refreshOptions(this.selectedItem);
  }
  get selectedIndex() {
    return this.button.selectedIndex;
  }
  set selectedIndex(index) {
    this.button.selectedIndex = index;
  }
  get selectedItem() {
    return this.selectedIndex < 0 ? null : this.getItemAt(this.selectedIndex);
  }
  set selectedItem(item) {
    this.selectedIndex = this.dataProvider.getItemIndex(item);
  }
  get selectedLabel() {
    return this.button.selectedOptions[0]?.text ?? "";
  }
  get value() {
    return this.selectedItem?.data ?? null;
  }
  get length() {
    return this.dataProvider.length;
  }
  addItem(item) {
    this.dataProvider.addItem(item);
  }
  getItemAt(index) {
    return this.dataProvider.getItemAt(index);
  }
  removeItemAt(index) {
    return this.dataProvider.removeItemAt(index);
  }
  removeAll() {
    this.dataProvider.removeAll();
  }
}
