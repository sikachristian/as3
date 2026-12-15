import assert from "node:assert/strict";
export async function checkDevices(page, upload, click) {
  await click("blank");
  await click("actions");
  await click("frameSource");
  await page.fill(
    "#script",
    `import flash.sensors.Accelerometer;
import flash.sensors.Geolocation;
import flash.events.AccelerometerEvent;
import flash.events.GeolocationEvent;
import flash.events.KeyboardEvent;
import flash.events.TouchEvent;
import flash.ui.Multitouch;
import flash.ui.MultitouchInputMode;
stop();
Multitouch.inputMode=MultitouchInputMode.TOUCH_POINT;
var sensor:Accelerometer=new Accelerometer();
var gps:Geolocation=new Geolocation();
sensor.addEventListener(AccelerometerEvent.UPDATE,moved);
gps.addEventListener(GeolocationEvent.UPDATE,located);
stage.addEventListener(KeyboardEvent.KEY_DOWN,pressed);
stage.addEventListener(KeyboardEvent.KEY_UP,pressed);
stage.addEventListener(TouchEvent.TOUCH_BEGIN,touched);
stage.addEventListener(TouchEvent.TOUCH_MOVE,touched);
stage.addEventListener(TouchEvent.TOUCH_END,touched);
function moved(a:AccelerometerEvent):void {trace("motion",a.accelerationX,a.accelerationY,a.accelerationZ);}
function located(g:GeolocationEvent):void {trace("location",g.latitude,g.longitude);}
function pressed(k:KeyboardEvent):void {trace(k.type,k.keyCode);}
function touched(t:TouchEvent):void {trace(t.type,t.touchPointID,t.stageX);}
trace("ready",Accelerometer.isSupported,Geolocation.isSupported,Multitouch.maxTouchPoints);`,
  );
  await click("apply");
  await click("test");
  const output = page.locator("#outputLog");
  await page.waitForFunction(
    () =>
      document.querySelector("#outputLog").textContent ||
      document.querySelector("#error").textContent,
    null,
    { timeout: 45000 },
  );
  assert.equal(await page.textContent("#error"), "");
  await output.filter({ hasText: "ready true true 2" }).waitFor();
  await page.click("#simulator summary");
  async function send(kind, values, text) {
    await page.selectOption("#deviceKind", kind);
    for (const [i, n] of values.entries())
      await page.locator("#deviceFields input").nth(i).fill(String(n));
    await click("sendDevice");
    await output.filter({ hasText: text }).waitFor();
  }
  await send("key", [13], "keyUp 13");
  await send("motion", [0.25, -1, 0], "motion 0.25 -1 0");
  await send("location", [43, -77.5], "location 43 -77.5");
  await send("touch", [128, 90], "touchEnd 2 160");
  assert.match(
    await output.textContent(),
    /keyDown 13.*keyUp 13.*touchBegin 1 120.*touchBegin 2 136.*touchMove 1 96.*touchMove 2 160.*touchEnd 1 96/s,
  );
  await page.click("#simulator summary");
  await page.click("#movie [data-close]");
  await click("projects");
}
