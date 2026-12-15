import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const script = readFileSync(new URL("../public/sca-ai-intro.js", import.meta.url), "utf8");
const site = "https://www.scarevision.ai";

function fixture({ local = false, remote = false, href = site + "/ai-patient?case=311", random = false, auth = true } = {}) {
  const storage = new Map(local ? [["sca_seen_ai_intro", "1"]] : []);
  const requests = [];
  let click, popup, followed = 0;
  const location = { href: "https://www.scarevision.co.uk/revisionportal" };
  class Dialog {
    controls = {};
    events = {};
    setAttribute() {}
    querySelector(selector) { return this.controls[selector] ??= {}; }
    addEventListener(type, listener) { this.events[type] = listener; }
    showModal() { popup = this; }
    close() { this.events.close(); }
    remove() { popup = null; }
  }
  const link = {
    getAttribute: () => href,
    classList: { contains: name => random && name === "js-random-case" },
    click() { return visit(); },
  };
  async function visit(overrides = {}) {
    let prevented = false;
    const handled = click({ target: { closest: () => link }, preventDefault() { prevented = true; },
      stopImmediatePropagation() {}, ...overrides });
    if (!prevented) followed++;
    await handled;
  }
  vm.runInNewContext(script, {
    URL, HTMLDialogElement: Dialog, setTimeout, clearTimeout,
    window: { location, SCAAuth: { getToken: async () => auth ? "session" : null } },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    document: {
      readyState: "complete", body: { appendChild() {} },
      createElement: () => new Dialog(),
      addEventListener(type, fn) { if (type === "click") click = fn; },
    },
    async fetch(url, options) {
      requests.push(options.method || "GET");
      return { ok: remote !== "error", json: async () => ({ ok: true, hasSeenAiIntro: await remote }) };
    },
  });
  return { visit, requests, location, storage, get popup() { return popup; }, get followed() { return followed; } };
}

test("first click offers Google or any email and a single way forward", async () => {
  const f = fixture();
  await f.visit();
  assert.match(f.popup.innerHTML, /Google or any email address/);
  assert.match(f.popup.innerHTML, /code sent to your scarevision\.co\.uk email/);
  assert.doesNotMatch(f.popup.innerHTML, /use the same email/i);
  assert.match(f.popup.innerHTML, /selected cases/);
  assert.doesNotMatch(f.popup.innerHTML, /credits|previous AI|already set up|reset|msopen/i);
  f.popup.controls[".sca-ai-btn-go"].onclick();
  const url = new URL(f.location.href);
  assert.equal(url.origin + url.pathname, site + "/login");
  assert.equal(url.searchParams.get("next"), "/ai-patient?case=311");
  assert.equal(f.storage.get("sca_seen_ai_intro"), "1");
  assert.deepEqual(f.requests, ["GET", "POST"]);
  await f.visit();
  assert.equal(f.followed, 1);
  assert.ok(!f.popup);
});

test("returning members skip the dialog even on a new device with a slow response", async () => {
  const old = fixture({ local: true });
  await old.visit();
  assert.equal(old.followed, 1);
  assert.deepEqual(old.requests, []);
  let finish;
  const other = fixture({ remote: new Promise(resolve => { finish = resolve; }) });
  const click = other.visit();
  assert.ok(!other.popup);
  finish(true);
  await click;
  assert.equal(other.followed, 1);
  assert.ok(!other.popup);
  assert.deepEqual(other.requests, ["GET"]);
});

test("unknown status, no login, public home and unrelated links do not show an intro", async () => {
  for (const options of [{ remote: "error" }, { auth: false }, { href: site + "/home" },
    { href: "https://example.org/?q=scarevision.ai" }, { href: "/revisionportal" }]) {
    const f = fixture(options);
    await f.visit();
    assert.equal(f.followed, 1);
    assert.ok(!f.popup);
  }
});

test("maybe later defers setup and the original randomiser still runs once", async () => {
  const f = fixture({ href: "#", random: true });
  await f.visit();
  f.popup.controls[".sca-ai-link"].onclick();
  assert.deepEqual(f.requests, ["GET"]);
  assert.equal(f.followed, 0);
  await f.visit();
  f.popup.controls[".sca-ai-btn-go"].onclick();
  assert.equal(f.followed, 1);
  assert.deepEqual(f.requests, ["GET", "POST"]);
});
