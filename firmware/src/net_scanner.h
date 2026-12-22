#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include <lwip/sockets.h>
#include <lwip/etharp.h>
#include <lwip/netif.h>
#include <lwip/tcpip.h>
#include <mbedtls/base64.h>

// Valida que o IP pertence a rede privada local (RFC1918), impedindo varredura externa,
// loopback (127/8), link-local (169.254/16) ou multicast/broadcast.
inline bool netIsPrivateIp(const IPAddress& ip) {
  if (ip[0] == 127 || ip[0] == 0 || ip[0] >= 224) return false;
  if (ip[0] == 169 && ip[1] == 254) return false;
  if (ip[0] == 10) return true;
  if (ip[0] == 192 && ip[1] == 168) return true;
  if (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31) return true;
  return false;
}

// Valida sub-rede ou CIDR (S2): aceita "a.b.c" (/24) ou "a.b.c.d/prefix" com
// prefixo entre /22 e /30 (max 1022 hosts), estritamente RFC1918, sem 127/8.
inline bool netValidateCidr(const String& raw, uint8_t& b0, uint8_t& b1, uint8_t& b2, int& prefixOut, String& errOut) {
  String s = raw;
  s.trim();
  prefixOut = 24;
  int slash = s.indexOf('/');
  String ipPart = s;
  if (slash >= 0) {
    ipPart = s.substring(0, slash);
    String pStr = s.substring(slash + 1);
    pStr.trim();
    if (!pStr.length()) { errOut = "CIDR invalido: prefixo ausente"; return false; }
    for (size_t i = 0; i < pStr.length(); i++) {
      if (pStr[i] < '0' || pStr[i] > '9') { errOut = "CIDR invalido: prefixo nao numerico"; return false; }
    }
    prefixOut = pStr.toInt();
    if (prefixOut < 22 || prefixOut > 30) {
      errOut = "CIDR rejeitado: prefixo deve estar entre /22 e /30 (maximo /22)";
      return false;
    }
  }
  int d1 = ipPart.indexOf('.');
  int d2 = ipPart.indexOf('.', d1 + 1);
  if (d1 <= 0 || d2 <= d1 + 1) { errOut = "sub-rede invalida (use ex.: 192.168.0 ou 192.168.0.0/24)"; return false; }
  int d3 = ipPart.indexOf('.', d2 + 1);
  int v0 = ipPart.substring(0, d1).toInt();
  int v1 = ipPart.substring(d1 + 1, d2).toInt();
  int v2 = (d3 > d2) ? ipPart.substring(d2 + 1, d3).toInt() : ipPart.substring(d2 + 1).toInt();
  int v3 = (d3 > d2) ? ipPart.substring(d3 + 1).toInt() : 0;
  if (v0 < 0 || v0 > 255 || v1 < 0 || v1 > 255 || v2 < 0 || v2 > 255 || v3 < 0 || v3 > 255) {
    errOut = "octeto IP fora da faixa 0..255";
    return false;
  }
  if (v0 == 127) { errOut = "faixa loopback 127.0.0.0/8 bloqueada"; return false; }
  if (v0 == 169 && v1 == 254) { errOut = "faixa link-local 169.254.0.0/16 bloqueada"; return false; }
  IPAddress test((uint8_t)v0, (uint8_t)v1, (uint8_t)v2, 1);
  if (!netIsPrivateIp(test)) {
    errOut = "IP publico ou reservado rejeitado (apenas RFC1918: 10/8, 172.16/12, 192.168/16)";
    return false;
  }
  // Garante que o fim do bloco /22 ou /23 tambem permanece em RFC1918
  int span24 = (prefixOut < 24) ? (1 << (24 - prefixOut)) : 1;
  uint8_t base2 = (uint8_t)(v2 & ~(span24 - 1));
  IPAddress endTest((uint8_t)v0, (uint8_t)v1, (uint8_t)(base2 + span24 - 1), 254);
  if (!netIsPrivateIp(endTest)) {
    errOut = "bloco CIDR excede limite da rede privada RFC1918";
    return false;
  }
  b0 = (uint8_t)v0; b1 = (uint8_t)v1; b2 = (uint8_t)v2;
  return true;
}

inline bool netParseSubnetPrefix(const String& s, uint8_t& b0, uint8_t& b1, uint8_t& b2) {
  int pfx = 24;
  String err;
  return netValidateCidr(s, b0, b1, b2, pfx, err);
}

inline String netCleanAscii(const String& in, size_t maxLen = 140) {
  String out;
  out.reserve(min(in.length(), maxLen));
  for (size_t i = 0; i < in.length() && out.length() < maxLen; i++) {
    char c = in[i];
    if (c >= 32 && c <= 126) out += c;
    else if (c == '\r' || c == '\n' || c == '\t') {
      if (out.length() && out[out.length() - 1] != ' ') out += ' ';
    }
  }
  out.trim();
  return out;
}

// Verifica bit LAA (2o digito hex em 2, 6, A, E) indicando MAC privado/aleatorio.
inline bool netIsRandomMac(const String& mac) {
  if (mac.length() < 2) return false;
  int firstByte = (int)strtol(mac.substring(0, 2).c_str(), NULL, 16);
  return (firstByte & 0x02) != 0;
}

// Identifica fabricante aproximado pelos 3 primeiros octetos do MAC (OUI) + LAA (celular).
inline String netVendorFromMac(const String& mac) {
  if (mac.length() < 8) return "";
  String p = mac.substring(0, 8);
  p.toUpperCase();
  if (netIsRandomMac(mac)) return "Dispositivo Mobile (MAC Privado)";

  static const struct { const char* oui; const char* vendor; } OUIS[] = {
    {"64:E8:33", "Espressif"}, {"24:0A:C4", "Espressif"}, {"30:AE:A4", "Espressif"}, {"EC:62:60", "Espressif"},
    {"B8:27:EB", "Raspberry Pi"}, {"DC:A6:32", "Raspberry Pi"}, {"E4:5F:01", "Raspberry Pi"},
    {"F0:9F:C2", "Ubiquiti"}, {"78:8A:20", "Ubiquiti"}, {"18:E8:29", "Ubiquiti"},
    {"D4:CA:6D", "MikroTik"}, {"4C:5E:0C", "MikroTik"}, {"CC:2D:E0", "MikroTik"},
    {"50:C7:BF", "TP-Link"}, {"C0:25:E9", "TP-Link"}, {"98:DA:C4", "TP-Link"}, {"A4:2B:B0", "TP-Link"},
    {"00:1A:3F", "Intelbras"}, {"38:D2:69", "Intelbras"}, {"F8:E7:1E", "Intelbras"},
    {"E8:BF:E1", "Intel/PC"}, {"00:1B:21", "Intel"}, {"3C:97:0E", "Lenovo"}, {"D4:BE:D9", "Dell"},
    {"00:1C:B3", "Apple"}, {"F0:18:98", "Apple"}, {"A4:83:E7", "Apple"}, {"3C:22:FB", "Apple"}, {"DC:A9:04", "Apple"}, {"AC:BC:32", "Apple"},
    {"00:16:32", "Samsung"}, {"CC:07:AB", "Samsung"}, {"8C:77:12", "Samsung"}, {"BC:72:B1", "Samsung"}, {"D0:22:BE", "Samsung"}, {"50:01:BB", "Samsung"},
    {"00:E0:91", "LG"}, {"64:BC:0C", "LG"}, {"A8:23:FE", "LG"},
    {"00:13:A9", "Sony"}, {"FC:F1:52", "Sony"},
    {"64:CC:2E", "Xiaomi"}, {"28:6C:07", "Xiaomi"}, {"78:11:DC", "Xiaomi"}, {"50:64:2B", "Xiaomi"}, {"98:FA:E3", "Xiaomi"},
    {"40:78:6A", "Motorola"}, {"EC:88:92", "Motorola"}, {"F4:F5:24", "Motorola"},
    {"F4:F5:D8", "Google"}, {"54:60:09", "Google/Chromecast"}, {"3C:5A:B4", "Google"},
    {"44:65:0D", "Amazon"}, {"74:C2:46", "Amazon"},
    {"00:11:32", "Synology"}, {"24:5E:BE", "QNAP"},
    {"C0:56:E3", "Hikvision"}, {"3C:EF:8C", "Dahua"},
    {"00:22:17", "Rede/Switch"}, {"00:1E:58", "D-Link"}, {"2C:4D:54", "Asus"},
  };
  for (size_t i = 0; i < sizeof(OUIS) / sizeof(OUIS[0]); i++) {
    if (p == OUIS[i].oui) return String(OUIS[i].vendor);
  }
  return "";
}

// Estima SO e confianca (0..100) para inventario de celulares na rede.
inline void netIdentifyMobile(const String& mac, const String& vendor, const String& hn, bool hasSmb,
                              String& osOut, int& confOut, String& sigOut) {
  osOut = "";
  confOut = 0;
  sigOut = "";
  bool rnd = netIsRandomMac(mac);
  String v = vendor; v.toLowerCase();
  String h = hn; h.toLowerCase();
  auto addSig = [&](const char* s, int pts) {
    if (sigOut.length()) sigOut += "; ";
    sigOut += s;
    confOut += pts;
  };
  if (rnd) addSig("MAC privado (LAA)", 35);
  if (h.indexOf("iphone") >= 0 || h.indexOf("ipad") >= 0) {
    osOut = "iOS"; addSig("Hostname Apple/iOS", 50);
  } else if (h.indexOf("galaxy") >= 0 || h.indexOf("android") >= 0 || h.indexOf("redmi") >= 0 ||
             h.indexOf("poco") >= 0 || h.indexOf("moto") >= 0 || h.indexOf("pixel") >= 0) {
    osOut = "Android"; addSig("Hostname Android", 50);
  }
  if (v.indexOf("apple") >= 0) {
    if (!osOut.length()) osOut = "iOS / Apple";
    addSig("OUI Apple", 45);
  } else if (v.indexOf("samsung") >= 0 || v.indexOf("xiaomi") >= 0 || v.indexOf("motorola") >= 0 || v.indexOf("google") >= 0) {
    if (!osOut.length()) osOut = "Android";
    addSig("OUI Android", 40);
  }
  if (rnd && !osOut.length()) osOut = "iOS / Android (MAC privado)";
  if (hasSmb && !rnd) {
    if (!osOut.length()) osOut = "Windows / PC";
    addSig("SMB ativo", 30);
  }
  if (confOut > 100) confOut = 100;
}

inline String netGuessType(bool isGw, bool isSelf, const String& vendor, const String& hn, const String& dlna, const String& snmp, bool hasSmb, bool hasHttp, bool hasRtsp, bool hasPrint) {
  if (isSelf) return "iot";
  if (isGw) return "router";
  String all = vendor + " " + hn + " " + dlna + " " + snmp;
  all.toLowerCase();
  if (all.indexOf("tv") >= 0 || all.indexOf("bravia") >= 0 || all.indexOf("webos") >= 0 || all.indexOf("tizen") >= 0 ||
      all.indexOf("chromecast") >= 0 || all.indexOf("roku") >= 0 || all.indexOf("mediarenderer") >= 0 || all.indexOf("dlna") >= 0) return "tv";
  if (all.indexOf("router") >= 0 || all.indexOf("gateway") >= 0 || all.indexOf("mikrotik") >= 0 ||
      all.indexOf("ubiquiti") >= 0 || all.indexOf("tp-link") >= 0 || all.indexOf("intelbras") >= 0 ||
      all.indexOf("switch") >= 0 || all.indexOf("access point") >= 0 || all.indexOf("ap-") >= 0) return "router";
  if (all.indexOf("mobile") >= 0 || all.indexOf("iphone") >= 0 || all.indexOf("android") >= 0 ||
      all.indexOf("galaxy") >= 0 || all.indexOf("xiaomi") >= 0 || all.indexOf("pixel") >= 0) return "mobile";
  if (hasPrint || all.indexOf("printer") >= 0 || all.indexOf("epson") >= 0 || all.indexOf("hp ") >= 0 || all.indexOf("brother") >= 0) return "printer";
  if (hasRtsp || all.indexOf("hikvision") >= 0 || all.indexOf("dahua") >= 0 || all.indexOf("camera") >= 0) return "camera";
  if (hasSmb || all.indexOf("windows") >= 0 || all.indexOf("linux") >= 0 || all.indexOf("synology") >= 0 || all.indexOf("desktop") >= 0 || all.indexOf("intel/pc") >= 0) return "pc";
  if (all.indexOf("espressif") >= 0 || all.indexOf("esp32") >= 0 || all.indexOf("tuya") >= 0) return "iot";
  if (hasHttp) return "server";
  return "device";
}

// Consulta NetBIOS Node Status (UDP 137) para obter hostname de PCs/NAS/impressoras.
inline String netQueryNetbiosName(const IPAddress& ip) {
  WiFiUDP udp;
  if (!udp.begin(0)) return "";
  static const uint8_t req[50] = {
    0xA2, 0x48, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x20, 0x43, 0x4B, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
    0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
    0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x00, 0x00, 0x21,
    0x00, 0x01
  };
  udp.beginPacket(ip, 137);
  udp.write(req, sizeof(req));
  udp.endPacket();
  uint32_t t0 = millis();
  while (millis() - t0 < 150) {
    int sz = udp.parsePacket();
    if (sz >= 72) {
      uint8_t buf[256];
      int n = udp.read(buf, min(sz, (int)sizeof(buf)));
      udp.stop();
      if (n >= 72) {
        int numNames = buf[56];
        if (numNames > 0 && 57 + 15 <= n) {
          String name;
          for (int i = 0; i < 15; i++) {
            char c = (char)buf[57 + i];
            if (c >= 33 && c <= 126) name += c;
          }
          name.trim();
          return name;
        }
      }
      return "";
    }
    delay(10);
  }
  udp.stop();
  return "";
}

// Consulta SNMP v2c GetRequest (UDP 161) para um OID especifico.
inline String netQuerySnmpOid(const IPAddress& ip, const String& community, const uint8_t* oidBytes, size_t oidLen) {
  String comm = community.length() ? community : String("public");
  if (comm.length() > 32) comm = comm.substring(0, 32);

  uint8_t vb[48];
  size_t vbLen = 0;
  vb[vbLen++] = 0x30;
  vb[vbLen++] = (uint8_t)(2 + oidLen + 2);
  vb[vbLen++] = 0x06;
  vb[vbLen++] = (uint8_t)oidLen;
  memcpy(vb + vbLen, oidBytes, oidLen);
  vbLen += oidLen;
  vb[vbLen++] = 0x05;
  vb[vbLen++] = 0x00;

  uint8_t vbl[52];
  vbl[0] = 0x30;
  vbl[1] = (uint8_t)vbLen;
  memcpy(vbl + 2, vb, vbLen);
  size_t vblLen = 2 + vbLen;

  uint8_t pdu[72];
  size_t pduLen = 0;
  pdu[pduLen++] = 0xA0;
  pdu[pduLen++] = (uint8_t)(9 + vblLen);
  pdu[pduLen++] = 0x02; pdu[pduLen++] = 0x01; pdu[pduLen++] = 0x01;
  pdu[pduLen++] = 0x02; pdu[pduLen++] = 0x01; pdu[pduLen++] = 0x00;
  pdu[pduLen++] = 0x02; pdu[pduLen++] = 0x01; pdu[pduLen++] = 0x00;
  memcpy(pdu + pduLen, vbl, vblLen);
  pduLen += vblLen;

  uint8_t pkt[128];
  size_t p = 0;
  size_t innerLen = 5 + comm.length() + pduLen;
  pkt[p++] = 0x30;
  pkt[p++] = (uint8_t)innerLen;
  pkt[p++] = 0x02; pkt[p++] = 0x01; pkt[p++] = 0x01;
  pkt[p++] = 0x04; pkt[p++] = (uint8_t)comm.length();
  memcpy(pkt + p, comm.c_str(), comm.length());
  p += comm.length();
  memcpy(pkt + p, pdu, pduLen);
  p += pduLen;

  WiFiUDP udp;
  if (!udp.begin(0)) return "";
  udp.beginPacket(ip, 161);
  udp.write(pkt, p);
  udp.endPacket();

  uint32_t t0 = millis();
  while (millis() - t0 < 200) {
    int sz = udp.parsePacket();
    if (sz > 20) {
      uint8_t buf[384];
      int n = udp.read(buf, min(sz, (int)sizeof(buf)));
      udp.stop();
      for (int i = 0; i + (int)oidLen + 3 < n; i++) {
        if (buf[i] == 0x06 && buf[i + 1] == oidLen && memcmp(buf + i + 2, oidBytes, oidLen) == 0) {
          int vpos = i + 2 + oidLen;
          uint8_t tag = buf[vpos];
          if (vpos + 2 >= n) break;
          int vlen = buf[vpos + 1];
          int dpos = vpos + 2;
          if (vlen & 0x80) {
            int lb = vlen & 0x7F;
            if (lb == 1 && dpos < n) { vlen = buf[dpos++]; }
            else if (lb == 2 && dpos + 1 < n) { vlen = (buf[dpos] << 8) | buf[dpos + 1]; dpos += 2; }
            else break;
          }
          if (tag == 0x04 && dpos + vlen <= n) {
            String s;
            for (int k = 0; k < vlen && k < 180; k++) s += (char)buf[dpos + k];
            return netCleanAscii(s, 160);
          }
          if (tag == 0x43 && vlen > 0 && vlen <= 4 && dpos + vlen <= n) {
            uint32_t ticks = 0;
            for (int k = 0; k < vlen; k++) ticks = (ticks << 8) | buf[dpos + k];
            uint32_t secs = ticks / 100;
            return String(secs / 86400) + "d " + String((secs % 86400) / 3600) + "h " + String((secs % 3600) / 60) + "m";
          }
        }
      }
      return "";
    }
    delay(10);
  }
  udp.stop();
  return "";
}

// Probe rapido de UDP especificos (DNS 53, NTP 123, SSDP 1900)
inline bool netProbeUdpDns(const IPAddress& ip) {
  WiFiUDP udp;
  if (!udp.begin(0)) return false;
  static const uint8_t dnsQ[] = { 0x12,0x34,0x01,0x00,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x01,'a',0x00,0x00,0x01,0x00,0x01 };
  udp.beginPacket(ip, 53); udp.write(dnsQ, sizeof(dnsQ)); udp.endPacket();
  uint32_t t0 = millis();
  while (millis() - t0 < 150) { if (udp.parsePacket() > 0) { udp.stop(); return true; } delay(10); }
  udp.stop();
  return false;
}

inline bool netProbeUdpNtp(const IPAddress& ip) {
  WiFiUDP udp;
  if (!udp.begin(0)) return false;
  uint8_t ntpQ[48]; memset(ntpQ, 0, sizeof(ntpQ)); ntpQ[0] = 0x1B;
  udp.beginPacket(ip, 123); udp.write(ntpQ, sizeof(ntpQ)); udp.endPacket();
  uint32_t t0 = millis();
  while (millis() - t0 < 150) { if (udp.parsePacket() >= 48) { udp.stop(); return true; } delay(10); }
  udp.stop();
  return false;
}

// Extrai tag XML simples (<friendlyName>...</friendlyName>) de descricoes DLNA/UPnP.
inline String netXmlTag(const String& xml, const String& tag) {
  String low = xml; low.toLowerCase();
  String open = "<" + tag; open.toLowerCase();
  String close = "</" + tag + ">"; close.toLowerCase();
  int a = low.indexOf(open);
  if (a < 0) return "";
  a = low.indexOf('>', a);
  if (a < 0) return "";
  int b = low.indexOf(close, a + 1);
  if (b <= a) return "";
  return netCleanAscii(xml.substring(a + 1, b), 80);
}

inline void netFetchUpnpXml(const String& locationUrl, String& friendly, String& manuf, String& model, String& devType) {
  if (!locationUrl.startsWith("http://")) return;
  String rest = locationUrl.substring(7);
  int slash = rest.indexOf('/');
  String hostPort = (slash >= 0) ? rest.substring(0, slash) : rest;
  String path = (slash >= 0) ? rest.substring(slash) : "/";
  int colon = hostPort.indexOf(':');
  String host = (colon >= 0) ? hostPort.substring(0, colon) : hostPort;
  uint16_t port = (colon >= 0) ? (uint16_t)hostPort.substring(colon + 1).toInt() : 80;
  IPAddress ip;
  if (!ip.fromString(host) || !netIsPrivateIp(ip)) return;

  WiFiClient c;
  c.setTimeout(1);
  if (!c.connect(ip, port, 350)) return;
  c.print("GET " + path + " HTTP/1.0\r\nHost: " + hostPort + "\r\nConnection: close\r\n\r\n");
  String raw;
  uint32_t t0 = millis();
  while (millis() - t0 < 450 && raw.length() < 2600) {
    while (c.available() && raw.length() < 2600) raw += (char)c.read();
    if (!c.connected() && !c.available()) break;
    delay(10);
  }
  c.stop();
  if (!raw.length()) return;
  friendly = netXmlTag(raw, "friendlyName");
  manuf    = netXmlTag(raw, "manufacturer");
  model    = netXmlTag(raw, "modelName");
  devType  = netXmlTag(raw, "deviceType");
}

// Discovery Plug-and-Play DLNA / UPnP via SSDP Multicast (239.255.255.250:1900).
inline String netDiscoverDlnaJson() {
  WiFiUDP udp;
  if (!udp.begin(0)) return "{\"ok\":false,\"error\":\"falha ao abrir socket UDP SSDP\"}";

  IPAddress mcast(239, 255, 255, 250);
  const char* searches[2] = {
    "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n",
    "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n"
  };
  for (int s = 0; s < 2; s++) {
    udp.beginPacket(mcast, 1900);
    udp.write((const uint8_t*)searches[s], strlen(searches[s]));
    udp.endPacket();
    delay(80);
  }

  struct DlnaItem { String ip; String server; String st; String loc; };
  DlnaItem found[16];
  int count = 0;

  uint32_t t0 = millis();
  while (millis() - t0 < 1600 && count < 16) {
    int sz = udp.parsePacket();
    if (sz > 20) {
      IPAddress rip = udp.remoteIP();
      char buf[640];
      int n = udp.read((uint8_t*)buf, min(sz, (int)sizeof(buf) - 1));
      buf[n] = 0;
      String ipStr = rip.toString();
      bool dup = false;
      for (int i = 0; i < count; i++) if (found[i].ip == ipStr) { dup = true; break; }
      if (!dup && netIsPrivateIp(rip)) {
        String raw(buf), low(buf); low.toLowerCase();
        auto hdr = [&](const char* key) -> String {
          int k = low.indexOf(key);
          if (k < 0) return "";
          int eol = raw.indexOf('\n', k + strlen(key));
          if (eol < 0) eol = raw.length();
          return netCleanAscii(raw.substring(k + strlen(key), eol), 140);
        };
        found[count].ip = ipStr;
        found[count].server = hdr("\nserver:");
        found[count].st = hdr("\nst:");
        found[count].loc = hdr("\nlocation:");
        count++;
      }
    }
    delay(15);
  }
  udp.stop();

  JsonDocument doc;
  doc["ok"] = true;
  doc["protocol"] = "DLNA/UPnP SSDP";
  JsonArray arr = doc["devices"].to<JsonArray>();
  for (int i = 0; i < count; i++) {
    String friendly, manuf, model, devType;
    if (found[i].loc.length()) netFetchUpnpXml(found[i].loc, friendly, manuf, model, devType);
    JsonObject o = arr.add<JsonObject>();
    o["ip"] = found[i].ip;
    o["online"] = true;
    o["dlna"] = true;
    String hn = friendly.length() ? friendly : (model.length() ? model : found[i].ip);
    o["hostname"] = hn;
    o["vendor"] = manuf;
    o["model"] = model;
    o["server"] = found[i].server;
    o["st"] = found[i].st;
    o["location"] = found[i].loc;
    o["type"] = netGuessType(found[i].st.indexOf("Gateway") >= 0, false, manuf, hn, devType + " " + found[i].st + " dlna", "", false, true, false, false);
  }

  String out;
  serializeJson(doc, out);
  return out;
}

// Probe rapido de um conjunto de portas TCP em paralelo usando select() nao-bloqueante.
inline void netProbePortsBatch(const IPAddress& ip, const uint16_t* ports, int count, bool* openOut, int timeoutMs = 220) {
  int fds[8];
  int maxfd = -1;
  fd_set wfds;
  FD_ZERO(&wfds);
  struct sockaddr_in sa;
  memset(&sa, 0, sizeof(sa));
  sa.sin_family = AF_INET;
  sa.sin_addr.s_addr = (uint32_t)ip;

  for (int i = 0; i < count; i++) {
    openOut[i] = false;
    fds[i] = lwip_socket(AF_INET, SOCK_STREAM, 0);
    if (fds[i] < 0) continue;
    int flags = lwip_fcntl(fds[i], F_GETFL, 0);
    lwip_fcntl(fds[i], F_SETFL, flags | O_NONBLOCK);
    sa.sin_port = htons(ports[i]);
    int r = lwip_connect(fds[i], (struct sockaddr*)&sa, sizeof(sa));
    if (r == 0) {
      openOut[i] = true;
      lwip_close(fds[i]);
      fds[i] = -1;
    } else {
      FD_SET(fds[i], &wfds);
      if (fds[i] > maxfd) maxfd = fds[i];
    }
  }
  if (maxfd >= 0) {
    struct timeval tv;
    tv.tv_sec = timeoutMs / 1000;
    tv.tv_usec = (timeoutMs % 1000) * 1000;
    if (lwip_select(maxfd + 1, NULL, &wfds, NULL, &tv) > 0) {
      for (int i = 0; i < count; i++) {
        if (fds[i] >= 0 && FD_ISSET(fds[i], &wfds)) {
          int err = 0;
          socklen_t elen = sizeof(err);
          if (lwip_getsockopt(fds[i], SOL_SOCKET, SO_ERROR, &err, &elen) == 0 && err == 0) {
            openOut[i] = true;
          }
        }
      }
    }
  }
  for (int i = 0; i < count; i++) {
    if (fds[i] >= 0) lwip_close(fds[i]);
  }
}

inline String netGrabTcpBanner(const IPAddress& ip, uint16_t port) {
  WiFiClient c;
  c.setTimeout(1);
  if (!c.connect(ip, port, 320)) return "";
  uint32_t t0 = millis();
  String s;
  while (millis() - t0 < 250 && s.length() < 120) {
    while (c.available() && s.length() < 120) s += (char)c.read();
    if (s.length()) break;
    delay(15);
  }
  c.stop();
  return netCleanAscii(s, 110);
}

// ---------------------------------------------------------------------------
// Agente opcional do Windows (ferramentas/win-update-agent.ps1, porta 8768).
// Devolve o JSON cru com o estado do Windows Update do equipamento auditado.
// Sem esse agente o ESP32 nao tem como saber quais KBs estao pendentes: o
// Windows Update so responde localmente (COM/WUA), nunca pela rede.
// ---------------------------------------------------------------------------
inline String netProbeWinAgent(const IPAddress& ip) {
  WiFiClient c;
  c.setTimeout(2);
  if (!c.connect(ip, 8768, 500)) return "";
  c.print("GET /win-updates HTTP/1.0\r\nHost: " + ip.toString() + ":8768\r\nConnection: close\r\n\r\n");
  String raw;
  uint32_t t0 = millis();
  while (millis() - t0 < 3500 && raw.length() < 12000) {
    while (c.available() && raw.length() < 12000) raw += (char)c.read();
    if (!c.connected() && !c.available()) break;
    delay(10);
  }
  c.stop();
  int sep = raw.indexOf("\r\n\r\n");
  if (sep < 0) return "";
  String body = raw.substring(sep + 4);
  body.trim();
  if (!body.startsWith("{")) return "";
  return body;
}

// Cabecalhos de seguranca observados (somente leitura, sem exploracao).
struct NetHttpSec {
  bool hsts = false;
  bool xfo = false;
  bool csp = false;
  bool xcto = false;
  bool referrer = false;
  bool cookieSecure = false;
  bool serverLeaksVersion = false;
};

inline void netInspectHttp(const IPAddress& ip, uint16_t port, const String& user, const String& pass,
                           String& serverHdr, String& poweredBy, String& titleOut, int& httpCode, bool& authReq,
                           NetHttpSec* sec = nullptr) {
  httpCode = 0;
  authReq = false;
  WiFiClient c;
  c.setTimeout(1);
  if (!c.connect(ip, port, 380)) return;
  String req = "GET / HTTP/1.0\r\nHost: " + ip.toString() + "\r\nUser-Agent: CanalQb-NetAudit/2.0\r\n";
  if (user.length()) {
    String creds = user + ":" + pass;
    unsigned char b64[160];
    size_t olen = 0;
    if (mbedtls_base64_encode(b64, sizeof(b64) - 1, &olen, (const unsigned char*)creds.c_str(), creds.length()) == 0) {
      b64[olen] = 0;
      req += "Authorization: Basic " + String((char*)b64) + "\r\n";
    }
  }
  req += "Connection: close\r\n\r\n";
  c.print(req);

  String raw;
  uint32_t t0 = millis();
  while (millis() - t0 < 450 && raw.length() < 1600) {
    while (c.available() && raw.length() < 1600) raw += (char)c.read();
    if (!c.connected() && !c.available()) break;
    delay(10);
  }
  c.stop();
  if (!raw.length()) return;

  int sp1 = raw.indexOf(' ');
  if (sp1 > 0) httpCode = raw.substring(sp1 + 1, sp1 + 4).toInt();
  if (httpCode == 401 || httpCode == 403) authReq = true;

  String low = raw;
  low.toLowerCase();
  auto hdr = [&](const char* key) -> String {
    int sh = low.indexOf(key);
    if (sh < 0) return "";
    int eol = raw.indexOf('\n', sh + strlen(key));
    if (eol < 0) eol = raw.length();
    return netCleanAscii(raw.substring(sh + strlen(key), eol), 80);
  };
  serverHdr = hdr("\nserver:");
  poweredBy = hdr("\nx-powered-by:");
  if (sec) {
    String hsts = hdr("\nstrict-transport-security:");
    String xfo = hdr("\nx-frame-options:");
    String csp = hdr("\ncontent-security-policy:");
    String xcto = hdr("\nx-content-type-options:");
    String ref = hdr("\nreferrer-policy:");
    String cookie = hdr("\nset-cookie:");
    sec->hsts = hsts.length() > 0;
    sec->xfo = xfo.length() > 0;
    sec->csp = csp.length() > 0;
    sec->xcto = xcto.length() > 0;
    sec->referrer = ref.length() > 0;
    sec->cookieSecure = cookie.indexOf("Secure") >= 0 || cookie.indexOf("secure") >= 0;
    String srvLow = serverHdr;
    srvLow.toLowerCase();
    sec->serverLeaksVersion = srvLow.indexOf("apache/") >= 0 || srvLow.indexOf("nginx/") >= 0 ||
                              srvLow.indexOf("microsoft-iis/") >= 0 || srvLow.indexOf("lighttpd/") >= 0 ||
                              srvLow.indexOf("mini_httpd/") >= 0 || srvLow.indexOf("boa/") >= 0;
  }
  int t1 = low.indexOf("<title>");
  int t2 = low.indexOf("</title>");
  if (t1 >= 0 && t2 > t1 + 7) {
    titleOut = netCleanAscii(raw.substring(t1 + 7, t2), 80);
  }
}

struct ArpBatchCtx {
  uint8_t b0, b1, b2;
  int startHost, endHost;
  bool found[24];
  uint8_t macs[24][6];
};

inline void netArpSendCb(void* arg) {
  ArpBatchCtx* ctx = (ArpBatchCtx*)arg;
  struct netif* nif = netif_default;
  if (!nif) return;
  for (int h = ctx->startHost; h <= ctx->endHost; h++) {
    ip4_addr_t dst;
    IP4_ADDR(&dst, ctx->b0, ctx->b1, ctx->b2, (uint8_t)h);
    etharp_request(nif, &dst);
  }
}

inline void netArpReadCb(void* arg) {
  ArpBatchCtx* ctx = (ArpBatchCtx*)arg;
  struct netif* nif = netif_default;
  if (!nif) return;
  for (int h = ctx->startHost; h <= ctx->endHost; h++) {
    int idx = h - ctx->startHost;
    ctx->found[idx] = false;
    ip4_addr_t dst;
    IP4_ADDR(&dst, ctx->b0, ctx->b1, ctx->b2, (uint8_t)h);
    struct eth_addr* eth = NULL;
    const ip4_addr_t* ipret = NULL;
    if (etharp_find_addr(nif, &dst, &eth, &ipret) >= 0 && eth != NULL) {
      ctx->found[idx] = true;
      memcpy(ctx->macs[idx], eth->addr, 6);
    }
  }
}

inline String netMacStr(const uint8_t m[6]) {
  char buf[20];
  snprintf(buf, sizeof(buf), "%02X:%02X:%02X:%02X:%02X:%02X", m[0], m[1], m[2], m[3], m[4], m[5]);
  return String(buf);
}

// Descobre dispositivos em qualquer sub-rede privada (local via ARP ou secundaria roteada via TCP sweep).
inline String netDiscoverChunkJson(int startHost, int endHost, const String& subnetReq = "") {
  if (startHost < 1) startHost = 1;
  if (endHost > 254) endHost = 254;
  if (endHost < startHost) endHost = startHost;
  if (endHost - startHost + 1 > 24) endHost = startHost + 23;

  IPAddress myIp = WiFi.localIP();
  IPAddress gwIp = WiFi.gatewayIP();
  uint8_t b0 = myIp[0], b1 = myIp[1], b2 = myIp[2];
  bool isLocalSubnet = true;

  if (subnetReq.length()) {
    uint8_t rb0, rb1, rb2;
    int pfx = 24;
    String cidrErr;
    if (!netValidateCidr(subnetReq, rb0, rb1, rb2, pfx, cidrErr)) {
      JsonDocument ed;
      ed["ok"] = false;
      ed["error"] = cidrErr.length() ? cidrErr : String("sub-rede invalida (use RFC1918, max /22)");
      String es;
      serializeJson(ed, es);
      return es;
    }
    b0 = rb0; b1 = rb1; b2 = rb2;
    isLocalSubnet = (b0 == myIp[0] && b1 == myIp[1] && b2 == myIp[2]);
  }

  ArpBatchCtx ctx;
  ctx.b0 = b0; ctx.b1 = b1; ctx.b2 = b2;
  ctx.startHost = startHost; ctx.endHost = endHost;
  memset(ctx.found, 0, sizeof(ctx.found));

  if (isLocalSubnet) {
    tcpip_callback_with_block(netArpSendCb, &ctx, 1);
    delay(260);
    tcpip_callback_with_block(netArpReadCb, &ctx, 1);
  } else {
    // Sub-rede secundaria roteada (ex: 192.168.1.x a partir de 192.168.0.x): probe TCP rapido em portas comuns
    static const uint16_t QUICK_PORTS[6] = { 80, 443, 22, 445, 8080, 53 };
    for (int h = startHost; h <= endHost; h++) {
      IPAddress target(b0, b1, b2, (uint8_t)h);
      bool op[6];
      netProbePortsBatch(target, QUICK_PORTS, 6, op, 140);
      for (int k = 0; k < 6; k++) if (op[k]) { ctx.found[h - startHost] = true; break; }
    }
  }

  JsonDocument doc;
  doc["ok"] = true;
  doc["subnet"] = String(b0) + "." + String(b1) + "." + String(b2) + ".0/24";
  doc["routed"] = !isLocalSubnet;
  doc["start"] = startHost;
  doc["end"] = endHost;
  JsonArray arr = doc["devices"].to<JsonArray>();

  static const uint8_t OID_SYSNAME[] = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x05, 0x00 };

  for (int h = startHost; h <= endHost; h++) {
    int idx = h - startHost;
    IPAddress target(b0, b1, b2, (uint8_t)h);
    bool isSelf = (target == myIp);
    if (!ctx.found[idx] && !isSelf) continue;

    JsonObject o = arr.add<JsonObject>();
    String mac = isSelf ? WiFi.macAddress() : (isLocalSubnet ? netMacStr(ctx.macs[idx]) : "");
    String vendor = netVendorFromMac(mac);
    o["ip"] = target.toString();
    o["subnet"] = String(b0) + "." + String(b1) + "." + String(b2) + ".0/24";
    o["mac"] = mac;
    o["vendor"] = vendor;
    o["online"] = true;
    o["is_gateway"] = (target == gwIp) || (!isLocalSubnet && h == 1);
    o["is_self"] = isSelf;

    String hn;
    if (isSelf) {
      hn = "esp32-canalqb";
    } else {
      hn = netQueryNetbiosName(target);
      if (!hn.length()) hn = netQuerySnmpOid(target, "public", OID_SYSNAME, sizeof(OID_SYSNAME));
      if (!hn.length() && (target == gwIp || (!isLocalSubnet && h == 1))) hn = "roteador-" + String(b2);
    }
    o["hostname"] = hn.length() ? hn : target.toString();
    o["type"] = netGuessType(o["is_gateway"].as<bool>(), isSelf, vendor, hn, "", "", false, false, false, false);
    String osGuess, mobSig;
    int mobConf = 0;
    netIdentifyMobile(mac, vendor, hn, false, osGuess, mobConf, mobSig);
    o["mac_random"] = netIsRandomMac(mac);
    if (osGuess.length()) o["os_guess"] = osGuess;
    if (mobConf > 0) o["confidence"] = mobConf;
    if (mobSig.length()) o["signals"] = mobSig;
  }

  String out;
  serializeJson(doc, out);
  return out;
}

// Auditoria profunda de um host: 60 portas TCP (incluindo >1000, uTorrent/P2P, DLNA, DBs, MikroTik, Plex, WinRM, Zabbix),
// portas UDP (DNS, NTP, NetBIOS, SNMP), banners, HTTP, SNMP detalhado e alertas de risco/updates.
inline String netInspectHostJson(const String& ipStr, const String& snmpComm, const String& httpUser, const String& httpPass,
                                 int rangeStart = 0, int rangeEnd = 0) {
  uint32_t tStart = millis();
  IPAddress ip;
  if (!ip.fromString(ipStr) || !netIsPrivateIp(ip)) {
    return "{\"ok\":false,\"error\":\"IP inválido ou fora da rede local privada\"}";
  }

  static const uint16_t PORTS[60] = {
    // Servicos padrao (<1024)
    21, 22, 23, 25, 53, 80,
    110, 135, 139, 143, 443, 445,
    548, 554, 631, 873, 993, 995,
    // Portas >1000: Bancos, IoT, DLNA/UPnP, Remoto, Compartilhamentos, Admin
    1433, 1883, 1900, 2049, 2222, 3000,
    3306, 3389, 4444, 5000, 5001, 5357,
    5432, 5900, 6379, 6881, 6882, 6889,
    7000, 8000, 8008, 8009, 8080, 8081,
    8200, 8291, 8443, 8883, 8888, 9000,
    9091, 9100, 10000, 27017, 32400, 51413,
    // Integracoes corporativas: WinRM, Zabbix, paineis alternativos
    5985, 5986, 8043, 10050, 10051, 10080
  };
  static const char* PNAMES[60] = {
    "FTP", "SSH", "Telnet", "SMTP", "DNS-TCP", "HTTP",
    "POP3", "MSRPC", "NetBIOS-SMB", "IMAP", "HTTPS", "SMB-Share",
    "AFP-Share", "RTSP-Camera", "IPP-Printer", "Rsync", "IMAPS", "POP3S",
    "MSSQL", "MQTT", "UPnP/DLNA", "NFS-Share", "SSH-Alt", "Web/Grafana",
    "MySQL", "RDP", "Dev/Backdoor?", "UPnP/Synology", "Synology-HTTPS", "WSDAPI",
    "PostgreSQL", "VNC", "Redis", "uTorrent/P2P", "uTorrent/P2P", "uTorrent/P2P",
    "AirPlay", "HTTP-Alt", "Chromecast", "Chromecast-Cast", "HTTP-Proxy/uTorrent", "HTTP-Alt",
    "MiniDLNA", "MikroTik-Winbox", "HTTPS-Alt", "MQTTS", "HTTP-Alt", "Portainer/Web",
    "Transmission-Web", "JetDirect-Printer", "Webmin", "MongoDB", "Plex-DLNA", "Transmission-P2P",
    "WinRM-HTTP", "WinRM-HTTPS", "Web-Alt2", "Zabbix-Agent", "Zabbix-Server", "HTTP-Alt3"
  };

  bool open[60];
  for (int b = 0; b < 60; b += 6) {
    netProbePortsBatch(ip, PORTS + b, 6, open + b, 190);
  }

  // ARP lookup para MAC (se na sub-rede local)
  IPAddress myIp = WiFi.localIP();
  String mac;
  bool arpAlive = false;
  if (ip[0] == myIp[0] && ip[1] == myIp[1] && ip[2] == myIp[2]) {
    ArpBatchCtx ctx;
    ctx.b0 = ip[0]; ctx.b1 = ip[1]; ctx.b2 = ip[2];
    ctx.startHost = ip[3]; ctx.endHost = ip[3];
    memset(ctx.found, 0, sizeof(ctx.found));
    tcpip_callback_with_block(netArpSendCb, &ctx, 1);
    delay(80);
    tcpip_callback_with_block(netArpReadCb, &ctx, 1);
    arpAlive = ctx.found[0];
    mac = (ip == myIp) ? WiFi.macAddress() : (arpAlive ? netMacStr(ctx.macs[0]) : "");
  }
  String vendor = netVendorFromMac(mac);

  // SNMP v2c completo (sysDescr, sysUpTime, sysContact, sysName, sysLocation)
  static const uint8_t OID_SYSDESCR[]   = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x01, 0x00 };
  static const uint8_t OID_SYSUPTIME[]  = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x03, 0x00 };
  static const uint8_t OID_SYSCONTACT[] = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x04, 0x00 };
  static const uint8_t OID_SYSNAME[]    = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x05, 0x00 };
  static const uint8_t OID_SYSLOC[]     = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x06, 0x00 };
  String comm = snmpComm.length() ? snmpComm : String("public");
  String sysDescr   = netQuerySnmpOid(ip, comm, OID_SYSDESCR, sizeof(OID_SYSDESCR));
  String sysName    = netQuerySnmpOid(ip, comm, OID_SYSNAME, sizeof(OID_SYSNAME));
  String sysUptime  = netQuerySnmpOid(ip, comm, OID_SYSUPTIME, sizeof(OID_SYSUPTIME));
  String sysContact = netQuerySnmpOid(ip, comm, OID_SYSCONTACT, sizeof(OID_SYSCONTACT));
  String sysLoc     = netQuerySnmpOid(ip, comm, OID_SYSLOC, sizeof(OID_SYSLOC));
  bool snmpOpen = sysDescr.length() > 0 || sysName.length() > 0;

  // UDP probes (NetBIOS 137, DNS 53, NTP 123)
  String nbName = netQueryNetbiosName(ip);
  bool udpDns = netProbeUdpDns(ip);
  bool udpNtp = netProbeUdpNtp(ip);

  // HTTP / Banners
  String httpServer, httpPowered, httpTitle;
  int httpCode = 0;
  bool authRequired = false;
  NetHttpSec httpSec;
  if (open[5]) netInspectHttp(ip, 80, httpUser, httpPass, httpServer, httpPowered, httpTitle, httpCode, authRequired, &httpSec);
  else if (open[40]) netInspectHttp(ip, 8080, httpUser, httpPass, httpServer, httpPowered, httpTitle, httpCode, authRequired, &httpSec);
  else if (open[37]) netInspectHttp(ip, 8000, httpUser, httpPass, httpServer, httpPowered, httpTitle, httpCode, authRequired, &httpSec);

  JsonDocument doc;
  doc["ok"] = true;
  doc["ip"] = ip.toString();
  doc["mac"] = mac;
  doc["vendor"] = vendor;
  doc["online"] = arpAlive || snmpOpen || nbName.length() > 0 || udpDns || udpNtp || (ip == myIp);
  String hostname = sysName.length() ? sysName : (nbName.length() ? nbName : (ip == WiFi.gatewayIP() ? "roteador" : ip.toString()));
  doc["hostname"] = hostname;
  doc["netbios"] = nbName;
  doc["auth_required"] = authRequired;

  JsonObject snmp = doc["snmp"].to<JsonObject>();
  snmp["active"] = snmpOpen;
  snmp["community"] = snmpOpen ? comm : "";
  snmp["sysDescr"] = sysDescr;
  snmp["sysName"] = sysName;
  snmp["sysUpTime"] = sysUptime;
  snmp["sysContact"] = sysContact;
  snmp["sysLocation"] = sysLoc;

  JsonObject http = doc["http"].to<JsonObject>();
  http["status"] = httpCode;
  http["server"] = httpServer;
  http["powered_by"] = httpPowered;
  http["title"] = httpTitle;
  JsonObject hsec = http["security_headers"].to<JsonObject>();
  hsec["hsts"] = httpSec.hsts;
  hsec["x_frame_options"] = httpSec.xfo;
  hsec["content_security_policy"] = httpSec.csp;
  hsec["x_content_type_options"] = httpSec.xcto;
  hsec["referrer_policy"] = httpSec.referrer;
  hsec["cookie_secure"] = httpSec.cookieSecure;
  hsec["server_leaks_version"] = httpSec.serverLeaksVersion;

  JsonArray portsArr = doc["open_ports"].to<JsonArray>();
  JsonArray udpArr   = doc["udp_ports"].to<JsonArray>();
  JsonArray shares   = doc["shared_services"].to<JsonArray>();
  JsonArray alerts   = doc["alerts"].to<JsonArray>();

  bool hasSmb = false, hasRtsp = false, hasPrint = false, hasHttp = open[5] || open[10] || open[40];
  for (int i = 0; i < 60; i++) {
    if (!open[i]) continue;
    doc["online"] = true;
    uint16_t p = PORTS[i];
    JsonObject po = portsArr.add<JsonObject>();
    po["port"] = p;
    po["proto"] = "TCP";
    po["service"] = PNAMES[i];
    if (p == 21 || p == 22 || p == 23 || p == 25 || p == 554) {
      String bn = netGrabTcpBanner(ip, p);
      if (bn.length()) po["banner"] = bn;
    } else if ((p == 80 || p == 8080 || p == 8000) && httpServer.length()) {
      po["banner"] = httpServer;
    }

    if (p == 445 || p == 139) { hasSmb = true; shares.add("SMB/Windows File Sharing (TCP " + String(p) + ")"); }
    if (p == 2049) shares.add("NFS Network Share (TCP 2049)");
    if (p == 548) shares.add("Apple AFP Share (TCP 548)");
    if (p == 21) shares.add("FTP File Server (TCP 21)");
    if (p == 1900 || p == 8200 || p == 32400) shares.add("DLNA/Media Server (TCP " + String(p) + " - " + String(PNAMES[i]) + ")");
    if (p == 554) hasRtsp = true;
    if (p == 631 || p == 9100) hasPrint = true;

    if (p == 23) alerts.add("ALTO: Telnet (TCP 23) aberto sem criptografia");
    if (p == 21) alerts.add("MÉDIO: FTP (TCP 21) transmite credenciais em texto claro");
    if (p == 445 || p == 139) alerts.add("MÉDIO: Compartilhamento SMB/NetBIOS (TCP " + String(p) + ") exposto na LAN");
    if (p == 3389) alerts.add("MÉDIO: RDP (TCP 3389) aberto; verifique NLA e atualizações do Windows");
    if (p == 5900) alerts.add("ALTO: VNC (TCP 5900) exposto; verifique senha forte e tunelamento");
    if (p == 1883) alerts.add("MÉDIO: MQTT (TCP 1883) sem criptografia TLS");
    if (p == 6379 || p == 27017) alerts.add("ALTO: Banco NoSQL (TCP " + String(p) + ") exposto na rede");
    if (p == 3306 || p == 5432 || p == 1433) alerts.add("MÉDIO: Banco SQL (TCP " + String(p) + ") acessível na rede");
    if (p == 4444) alerts.add("ALTO: Porta 4444 aberta (comum em serviços de desenvolvimento ou acesso remoto não autorizado)");
    if (p == 6881 || p == 6882 || p == 6889 || p == 51413 || p == 9091) alerts.add("MÉDIO: Porta P2P/Torrent (TCP " + String(p) + " - " + String(PNAMES[i]) + ") ativa");
    if (p == 8291) alerts.add("INFO: MikroTik Winbox (TCP 8291) ativo; mantenha o RouterOS atualizado");
    if (p == 5985 || p == 5986) alerts.add("INFO: WinRM (TCP " + String(p) + ") ativo; use somente com autenticacao forte" + (p == 5985 ? " e prefira HTTPS (5986)" : " e certificado confiavel"));
    if (p == 10050 || p == 10051) alerts.add("INFO: Zabbix (TCP " + String(p) + ") ativo; monitore credenciais e acesso");
    if (p == 8043 || p == 10080) alerts.add("INFO: Painel web alternativo (TCP " + String(p) + ") ativo; verifique autenticacao e TLS");
  }

  // Varredura opcional de faixa customizada de portas altas (>1000, ex: 6880..6920)
  if (rangeStart >= 1 && rangeEnd >= rangeStart && rangeEnd <= 65535) {
    int span = min(rangeEnd - rangeStart + 1, 120);
    for (int base = rangeStart; base < rangeStart + span; base += 6) {
      int cnt = min(6, rangeStart + span - base);
      uint16_t bp[6]; bool bo[6];
      for (int k = 0; k < cnt; k++) bp[k] = (uint16_t)(base + k);
      netProbePortsBatch(ip, bp, cnt, bo, 150);
      for (int k = 0; k < cnt; k++) {
        if (bo[k]) {
          doc["online"] = true;
          JsonObject po = portsArr.add<JsonObject>();
          po["port"] = bp[k];
          po["proto"] = "TCP";
          po["service"] = "Porta-Alta-Custom";
        }
      }
    }
  }

  if (snmpOpen) {
    JsonObject uo = udpArr.add<JsonObject>(); uo["port"] = 161; uo["proto"] = "UDP"; uo["service"] = "SNMPv2c"; uo["banner"] = sysDescr;
    if (comm == "public") alerts.add("MÉDIO: SNMP v2c respondendo com community padrão 'public'");
  }
  if (nbName.length()) { JsonObject uo = udpArr.add<JsonObject>(); uo["port"] = 137; uo["proto"] = "UDP"; uo["service"] = "NetBIOS-NS"; uo["banner"] = nbName; }
  if (udpDns) { JsonObject uo = udpArr.add<JsonObject>(); uo["port"] = 53; uo["proto"] = "UDP"; uo["service"] = "DNS"; }
  if (udpNtp) { JsonObject uo = udpArr.add<JsonObject>(); uo["port"] = 123; uo["proto"] = "UDP"; uo["service"] = "NTP"; }
  if (authRequired) alerts.add("INFO: Serviço HTTP retornou 401/403 (requer login e senha)");
  if (httpCode >= 200 && httpCode < 400) {
    if (!httpSec.hsts) alerts.add("MÉDIO: painel web sem HSTS (Strict-Transport-Security); sessão pode ser rebaixada para HTTP");
    if (!httpSec.xfo && !httpSec.csp) alerts.add("BAIXO: painel web sem X-Frame-Options nem CSP; suscetível a clickjacking");
    if (!httpSec.xcto) alerts.add("BAIXO: painel web sem X-Content-Type-Options: nosniff");
    if (httpSec.serverLeaksVersion) alerts.add("BAIXO: banner do servidor expõe versão do software (" + httpServer + "); oculte a versão");
    if (httpSec.cookieSecure == false && httpSec.xfo == false && httpSec.csp == false) alerts.add("INFO: verifique também cookies de sessão (Secure/HttpOnly/SameSite) no painel");
  }

  doc["type"] = netGuessType(ip == WiFi.gatewayIP(), ip == myIp, vendor, hostname, "", sysDescr, hasSmb, hasHttp, hasRtsp, hasPrint);
  String osGuess, mobSig;
  int mobConf = 0;
  netIdentifyMobile(mac, vendor, hostname, hasSmb, osGuess, mobConf, mobSig);
  doc["mac_random"] = netIsRandomMac(mac);
  if (osGuess.length()) doc["os_guess"] = osGuess;
  if (mobConf > 0) doc["confidence"] = mobConf;
  if (mobSig.length()) doc["signals"] = mobSig;

  // Sonda opcional de Windows Update + desempenho (porta 8765)
  bool maybeWindows = open[7] || open[8] || open[11] || open[25] || nbName.length() > 0;
  doc["is_windows"] = maybeWindows;
  if (maybeWindows || arpAlive) {
    String winRaw = netProbeWinAgent(ip);
    if (winRaw.length()) {
      JsonDocument wdoc;
      if (!deserializeJson(wdoc, winRaw) && (wdoc["agent_available"] | false)) {
        doc["is_windows"] = true;
        doc["windows"] = wdoc.as<JsonVariant>();
        int pcnt = wdoc["pending_count"] | -1;
        bool reb = wdoc["reboot_pending"] | false;
        bool up2date = wdoc["up_to_date"] | false;
        if (pcnt > 0) {
          alerts.add("ALTO: Windows desatualizado — " + String(pcnt) + " update(s) pendente(s)");
        } else if (reb) {
          alerts.add("MÉDIO: Windows aguardando reinicialização para concluir updates");
        } else if (up2date) {
          alerts.add("INFO: Windows 100% atualizado (0 updates pendentes)");
        }
        if ((wdoc["perf"]["cpu_pct"] | 0.0) >= 85.0) alerts.add("MÉDIO: Uso elevado de CPU no equipamento");
        if ((wdoc["perf"]["ram_pct"] | 0.0) >= 85.0) alerts.add("MÉDIO: Uso elevado de memória RAM no equipamento");
        if ((wdoc["perf"]["disk_max_pct"] | 0.0) >= 90.0) alerts.add("MÉDIO: Disco quase cheio (>=90%)");
      }
    } else if (maybeWindows) {
      JsonObject wo = doc["windows"].to<JsonObject>();
      wo["agent_available"] = false;
      wo["note"] = "Host Windows detectado (SMB/NetBIOS/RDP), mas o agente local (TCP 8768) nao respondeu. Execute ferramentas/win-update-agent.ps1 no Windows para consultar KBs pendentes e desempenho.";
      alerts.add("INFO: Windows detectado; execute win-update-agent.ps1 (TCP 8768) para consultar updates pendentes e desempenho");
    }
  }

  doc["scan_ms"] = (uint32_t)(millis() - tStart);

  String out;
  serializeJson(doc, out);
  return out;
}
