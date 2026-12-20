package it.logg84.volleydolls;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Collegamento diretto alle TV LG (webOS) sulla stessa rete Wi-Fi:
 *  - discover(): ricerca SSDP delle TV LG;
 *  - launch({ip, url}): si registra alla TV (la prima volta compare una richiesta
 *    di conferma sullo schermo) e apre il browser della TV sull'indirizzo indicato.
 */
@CapacitorPlugin(name = "TvLink")
public class TvLinkPlugin extends Plugin {
  private static final String LG_ST = "urn:lge-com:service:webos-second-screen:1";

  // ---------------------------------------------------------------- ricerca
  @PluginMethod
  public void discover(final PluginCall call) {
    new Thread(
            () -> {
              WifiManager.MulticastLock lock = null;
              try {
                WifiManager wm =
                    (WifiManager)
                        getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                  lock = wm.createMulticastLock("vd-ssdp");
                  lock.setReferenceCounted(false);
                  lock.acquire();
                }
                Map<String, String> found = new LinkedHashMap<>(); // ip -> location
                DatagramSocket socket = new DatagramSocket();
                socket.setSoTimeout(700);
                String msg =
                    "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: "
                        + LG_ST
                        + "\r\n\r\n";
                byte[] data = msg.getBytes(StandardCharsets.UTF_8);
                InetAddress group = InetAddress.getByName("239.255.255.250");
                long end = System.currentTimeMillis() + 4000;
                int sent = 0;
                byte[] buf = new byte[2048];
                while (System.currentTimeMillis() < end) {
                  if (sent < 3) {
                    socket.send(new DatagramPacket(data, data.length, group, 1900));
                    sent++;
                  }
                  try {
                    DatagramPacket pk = new DatagramPacket(buf, buf.length);
                    socket.receive(pk);
                    String resp = new String(pk.getData(), 0, pk.getLength(), StandardCharsets.UTF_8);
                    String ip = pk.getAddress().getHostAddress();
                    Matcher m =
                        Pattern.compile("(?im)^location:\\s*(\\S+)").matcher(resp);
                    found.put(ip, m.find() ? m.group(1) : "");
                  } catch (java.net.SocketTimeoutException ignore) {
                    // continua fino alla scadenza
                  }
                }
                socket.close();

                JSArray list = new JSArray();
                for (Map.Entry<String, String> e : found.entrySet()) {
                  JSObject o = new JSObject();
                  o.put("ip", e.getKey());
                  o.put("name", friendlyName(e.getValue(), e.getKey()));
                  list.put(o);
                }
                JSObject res = new JSObject();
                res.put("devices", list);
                call.resolve(res);
              } catch (Exception ex) {
                call.reject("Ricerca non riuscita: " + ex.getMessage());
              } finally {
                if (lock != null && lock.isHeld()) lock.release();
              }
            })
        .start();
  }

  private String friendlyName(String location, String fallback) {
    if (location == null || location.isEmpty()) return "TV LG " + fallback;
    try {
      HttpURLConnection c = (HttpURLConnection) new URL(location).openConnection();
      c.setConnectTimeout(1500);
      c.setReadTimeout(1500);
      BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream()));
      StringBuilder sb = new StringBuilder();
      String line;
      while ((line = r.readLine()) != null && sb.length() < 20000) sb.append(line);
      r.close();
      Matcher m = Pattern.compile("<friendlyName>([^<]+)</friendlyName>").matcher(sb);
      if (m.find()) return m.group(1).trim();
    } catch (Exception ignore) {
      // nome non disponibile
    }
    return "TV LG " + fallback;
  }

  // ---------------------------------------------------------------- selettore di trasmissione di Android
  @PluginMethod
  public void openCast(PluginCall call) {
    String[] actions = {
      "android.settings.CAST_SETTINGS", // Trasmetti / Smart View
      "android.settings.WIFI_DISPLAY_SETTINGS",
      android.provider.Settings.ACTION_WIRELESS_SETTINGS
    };
    for (String a : actions) {
      try {
        android.content.Intent i = new android.content.Intent(a);
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        JSObject ok = new JSObject();
        ok.put("action", a);
        call.resolve(ok);
        return;
      } catch (Exception ignore) {
        // prova la successiva
      }
    }
    call.reject("Impossibile aprire le impostazioni di trasmissione");
  }

  // ---------------------------------------------------------------- apertura pagina
  @PluginMethod
  public void launch(final PluginCall call) {
    final String ip = call.getString("ip");
    // url: apre il browser della TV; app: avvia un'app della TV (es. Screen Share)
    final String url = call.getString("url") != null ? call.getString("url") : "app:" + call.getString("app");
    if (ip == null || url.equals("app:null")) {
      call.reject("ip e url (o app) obbligatori");
      return;
    }
    // prima il canale cifrato (webOS recenti), poi quello in chiaro (webOS meno recenti)
    new Thread(
            () -> {
              String err = runSession("wss://" + ip + ":3001", ip, url, call);
              if (err != null) err = runSession("ws://" + ip + ":3000", ip, url, call);
              if (err != null) call.reject(err);
            })
        .start();
  }

  /** @return null se concluso con successo (call già risolta), altrimenti il motivo dell'errore */
  private String runSession(String wsUrl, final String ip, final String target, final PluginCall call) {
    final SharedPreferences prefs =
        getContext().getSharedPreferences("tvlink", Context.MODE_PRIVATE);
    final String keyName = "lg-" + ip;
    final AtomicBoolean done = new AtomicBoolean(false);
    final String[] error = {"La TV non risponde su " + wsUrl};
    final Object lock = new Object();
    final boolean[] opened = {false};

    OkHttpClient client;
    try {
      final X509TrustManager tm =
          new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] c, String a) {}

            public void checkServerTrusted(X509Certificate[] c, String a) {}

            public X509Certificate[] getAcceptedIssuers() {
              return new X509Certificate[0];
            }
          };
      SSLContext sc = SSLContext.getInstance("TLS");
      sc.init(null, new TrustManager[] {tm}, new SecureRandom());
      // il certificato della TV è autofirmato: accettato solo per questa connessione locale
      client =
          new OkHttpClient.Builder()
              .sslSocketFactory(sc.getSocketFactory(), tm)
              .hostnameVerifier((h, s) -> true)
              .connectTimeout(4, TimeUnit.SECONDS)
              .readTimeout(0, TimeUnit.MILLISECONDS)
              .build();
    } catch (Exception e) {
      return "Errore TLS: " + e.getMessage();
    }

    WebSocketListener listener =
        new WebSocketListener() {
          @Override
          public void onOpen(WebSocket ws, Response r) {
            opened[0] = true;
            try {
              ws.send(registerMessage(prefs.getString(keyName, null)).toString());
            } catch (JSONException e) {
              fail(e.getMessage());
            }
          }

          @Override
          public void onMessage(WebSocket ws, String text) {
            try {
              JSONObject m = new JSONObject(text);
              String type = m.optString("type");
              String id = m.optString("id");
              if ("registered".equals(type)) {
                String key = m.getJSONObject("payload").optString("client-key");
                if (!key.isEmpty()) prefs.edit().putString(keyName, key).apply();
                JSONObject req = new JSONObject();
                req.put("type", "request");
                req.put("id", "launch_1");
                req.put("uri", target.startsWith("app:") ? "ssap://system.launcher/launch" : "ssap://system.launcher/open");
                JSONObject lp = new JSONObject();
                if (target.startsWith("app:")) lp.put("id", target.substring(4));
                else lp.put("target", target);
                req.put("payload", lp);
                ws.send(req.toString());
              } else if ("response".equals(type) && "register_0".equals(id)) {
                // la TV mostra la richiesta di conferma: lo si comunica all'interfaccia
                notifyListeners("tvPrompt", new JSObject());
              } else if ("response".equals(type) && "launch_1".equals(id)) {
                if (done.compareAndSet(false, true)) {
                  JSObject ok = new JSObject();
                  ok.put("ok", true);
                  call.resolve(ok);
                }
                ws.close(1000, "ok");
                release();
              } else if ("error".equals(type)) {
                if ("register_0".equals(id)) {
                  prefs.edit().remove(keyName).apply();
                  fail("Collegamento rifiutato dalla TV");
                } else {
                  fail("La TV ha risposto con un errore: " + m.optString("error"));
                }
              }
            } catch (JSONException e) {
              fail(e.getMessage());
            }
          }

          @Override
          public void onFailure(WebSocket ws, Throwable t, Response r) {
            if (!opened[0]) error[0] = "La TV non risponde su " + wsUrl;
            else fail("Connessione con la TV interrotta");
            release();
          }

          private void fail(String why) {
            error[0] = why;
            if (done.compareAndSet(false, true)) call.reject(why);
            release();
          }

          private void release() {
            synchronized (lock) {
              lock.notifyAll();
            }
          }
        };

    Request req = new Request.Builder().url(wsUrl).build();
    WebSocket ws = client.newWebSocket(req, listener);
    synchronized (lock) {
      try {
        // il primo abbinamento richiede la conferma sullo schermo della TV
        lock.wait(70000);
      } catch (InterruptedException ignore) {
        // esce
      }
    }
    ws.cancel();
    client.dispatcher().executorService().shutdown();
    if (done.get()) return null; // già risolta o già respinta con un motivo preciso
    return opened[0] ? "Nessuna risposta dalla TV (conferma l'abbinamento sullo schermo)" : error[0];
  }

  private JSONObject registerMessage(String clientKey) throws JSONException {
    JSONObject manifest = new JSONObject();
    manifest.put("manifestVersion", 1);
    manifest.put(
        "permissions",
        new org.json.JSONArray()
            .put("LAUNCH")
            .put("LAUNCH_WEBAPP")
            .put("APP_TO_APP")
            .put("READ_APP_STATUS"));
    JSONObject payload = new JSONObject();
    payload.put("forcePairing", false);
    payload.put("pairingType", "PROMPT");
    payload.put("manifest", manifest);
    if (clientKey != null) payload.put("client-key", clientKey);
    JSONObject msg = new JSONObject();
    msg.put("type", "register");
    msg.put("id", "register_0");
    msg.put("payload", payload);
    return msg;
  }
}
