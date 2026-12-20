// Ponte verso il modulo nativo Android (solo nell'app): ricerca e apertura su TV LG.
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface TvDevice { ip: string; name: string }

interface TvLinkPlugin {
  discover(): Promise<{ devices: TvDevice[] }>;
  launch(opts: { ip: string; url: string }): Promise<{ ok: boolean }>;
  addListener(event: "tvPrompt", fn: () => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<TvLinkPlugin>("TvLink");

export const isNativeApp = () => {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
};

export const discoverTvs = async () => (await plugin.discover()).devices;
export const openOnTv = (ip: string, url: string) => plugin.launch({ ip, url });
export const onTvPrompt = (fn: () => void) => plugin.addListener("tvPrompt", fn);

/** Indirizzo pubblico della pagina TV (quello da cui l'app è stata costruita). */
export const TV_PAGE = "https://volleydolls-pr17.pages.dev/tv.html";
