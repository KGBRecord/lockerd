// What Lynx gives the screens and host.js, on the plain DOM. host.js defines window.lkView.
const listeners = new Map();
window.lkOn = (name, fn) => { const set = listeners.get(name) ?? new Set(); listeners.set(name, set.add(fn)); return () => set.delete(fn); };
window.lkSend = (name, args) => listeners.get(name)?.forEach((fn) => fn(...args));
window.NativeModules = { bridge: { call: (name, data, done) => Promise.resolve(window.lkView.onNativeModulesCall(name, data)).then(done) } };
window.lynx = {
  get __globalProps() { return window.lkView.globalProps; },
  createSelectorQuery: () => ({ select: (s) => ({ invoke: ({ method, params }) => ({ exec: () => {
    const el = window.lkView.shadowRoot.querySelector(s);
    if (method === "scrollIntoView") el?.scrollIntoView(params.scrollIntoViewOptions);
    if (method === "setValue") { const i = el?.shadowRoot?.querySelector("input"); if (i) i.value = params.value; }
  } }) }) }),
};
