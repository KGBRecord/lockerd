import "@lynx-js/types";

declare module "@lynx-js/types" {
  interface IntrinsicElements {
    // keeps the slot structure the CSS counts on
    "lynx-wrapper": { children?: unknown };
    // defined by host.js: Lynx has no file input
    "lk-photo": { class?: string; key?: string };
    "lk-video": { class?: string; key?: string };
    "lk-repo": { class?: string };
    "lk-date": { label: string; value: string };
    "lk-player": { class?: string; src: string; poster?: string };
  }
}
