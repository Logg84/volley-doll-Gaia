// Ponte verso il modulo nativo Android (solo nell'app): ricerca e apertura su TV LG.
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface TvDevice { ip: string; name: string }

interface TvLinkPlugin {
  discover(): Promise<{ devices: TvDevice[] }>;
  launch(opts: { ip: string; url?: string; app?: string }): Promise<{ ok: boolean }>;
  openCast(): Promise<{ action: string }>;
  addListener(event: "tvPrompt", fn: () => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<TvLinkPlugin>("TvLink");

export const isNativeApp = () => {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
};

export const discoverTvs = async () => (await plugin.discover()).devices;
export const openOnTv = (ip: string, url: string) => plugin.launch({ ip, url });
/** Mirroring: accende "Screen Share" sulla TV LG (ricevitore Miracast). */
export const startLgScreenShare = (ip: string) => plugin.launch({ ip, app: "com.webos.app.miracast" });
/** Apre il selettore Android "Trasmetti / Smart View". */
export const openCastSettings = () => plugin.openCast();
export const onTvPrompt = (fn: () => void) => plugin.addListener("tvPrompt", fn);

/** Indirizzo pubblico della pagina TV (quello da cui l'app è stata costruita). */
export const TV_PAGE = "https://volleydolls-pr17.pages.dev/tv.html";
