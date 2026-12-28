import "@lynx-js/types";

declare module "@lynx-js/types" {
  interface IntrinsicElements {
    // defined by host.js: Lynx has no file input
    "lk-photo": { class?: string; key?: string };
    "lk-video": { class?: string; key?: string };
    "lk-repo": { class?: string };
    "lk-player": { class?: string; src: string; poster?: string };
  }
}
