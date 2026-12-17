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

// Valida que o IP pertence a rede privada local (RFC1918), impedindo varredura externa.
inline bool netIsPrivateIp(const IPAddress& ip) {
  if (ip[0] == 10) return true;
  if (ip[0] == 192 && ip[1] == 168) return true;
  if (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31) return true;
  return false;
}

inline String netCleanAscii(const String& in, size_t maxLen = 120) {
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

// Consulta NetBIOS Node Status (UDP 137) para obter o hostname de PCs/NAS/impressoras.
inline String netQueryNetbiosName(const IPAddress& ip) {
  WiFiUDP udp;
  if (!udp.begin(0)) return "";
  // Pacote padrao NBSTAT (*)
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
  while (millis() - t0 < 160) {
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

// Consulta SNMP v2c GetRequest (UDP 161) para um OID especifico (retorna string legivel).
inline String netQuerySnmpOid(const IPAddress& ip, const String& community, const uint8_t* oidBytes, size_t oidLen) {
  String comm = community.length() ? community : String("public");
  if (comm.length() > 32) comm = comm.substring(0, 32);

  // VarBind: SEQUENCE { OID, NULL }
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

  // VarBindList: SEQUENCE { VarBind }
  uint8_t vbl[52];
  vbl[0] = 0x30;
  vbl[1] = (uint8_t)vbLen;
  memcpy(vbl + 2, vb, vbLen);
  size_t vblLen = 2 + vbLen;

  // GetRequest-PDU (0xA0): request-id(1), error-status(0), error-index(0), VarBindList
  uint8_t pdu[72];
  size_t pduLen = 0;
  pdu[pduLen++] = 0xA0;
  pdu[pduLen++] = (uint8_t)(3 + 3 + 3 + vblLen);
  pdu[pduLen++] = 0x02; pdu[pduLen++] = 0x01; pdu[pduLen++] = 0x01; // req-id = 1
  pdu[pduLen++] = 0x02; pdu[pduLen++] = 0x01; pdu[pduLen++] = 0x00; // err = 0
  pdu[pduLen++] = 0x02; pdu[pduLen++] = 0x01; pdu[pduLen++] = 0x00; // idx = 0
  memcpy(pdu + pduLen, vbl, vblLen);
  pduLen += vblLen;

  // SNMP Message: SEQUENCE { version(1 = v2c), community, PDU }
  uint8_t pkt[128];
  size_t p = 0;
  size_t innerLen = 3 + 2 + comm.length() + pduLen;
  pkt[p++] = 0x30;
  pkt[p++] = (uint8_t)innerLen;
  pkt[p++] = 0x02; pkt[p++] = 0x01; pkt[p++] = 0x01; // SNMPv2c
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
  while (millis() - t0 < 220) {
    int sz = udp.parsePacket();
    if (sz > 20) {
      uint8_t buf[384];
      int n = udp.read(buf, min(sz, (int)sizeof(buf)));
      udp.stop();
      // Localiza os bytes do OID na resposta e le o valor TLV logo apos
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
          if (tag == 0x04 && dpos + vlen <= n) { // OCTET STRING
            String s;
            for (int k = 0; k < vlen && k < 160; k++) s += (char)buf[dpos + k];
            return netCleanAscii(s, 140);
          }
          if (tag == 0x43 && vlen > 0 && vlen <= 4 && dpos + vlen <= n) { // TimeTicks
            uint32_t ticks = 0;
            for (int k = 0; k < vlen; k++) ticks = (ticks << 8) | buf[dpos + k];
            uint32_t secs = ticks / 100;
            return String(secs / 3600) + "h " + String((secs % 3600) / 60) + "m";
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

// Probe rapido de um conjunto de portas TCP em paralelo usando select() nao-bloqueante.
inline void netProbePortsBatch(const IPAddress& ip, const uint16_t* ports, int count, bool* openOut, int timeoutMs = 240) {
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
  if (!c.connect(ip, port, 350)) return "";
  uint32_t t0 = millis();
  String s;
  while (millis() - t0 < 280 && s.length() < 120) {
    while (c.available() && s.length() < 120) s += (char)c.read();
    if (s.length()) break;
    delay(15);
  }
  c.stop();
  return netCleanAscii(s, 110);
}

inline void netInspectHttp(const IPAddress& ip, uint16_t port, const String& user, const String& pass,
                           String& serverHdr, String& titleOut, int& httpCode, bool& authReq) {
  httpCode = 0;
  authReq = false;
  WiFiClient c;
  c.setTimeout(1);
  if (!c.connect(ip, port, 400)) return;
  String req = "GET / HTTP/1.0\r\nHost: " + ip.toString() + "\r\nUser-Agent: CanalQb-NetAudit/1.0\r\n";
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
  while (millis() - t0 < 450 && raw.length() < 1400) {
    while (c.available() && raw.length() < 1400) raw += (char)c.read();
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
  int sh = low.indexOf("\nserver:");
  if (sh >= 0) {
    int eol = raw.indexOf('\n', sh + 8);
    if (eol > sh) serverHdr = netCleanAscii(raw.substring(sh + 8, eol), 80);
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

// Descobre dispositivos em um intervalo da sub-rede local (ex: start=1, end=16) via ARP + nome.
inline String netDiscoverChunkJson(int startHost, int endHost) {
  if (startHost < 1) startHost = 1;
  if (endHost > 254) endHost = 254;
  if (endHost < startHost) endHost = startHost;
  if (endHost - startHost + 1 > 24) endHost = startHost + 23;

  IPAddress myIp = WiFi.localIP();
  IPAddress gwIp = WiFi.gatewayIP();

  ArpBatchCtx ctx;
  ctx.b0 = myIp[0]; ctx.b1 = myIp[1]; ctx.b2 = myIp[2];
  ctx.startHost = startHost; ctx.endHost = endHost;
  memset(ctx.found, 0, sizeof(ctx.found));

  tcpip_callback_with_block(netArpSendCb, &ctx, 1);
  delay(260);
  tcpip_callback_with_block(netArpReadCb, &ctx, 1);

  JsonDocument doc;
  doc["ok"] = true;
  doc["subnet"] = String(myIp[0]) + "." + String(myIp[1]) + "." + String(myIp[2]) + ".0/24";
  doc["start"] = startHost;
  doc["end"] = endHost;
  JsonArray arr = doc["devices"].to<JsonArray>();

  static const uint8_t OID_SYSNAME[] = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x05, 0x00 };

  for (int h = startHost; h <= endHost; h++) {
    int idx = h - startHost;
    IPAddress target(myIp[0], myIp[1], myIp[2], (uint8_t)h);
    bool isSelf = (target == myIp);
    if (!ctx.found[idx] && !isSelf) continue;

    JsonObject o = arr.add<JsonObject>();
    o["ip"] = target.toString();
    o["mac"] = isSelf ? WiFi.macAddress() : netMacStr(ctx.macs[idx]);
    o["online"] = true;
    o["is_gateway"] = (target == gwIp);
    o["is_self"] = isSelf;

    String hn;
    if (isSelf) {
      hn = "esp32-canalqb";
    } else {
      hn = netQueryNetbiosName(target);
      if (!hn.length()) hn = netQuerySnmpOid(target, "public", OID_SYSNAME, sizeof(OID_SYSNAME));
      if (!hn.length() && target == gwIp) hn = "roteador";
    }
    o["hostname"] = hn.length() ? hn : target.toString();
  }

  String out;
  serializeJson(doc, out);
  return out;
}

// Auditoria detalhada de um host da LAN: 24 portas, banners, HTTP, NetBIOS, SNMPv2c e riscos.
inline String netInspectHostJson(const String& ipStr, const String& snmpComm, const String& httpUser, const String& httpPass) {
  IPAddress ip;
  if (!ip.fromString(ipStr) || !netIsPrivateIp(ip)) {
    return "{\"ok\":false,\"error\":\"IP invalido ou fora da rede local privada\"}";
  }

  static const uint16_t PORTS[24] = {
    21, 22, 23, 25, 53, 80,
    110, 135, 139, 143, 443, 445,
    554, 1883, 3306, 3389, 5432, 5900,
    6379, 8000, 8080, 8443, 8883, 9100
  };
  static const char* PNAMES[24] = {
    "FTP", "SSH", "Telnet", "SMTP", "DNS", "HTTP",
    "POP3", "MSRPC", "NetBIOS", "IMAP", "HTTPS", "SMB",
    "RTSP", "MQTT", "MySQL", "RDP", "PostgreSQL", "VNC",
    "Redis", "HTTP-Alt", "HTTP-Proxy", "HTTPS-Alt", "MQTTS", "JetDirect"
  };

  bool open[24];
  for (int b = 0; b < 24; b += 6) {
    netProbePortsBatch(ip, PORTS + b, 6, open + b, 240);
  }

  // ARP lookup para MAC
  ArpBatchCtx ctx;
  ctx.b0 = ip[0]; ctx.b1 = ip[1]; ctx.b2 = ip[2];
  ctx.startHost = ip[3]; ctx.endHost = ip[3];
  memset(ctx.found, 0, sizeof(ctx.found));
  tcpip_callback_with_block(netArpSendCb, &ctx, 1);
  delay(80);
  tcpip_callback_with_block(netArpReadCb, &ctx, 1);

  String mac = (ip == WiFi.localIP()) ? WiFi.macAddress() : (ctx.found[0] ? netMacStr(ctx.macs[0]) : "");

  // SNMP v2c
  static const uint8_t OID_SYSDESCR[]  = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x01, 0x00 };
  static const uint8_t OID_SYSUPTIME[] = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x03, 0x00 };
  static const uint8_t OID_SYSNAME[]   = { 0x2B, 0x06, 0x01, 0x02, 0x01, 0x01, 0x05, 0x00 };
  String comm = snmpComm.length() ? snmpComm : String("public");
  String sysDescr  = netQuerySnmpOid(ip, comm, OID_SYSDESCR, sizeof(OID_SYSDESCR));
  String sysName   = netQuerySnmpOid(ip, comm, OID_SYSNAME, sizeof(OID_SYSNAME));
  String sysUptime = netQuerySnmpOid(ip, comm, OID_SYSUPTIME, sizeof(OID_SYSUPTIME));
  bool snmpOpen = sysDescr.length() > 0 || sysName.length() > 0;

  String nbName = netQueryNetbiosName(ip);

  // HTTP / Banners
  String httpServer, httpTitle;
  int httpCode = 0;
  bool authRequired = false;
  if (open[5]) netInspectHttp(ip, 80, httpUser, httpPass, httpServer, httpTitle, httpCode, authRequired);
  else if (open[20]) netInspectHttp(ip, 8080, httpUser, httpPass, httpServer, httpTitle, httpCode, authRequired);

  JsonDocument doc;
  doc["ok"] = true;
  doc["ip"] = ip.toString();
  doc["mac"] = mac;
  doc["online"] = ctx.found[0] || snmpOpen || nbName.length() > 0 || (ip == WiFi.localIP());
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

  JsonObject http = doc["http"].to<JsonObject>();
  http["status"] = httpCode;
  http["server"] = httpServer;
  http["title"] = httpTitle;

  JsonArray portsArr = doc["open_ports"].to<JsonArray>();
  JsonArray alerts = doc["alerts"].to<JsonArray>();

  for (int i = 0; i < 24; i++) {
    if (!open[i]) continue;
    doc["online"] = true;
    JsonObject po = portsArr.add<JsonObject>();
    po["port"] = PORTS[i];
    po["service"] = PNAMES[i];
    if (PORTS[i] == 21 || PORTS[i] == 22 || PORTS[i] == 23 || PORTS[i] == 25 || PORTS[i] == 554) {
      String bn = netGrabTcpBanner(ip, PORTS[i]);
      if (bn.length()) po["banner"] = bn;
    } else if ((PORTS[i] == 80 || PORTS[i] == 8080) && httpServer.length()) {
      po["banner"] = httpServer;
    }

    if (PORTS[i] == 23) alerts.add("ALTO: Telnet (porta 23) aberto sem criptografia");
    if (PORTS[i] == 21) alerts.add("MEDIO: FTP (porta 21) transmite credenciais em texto claro");
    if (PORTS[i] == 445 || PORTS[i] == 139) alerts.add("MEDIO: SMB/NetBIOS (porta " + String(PORTS[i]) + ") exposto na LAN");
    if (PORTS[i] == 3389) alerts.add("MEDIO: RDP (porta 3389) aberto; verifique NLA e senha forte");
    if (PORTS[i] == 5900) alerts.add("ALTO: VNC (porta 5900) exposto; verifique autenticacao e criptografia");
    if (PORTS[i] == 1883) alerts.add("MEDIO: MQTT (porta 1883) sem TLS");
    if (PORTS[i] == 6379) alerts.add("ALTO: Redis (porta 6379) exposto na rede");
    if (PORTS[i] == 3306 || PORTS[i] == 5432) alerts.add("MEDIO: Banco de dados (porta " + String(PORTS[i]) + ") acessivel via rede");
  }
  if (snmpOpen) {
    JsonObject po = portsArr.add<JsonObject>();
    po["port"] = 161;
    po["service"] = "SNMP/UDP";
    if (sysDescr.length()) po["banner"] = sysDescr;
    if (comm == "public") alerts.add("MEDIO: SNMP v2c respondendo com community padrao 'public'");
  }
  if (authRequired) alerts.add("INFO: Servico HTTP retornou 401/403 (requer login e senha)");

  String out;
  serializeJson(doc, out);
  return out;
}
