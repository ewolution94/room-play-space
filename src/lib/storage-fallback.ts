/**
 * A browser that refuses storage altogether (all site data blocked) throws as soon as
 * `window.localStorage` is read, and nothing opened. Then this takes its place: nothing is stored,
 * and every write fails like one to a full storage, so people are told and can download their work.
 * Imported before anything of ours in main.tsx, and named in package.json's
 * `sideEffects`, or the build leaves it out.
 */
try {
  // A call, not a bare read: the build drops a read whose value nobody uses.
  window.localStorage.getItem("");
} catch {
  const refuse = () => {
    throw new DOMException("Storage is blocked", "SecurityError");
  };
  const none = {
    length: 0,
    key: () => null,
    getItem: () => null,
    setItem: refuse,
    removeItem() {},
    clear() {},
  };
  for (const name of ["localStorage", "sessionStorage"])
    Object.defineProperty(window, name, { value: none, configurable: true });
}
