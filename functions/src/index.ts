import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

// Initialize Firebase Admin
initializeApp();

// Set global options for 2nd gen functions
setGlobalOptions({
  region: "us-central1",
  maxInstances: 10,
});

// Export functions here later
// export * from "./messaging";
// export * from "./ai";
// export * from "./pdf";
// export * from "./aggregations";
