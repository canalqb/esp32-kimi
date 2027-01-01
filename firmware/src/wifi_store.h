#pragma once
#include <Arduino.h>
#include <Preferences.h>

// Perfil de conexao Wi-Fi salvo na NVS.
struct WifiProfile {
  String ssid;
  String pass;
  bool hidden = false;
  String security;      // "auto" | "open" | "wpa" | "wpa3" | "enterprise"
  // Enterprise (WPA2/WPA3-Enterprise)
  String eapMethod;     // "peap" | "ttls" | "tls"
  String identity;
  String username;
  String eapPass;
  String caCert;
  String clientCert;
  String clientKey;
  // IP estatico
  bool staticIp = false;
  String ip, gateway, netmask, dns1, dns2;
  // Proxy (armazenado para uso futuro/agentes)
  bool useProxy = false;
  String proxyHost, proxyPort, proxyUser, proxyPass;
  // Rede com portal cativo (login via navegador)
  bool captive = false;
};

struct SavedWifi {
  String ssid;
  String pass;
  bool primary = false;
};

class WifiStore {
 public:
  static constexpr const char* NS = "wifi_cfg";
  static constexpr int MAX_EXTRA = 15;

  bool load(WifiProfile& p) {
    Preferences prefs;
    if (!prefs.begin(NS, true)) return false;
    p.ssid = prefs.getString("ssid", "");
    p.pass = prefs.getString("pass", "");
    p.hidden = prefs.getBool("hidden", false);
    p.security = prefs.getString("sec", "auto");
    p.eapMethod = prefs.getString("eap", "peap");
    p.identity = prefs.getString("ident", "");
    p.username = prefs.getString("user", "");
    p.eapPass = prefs.getString("eappass", "");
    p.caCert = prefs.getString("ca", "");
    p.clientCert = prefs.getString("ccert", "");
    p.clientKey = prefs.getString("ckey", "");
    p.staticIp = prefs.getBool("static", false);
    p.ip = prefs.getString("ip", "");
    p.gateway = prefs.getString("gw", "");
    p.netmask = prefs.getString("mask", "");
    p.dns1 = prefs.getString("dns1", "");
    p.dns2 = prefs.getString("dns2", "");
    p.useProxy = prefs.getBool("proxy", false);
    p.proxyHost = prefs.getString("phost", "");
    p.proxyPort = prefs.getString("pport", "");
    p.proxyUser = prefs.getString("puser", "");
    p.proxyPass = prefs.getString("ppass", "");
    p.captive = prefs.getBool("captive", false);
    prefs.end();
    return p.ssid.length() > 0;
  }

  bool save(const WifiProfile& p) {
    Preferences prefs;
    if (!prefs.begin(NS, false)) return false;
    String prevSsid = prefs.getString("ssid", "");
    String prevPass = prefs.getString("pass", "");
    prefs.putString("ssid", p.ssid);
    prefs.putString("pass", p.pass);
    prefs.putBool("hidden", p.hidden);
    prefs.putString("sec", p.security);
    prefs.putString("eap", p.eapMethod);
    prefs.putString("ident", p.identity);
    prefs.putString("user", p.username);
    prefs.putString("eappass", p.eapPass);
    prefs.putBool("static", p.staticIp);
    prefs.putString("ip", p.ip);
    prefs.putString("gw", p.gateway);
    prefs.putString("mask", p.netmask);
    prefs.putString("dns1", p.dns1);
    prefs.putString("dns2", p.dns2);
    prefs.putBool("proxy", p.useProxy);
    prefs.putString("phost", p.proxyHost);
    prefs.putString("pport", p.proxyPort);
    prefs.putString("puser", p.proxyUser);
    prefs.putString("ppass", p.proxyPass);
    prefs.putBool("captive", p.captive);
    prefs.end();
    // Preserva a rede anterior na lista de backup para failover automatico.
    if (prevSsid.length() && prevSsid != p.ssid) {
      upsertExtra(prevSsid, prevPass);
    }
    return true;
  }

  int loadAll(SavedWifi* out, int maxOut) {
    if (!out || maxOut <= 0) return 0;
    Preferences prefs;
    if (!prefs.begin(NS, true)) return 0;
    int count = 0;
    String priS = prefs.getString("ssid", "");
    String priP = prefs.getString("pass", "");
    if (priS.length() && count < maxOut) {
      out[count].ssid = priS;
      out[count].pass = priP;
      out[count].primary = true;
      count++;
    }
    int n = prefs.getInt("ex_n", 0);
    if (n > MAX_EXTRA) n = MAX_EXTRA;
    for (int i = 0; i < n && count < maxOut; i++) {
      char ks[16], kp[16];
      snprintf(ks, sizeof(ks), "ex_s%d", i);
      snprintf(kp, sizeof(kp), "ex_p%d", i);
      String s = prefs.getString(ks, "");
      if (!s.length()) continue;
      bool dup = false;
      for (int j = 0; j < count; j++) {
        if (out[j].ssid == s) { dup = true; break; }
      }
      if (dup) continue;
      out[count].ssid = s;
      out[count].pass = prefs.getString(kp, "");
      out[count].primary = false;
      count++;
    }
    prefs.end();
    return count;
  }

  bool upsertExtra(const String& rawSsid, const String& pass) {
    String ssid = rawSsid;
    ssid.trim();
    if (!ssid.length()) return false;
    Preferences prefs;
    if (!prefs.begin(NS, false)) return false;
    String priS = prefs.getString("ssid", "");
    if (priS == ssid) {
      if (pass.length()) prefs.putString("pass", pass);
      prefs.end();
      return true;
    }
    if (!priS.length()) {
      prefs.putString("ssid", ssid);
      prefs.putString("pass", pass);
      prefs.end();
      return true;
    }
    SavedWifi list[MAX_EXTRA];
    int n = prefs.getInt("ex_n", 0);
    if (n > MAX_EXTRA) n = MAX_EXTRA;
    int kept = 0;
    bool found = false;
    for (int i = 0; i < n; i++) {
      char ks[16], kp[16];
      snprintf(ks, sizeof(ks), "ex_s%d", i);
      snprintf(kp, sizeof(kp), "ex_p%d", i);
      String s = prefs.getString(ks, "");
      String p = prefs.getString(kp, "");
      if (!s.length() || s == priS) continue;
      if (s == ssid) {
        if (pass.length()) p = pass;
        found = true;
      }
      if (kept < MAX_EXTRA) {
        list[kept].ssid = s;
        list[kept].pass = p;
        kept++;
      }
    }
    if (!found) {
      if (kept >= MAX_EXTRA) kept = MAX_EXTRA - 1;
      list[kept].ssid = ssid;
      list[kept].pass = pass;
      kept++;
    }
    prefs.putInt("ex_n", kept);
    for (int i = 0; i < kept; i++) {
      char ks[16], kp[16];
      snprintf(ks, sizeof(ks), "ex_s%d", i);
      snprintf(kp, sizeof(kp), "ex_p%d", i);
      prefs.putString(ks, list[i].ssid);
      prefs.putString(kp, list[i].pass);
    }
    prefs.end();
    return true;
  }

  bool setPrimary(const String& rawSsid, const String& optPass) {
    String ssid = rawSsid;
    ssid.trim();
    if (!ssid.length()) return false;
    SavedWifi all[MAX_EXTRA + 1];
    int n = loadAll(all, MAX_EXTRA + 1);
    String pass = optPass;
    if (!pass.length()) {
      for (int i = 0; i < n; i++) {
        if (all[i].ssid == ssid) { pass = all[i].pass; break; }
      }
    }
    Preferences prefs;
    if (!prefs.begin(NS, false)) return false;
    String oldS = prefs.getString("ssid", "");
    String oldP = prefs.getString("pass", "");
    prefs.putString("ssid", ssid);
    prefs.putString("pass", pass);
    prefs.putString("sec", "auto");
    prefs.putBool("static", false);
    // Rebuild extras: inclui antiga primaria e demais, sem a nova primaria
    SavedWifi ex[MAX_EXTRA];
    int kept = 0;
    if (oldS.length() && oldS != ssid && kept < MAX_EXTRA) {
      ex[kept].ssid = oldS;
      ex[kept].pass = oldP;
      kept++;
    }
    for (int i = 0; i < n && kept < MAX_EXTRA; i++) {
      if (all[i].ssid == ssid || all[i].ssid == oldS) continue;
      ex[kept].ssid = all[i].ssid;
      ex[kept].pass = all[i].pass;
      kept++;
    }
    prefs.putInt("ex_n", kept);
    for (int i = 0; i < kept; i++) {
      char ks[16], kp[16];
      snprintf(ks, sizeof(ks), "ex_s%d", i);
      snprintf(kp, sizeof(kp), "ex_p%d", i);
      prefs.putString(ks, ex[i].ssid);
      prefs.putString(kp, ex[i].pass);
    }
    prefs.end();
    return true;
  }

  bool removeProfile(const String& rawSsid) {
    String ssid = rawSsid;
    ssid.trim();
    if (!ssid.length()) return false;
    SavedWifi all[MAX_EXTRA + 1];
    int n = loadAll(all, MAX_EXTRA + 1);
    SavedWifi rem[MAX_EXTRA + 1];
    int kept = 0;
    for (int i = 0; i < n; i++) {
      if (all[i].ssid == ssid) continue;
      rem[kept++] = all[i];
    }
    if (kept == n) return false;
    Preferences prefs;
    if (!prefs.begin(NS, false)) return false;
    if (kept == 0) {
      prefs.putString("ssid", "");
      prefs.putString("pass", "");
      prefs.putInt("ex_n", 0);
    } else {
      prefs.putString("ssid", rem[0].ssid);
      prefs.putString("pass", rem[0].pass);
      int exN = kept - 1;
      if (exN > MAX_EXTRA) exN = MAX_EXTRA;
      prefs.putInt("ex_n", exN);
      for (int i = 0; i < exN; i++) {
        char ks[16], kp[16];
        snprintf(ks, sizeof(ks), "ex_s%d", i);
        snprintf(kp, sizeof(kp), "ex_p%d", i);
        prefs.putString(ks, rem[i + 1].ssid);
        prefs.putString(kp, rem[i + 1].pass);
      }
    }
    prefs.end();
    return true;
  }

  void clear() {
    Preferences prefs;
    if (prefs.begin(NS, false)) {
      prefs.clear();
      prefs.end();
    }
  }
};
