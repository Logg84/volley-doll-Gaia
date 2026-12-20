import type { CapacitorConfig } from "@capacitor/cli";

// App Android: impacchetta l'export statico (out/) in una WebView.
// Build: NEXT_EXPORT=1 npm run build && npx cap sync android
const config: CapacitorConfig = {
  appId: "it.logg84.volleydolls",
  appName: "VolleyDolls",
  webDir: "out",
  backgroundColor: "#241d42",
  server: { androidScheme: "https" }, // contesto sicuro: fotocamera (getUserMedia) e WebRTC
  android: { allowMixedContent: false },
};

export default config;
