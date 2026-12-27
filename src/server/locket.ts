import { LocketClient } from "locket.js";

// appcheckProxyUrl: false is required. By default locket.js sends the Firebase ID token to its author's server.
// sessionPath "" keeps tokens in memory only.
export const createClient = () =>
  new LocketClient({ sessionPath: "", appcheckProxyUrl: false, checkForUpdates: false });
