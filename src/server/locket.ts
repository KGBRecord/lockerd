import { LocketClient } from "locket-sdk";

// appcheckProxyUrl: false keeps the ID token from any proxy; upstream locket.js enables one by default.
// sessionPath "" keeps tokens in memory only.
export const createClient = () =>
  new LocketClient({ sessionPath: "", appcheckProxyUrl: false, checkForUpdates: false, persistHistory: false });
