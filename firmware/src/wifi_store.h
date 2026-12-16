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

class WifiStore {
 public:
  static constexpr const char* NS = "wifi_cfg";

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
    prefs.putString("ssid", p.ssid);
    prefs.putString("pass", p.pass);
    prefs.putBool("hidden", p.hidden);
    prefs.putString("sec", p.security);
    prefs.putString("eap", p.eapMethod);
    prefs.putString("ident", p.identity);
    prefs.putString("user", p.username);
    prefs.putString("eappass", p.eapPass);
    prefs.putString("ca", p.caCert);
    prefs.putString("ccert", p.clientCert);
    prefs.putString("ckey", p.clientKey);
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
