#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include <esp_wifi.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>

// ============================================================================
// Modulo passivo de deteccao de Fast Roaming Wi-Fi (802.11r / 802.11k / 802.11v)
// Exclusivamente passivo: le apenas Beacons e Probe Responses (sem conectar,
// sem senha, sem injecao, sem deauth).
// Hardware ESP32-S3: radio unico 2,4 GHz (canais 1..11). Redes 5/6 GHz ficam
// fora do alcance fisico deste chip.
// ============================================================================

enum RoamingCap : uint8_t {
  ROAM_INDETERMINADO = 0,
  ROAM_NAO_ANUNCIADO = 1,
  ROAM_ANUNCIADO = 2,
};

struct RoamingSample {
  uint8_t bssid[6];
  char ssid[33];
  uint8_t channel;
  int8_t rssi;
  uint8_t subtype;       // 8 = Beacon, 5 = Probe Response
  bool hasMdie;          // 802.11r Element ID 54
  uint16_t mdid;
  bool hasFtie;          // 802.11r Element ID 55
  bool hasRm;            // 802.11k Element ID 70
  uint8_t rmCaps[5];
  bool neighborReport;   // bit 1 de rmCaps[0]
  bool hasExtCap;        // 802.11v Element ID 127
  bool bssTransition;    // bit 19 (byte 2, mask 0x08)
  bool ieTruncated;
};

struct WiFiRoamingInfo {
  bool used = false;
  uint8_t bssid[6] = {0};
  char ssid[33] = {0};
  uint8_t channel = 0;
  int8_t rssi = -100;
  RoamingCap r80211 = ROAM_INDETERMINADO;
  RoamingCap k80211 = ROAM_INDETERMINADO;
  RoamingCap v80211 = ROAM_INDETERMINADO;
  bool hasMdid = false;
  uint16_t mdid = 0;
  bool ftiePresent = false;
  bool hasRmCaps = false;
  uint8_t rmCaps[5] = {0};
  bool neighborReport = false;
  uint16_t framesSeen = 0;
  uint8_t sawBeacon = 0;
  uint8_t sawProbe = 0;
  uint32_t lastSeenMs = 0;
};

static const int ROAM_MAX_APS = 32;
static const uint16_t ROAM_UDP_PORT = 4210;

static WiFiRoamingInfo roamAps[ROAM_MAX_APS];
static QueueHandle_t roamQueue = nullptr;
static bool roamScanning = false;
static uint32_t roamLastScanMs = 0;
static uint32_t roamLastScanDurationMs = 0;
static String roamLastMode = "compat";
static uint32_t roamFramesTotal = 0;
static WiFiUDP roamUdp;
static bool roamUdpStarted = false;

inline const char* roamCapStr(RoamingCap c) {
  if (c == ROAM_ANUNCIADO) return "ANUNCIADO";
  if (c == ROAM_NAO_ANUNCIADO) return "NAO_ANUNCIADO";
  return "INDETERMINADO";
}

inline String roamBssidStr(const uint8_t b[6]) {
  char buf[20];
  snprintf(buf, sizeof(buf), "%02X:%02X:%02X:%02X:%02X:%02X", b[0], b[1], b[2], b[3], b[4], b[5]);
  return String(buf);
}

inline int roamChannelFreqMhz(uint8_t ch) {
  if (ch >= 1 && ch <= 13) return 2407 + ch * 5;
  if (ch == 14) return 2484;
  return 0;
}

inline const char* roamStatusStr(const WiFiRoamingInfo& a) {
  int cnt = (a.r80211 == ROAM_ANUNCIADO ? 1 : 0) +
            (a.k80211 == ROAM_ANUNCIADO ? 1 : 0) +
            (a.v80211 == ROAM_ANUNCIADO ? 1 : 0);
  if (cnt == 3) return "COMPLETO";
  if (cnt > 0) return "PARCIAL";
  if (a.r80211 == ROAM_INDETERMINADO || a.k80211 == ROAM_INDETERMINADO || a.v80211 == ROAM_INDETERMINADO) {
    return "INDETERMINADO";
  }
  return "NAO_ANUNCIADO";
}

inline const char* roamConfidenceStr(const WiFiRoamingInfo& a) {
  if (a.framesSeen >= 3 && a.r80211 != ROAM_INDETERMINADO && a.k80211 != ROAM_INDETERMINADO && a.v80211 != ROAM_INDETERMINADO) {
    return "alta";
  }
  if (a.framesSeen >= 1 && a.r80211 != ROAM_INDETERMINADO) return "media";
  return "baixa";
}

// Callback leve em modo promiscuo: sem alocacao dinamica, sem HTTP, sem bloqueio.
static void wifiRoamingRxCb(void* buf, wifi_promiscuous_pkt_type_t type) {
  if (type != WIFI_PKT_MGMT || !buf || !roamQueue) return;
  const wifi_promiscuous_pkt_t* pkt = (const wifi_promiscuous_pkt_t*)buf;
  const uint8_t* p = pkt->payload;
  uint32_t len = pkt->rx_ctrl.sig_len;
  // 24 bytes cabecalho MAC 802.11 + 12 bytes parametros fixos Beacon/ProbeResp
  if (len < 36) return;
  uint8_t fc0 = p[0];
  uint8_t ftype = (fc0 >> 2) & 0x03;
  uint8_t fsub = (fc0 >> 4) & 0x0F;
  if (ftype != 0 || (fsub != 8 && fsub != 5)) return;

  // Desconta 4 bytes de FCS ao final quando presentes
  uint32_t end = (len > 40) ? (len - 4) : len;

  RoamingSample s;
  memset(&s, 0, sizeof(s));
  memcpy(s.bssid, p + 16, 6);
  s.channel = pkt->rx_ctrl.channel;
  s.rssi = pkt->rx_ctrl.rssi;
  s.subtype = fsub;

  uint32_t pos = 36;
  while (pos + 2 <= end) {
    uint8_t ieId = p[pos];
    uint8_t ieLen = p[pos + 1];
    if (pos + 2 + ieLen > end) {
      s.ieTruncated = true;
      break;
    }
    const uint8_t* val = p + pos + 2;
    if (ieId == 0 && ieLen > 0) {
      size_t n = ieLen > 32 ? 32 : ieLen;
      size_t o = 0;
      for (size_t i = 0; i < n; i++) {
        uint8_t c = val[i];
        if (c >= 32 && c <= 126) s.ssid[o++] = (char)c;
      }
      s.ssid[o] = '\0';
    } else if (ieId == 3 && ieLen >= 1) {
      if (val[0] >= 1 && val[0] <= 14) s.channel = val[0];
    } else if (ieId == 54 && ieLen >= 3) {
      // 802.11r: Mobility Domain IE (2 bytes MDID + 1 byte FT Capability)
      s.hasMdie = true;
      s.mdid = (uint16_t)val[0] | ((uint16_t)val[1] << 8);
    } else if (ieId == 55 && ieLen >= 2) {
      // 802.11r: Fast BSS Transition IE
      s.hasFtie = true;
    } else if (ieId == 70 && ieLen >= 5) {
      // 802.11k: RM Enabled Capabilities (5 bytes)
      s.hasRm = true;
      memcpy(s.rmCaps, val, 5);
      // Bit 1 de octet 0 = Neighbor Report Capability
      s.neighborReport = (val[0] & 0x02) != 0;
    } else if (ieId == 127 && ieLen >= 3) {
      // 802.11v: Extended Capabilities — bit 19 (octet 2, bit 3 -> 0x08) = BSS Transition
      s.hasExtCap = true;
      if ((val[2] & 0x08) != 0) s.bssTransition = true;
    }
    pos += 2 + ieLen;
  }

  xQueueSend(roamQueue, &s, 0);
}

inline void wifiRoamingMergeSample(const RoamingSample& s) {
  roamFramesTotal++;
  int idx = -1;
  int emptyIdx = -1;
  int oldestIdx = 0;
  uint32_t oldestMs = 0xFFFFFFFFUL;
  for (int i = 0; i < ROAM_MAX_APS; i++) {
    if (roamAps[i].used) {
      if (memcmp(roamAps[i].bssid, s.bssid, 6) == 0) { idx = i; break; }
      if (roamAps[i].lastSeenMs < oldestMs) { oldestMs = roamAps[i].lastSeenMs; oldestIdx = i; }
    } else if (emptyIdx < 0) {
      emptyIdx = i;
    }
  }
  if (idx < 0) {
    idx = (emptyIdx >= 0) ? emptyIdx : oldestIdx;
    roamAps[idx] = WiFiRoamingInfo();
    roamAps[idx].used = true;
    memcpy(roamAps[idx].bssid, s.bssid, 6);
  }
  WiFiRoamingInfo& a = roamAps[idx];
  if (s.ssid[0] != '\0') strncpy(a.ssid, s.ssid, 32);
  if (s.channel >= 1 && s.channel <= 14) a.channel = s.channel;
  a.rssi = s.rssi;
  a.lastSeenMs = millis();
  if (a.framesSeen < 65000) a.framesSeen++;
  if (s.subtype == 8) a.sawBeacon = 1;
  if (s.subtype == 5) a.sawProbe = 1;

  // 802.11r
  if (s.hasMdie) {
    a.r80211 = ROAM_ANUNCIADO;
    a.hasMdid = true;
    a.mdid = s.mdid;
  } else if (!s.ieTruncated && a.r80211 != ROAM_ANUNCIADO) {
    a.r80211 = ROAM_NAO_ANUNCIADO;
  }
  if (s.hasFtie) a.ftiePresent = true;

  // 802.11k
  if (s.hasRm) {
    a.k80211 = ROAM_ANUNCIADO;
    a.hasRmCaps = true;
    memcpy(a.rmCaps, s.rmCaps, 5);
    if (s.neighborReport) a.neighborReport = true;
  } else if (!s.ieTruncated && a.k80211 != ROAM_ANUNCIADO) {
    a.k80211 = ROAM_NAO_ANUNCIADO;
  }

  // 802.11v
  if (s.bssTransition) {
    a.v80211 = ROAM_ANUNCIADO;
  } else if (!s.ieTruncated && a.v80211 != ROAM_ANUNCIADO) {
    a.v80211 = ROAM_NAO_ANUNCIADO;
  }
}

inline void wifiRoamingDrainQueue() {
  if (!roamQueue) return;
  RoamingSample s;
  int limit = 64;
  while (limit-- > 0 && xQueueReceive(roamQueue, &s, 0) == pdTRUE) {
    wifiRoamingMergeSample(s);
  }
}

inline String wifiRoamingResultsJson() {
  JsonDocument doc;
  doc["ok"] = true;
  doc["mode"] = roamLastMode;
  doc["hardware_band"] = "2.4 GHz (ESP32-S3, radio unico)";
  doc["scan_ms"] = roamLastScanDurationMs;
  doc["last_scan_uptime_s"] = roamLastScanMs ? (roamLastScanMs / 1000) : 0;
  doc["has_scan"] = (roamLastScanMs > 0);
  doc["frames_captured"] = roamFramesTotal;
  doc["udp_port"] = ROAM_UDP_PORT;
  doc["limitations"] = "Analise exclusivamente passiva de Beacons/Probe Responses em 2,4 GHz. Anunciado nao garante funcionamento efetivo; NAO_ANUNCIADO nao significa desativado no controlador; redes 5/6 GHz nao sao visiveis pelo ESP32-S3.";

  int cntComp = 0, cntParc = 0, cntNao = 0, cntInd = 0, total = 0;
  JsonArray aps = doc["aps"].to<JsonArray>();

  // Agrupamento simples por SSID para sinalizar inconsistencias entre BSSIDs
  struct SsidGrp { String ssid; int count; String firstSig; bool diff; };
  SsidGrp grps[ROAM_MAX_APS];
  int grpCount = 0;

  for (int i = 0; i < ROAM_MAX_APS; i++) {
    if (!roamAps[i].used) continue;
    const WiFiRoamingInfo& a = roamAps[i];
    total++;
    const char* st = roamStatusStr(a);
    if (strcmp(st, "COMPLETO") == 0) cntComp++;
    else if (strcmp(st, "PARCIAL") == 0) cntParc++;
    else if (strcmp(st, "NAO_ANUNCIADO") == 0) cntNao++;
    else cntInd++;

    JsonObject o = aps.add<JsonObject>();
    String ssidStr = a.ssid[0] ? String(a.ssid) : String("<oculto>");
    o["wifi_ssid"] = ssidStr;
    o["wifi_bssid"] = roamBssidStr(a.bssid);
    o["wifi_channel"] = a.channel;
    o["wifi_frequency"] = roamChannelFreqMhz(a.channel);
    o["band"] = "2.4 GHz";
    o["rssi"] = a.rssi;
    o["wifi_80211r"] = roamCapStr(a.r80211);
    o["wifi_80211k"] = roamCapStr(a.k80211);
    o["wifi_80211v"] = roamCapStr(a.v80211);
    if (a.hasMdid) {
      char mdBuf[8];
      snprintf(mdBuf, sizeof(mdBuf), "0x%04X", a.mdid);
      o["wifi_mobility_domain"] = String(mdBuf);
    } else {
      o["wifi_mobility_domain"] = nullptr;
    }
    o["ftie_present"] = a.ftiePresent;
    o["neighbor_report"] = a.neighborReport;
    if (a.hasRmCaps) {
      char rmBuf[12];
      snprintf(rmBuf, sizeof(rmBuf), "%02X%02X%02X%02X%02X",
               a.rmCaps[0], a.rmCaps[1], a.rmCaps[2], a.rmCaps[3], a.rmCaps[4]);
      o["rm_caps_hex"] = String(rmBuf);
    }
    o["wifi_roaming_status"] = st;
    o["wifi_detection_method"] = (a.sawBeacon && a.sawProbe) ? "Beacon+ProbeResponse"
                                 : (a.sawProbe ? "ProbeResponse" : "Beacon");
    o["wifi_last_scan"] = a.lastSeenMs / 1000;
    o["wifi_detection_confidence"] = roamConfidenceStr(a);
    o["frames_seen"] = a.framesSeen;

    String sig = String(roamCapStr(a.r80211)) + "|" + roamCapStr(a.k80211) + "|" + roamCapStr(a.v80211) + "|" + (a.hasMdid ? String(a.mdid) : "-");
    int gIdx = -1;
    for (int g = 0; g < grpCount; g++) {
      if (grps[g].ssid == ssidStr) { gIdx = g; break; }
    }
    if (gIdx < 0 && grpCount < ROAM_MAX_APS) {
      grps[grpCount++] = { ssidStr, 1, sig, false };
    } else if (gIdx >= 0) {
      grps[gIdx].count++;
      if (grps[gIdx].firstSig != sig) grps[gIdx].diff = true;
    }
  }

  JsonObject sum = doc["summary"].to<JsonObject>();
  sum["total_aps"] = total;
  sum["completo"] = cntComp;
  sum["parcial"] = cntParc;
  sum["nao_anunciado"] = cntNao;
  sum["indeterminado"] = cntInd;

  JsonArray sga = doc["ssid_groups"].to<JsonArray>();
  for (int g = 0; g < grpCount; g++) {
    if (grps[g].count > 1 || grps[g].diff) {
      JsonObject go = sga.add<JsonObject>();
      go["ssid"] = grps[g].ssid;
      go["bssid_count"] = grps[g].count;
      go["inconsistent"] = grps[g].diff;
    }
  }

  String out;
  serializeJson(doc, out);
  return out;
}

inline String wifiRoamingRunScan(bool fullMode = false, uint32_t durationMs = 2500) {
  if (roamScanning) {
    return "{\"ok\":false,\"error\":\"varredura de roaming ja em andamento\"}";
  }
  if (!roamQueue) {
    roamQueue = xQueueCreate(48, sizeof(RoamingSample));
    if (!roamQueue) return "{\"ok\":false,\"error\":\"falha ao alocar fila FreeRTOS\"}";
  }
  if (durationMs < 800) durationMs = 800;
  if (durationMs > 6000) durationMs = 6000;

  roamScanning = true;
  uint32_t tStart = millis();
  uint8_t homeCh = WiFi.channel();
  if (homeCh < 1 || homeCh > 13) homeCh = 1;

  // Limpa amostras antigas (>10 min) mas mantem tabela limpa na nova analise
  for (int i = 0; i < ROAM_MAX_APS; i++) roamAps[i].used = false;
  roamFramesTotal = 0;

  wifi_promiscuous_filter_t filt = {};
  filt.filter_mask = WIFI_PROMIS_FILTER_MASK_MGMT;
  esp_wifi_set_promiscuous_filter(&filt);
  esp_wifi_set_promiscuous_rx_cb(&wifiRoamingRxCb);
  esp_wifi_set_promiscuous(true);

  if (!fullMode) {
    // Modo 1 (Compatibilidade): permanece no canal atual da STA sem derrubar HTTPS
    roamLastMode = "compat";
    uint32_t tEnd = millis() + durationMs;
    while ((int32_t)(millis() - tEnd) < 0) {
      wifiRoamingDrainQueue();
      delay(25);
    }
  } else {
    // Modo 2 (Completo 2,4 GHz): percorre canais 1..11 (240 ms por canal) e restaura o canal original
    roamLastMode = "full";
    for (uint8_t ch = 1; ch <= 11; ch++) {
      esp_wifi_set_channel(ch, WIFI_SECOND_CHAN_NONE);
      uint32_t tEnd = millis() + 240;
      while ((int32_t)(millis() - tEnd) < 0) {
        wifiRoamingDrainQueue();
        delay(20);
      }
    }
    esp_wifi_set_channel(homeCh, WIFI_SECOND_CHAN_NONE);
  }

  esp_wifi_set_promiscuous(false);
  esp_wifi_set_promiscuous_rx_cb(nullptr);
  wifiRoamingDrainQueue();

  roamLastScanMs = millis();
  roamLastScanDurationMs = roamLastScanMs - tStart;
  roamScanning = false;
  Serial.printf("[ROAMING] modo=%s dur=%ums frames=%u\n",
                roamLastMode.c_str(), (unsigned)roamLastScanDurationMs, (unsigned)roamFramesTotal);
  return wifiRoamingResultsJson();
}

// Resposta UDP compacta garantida abaixo do MTU de 1460 bytes do WiFiUDP.
inline String wifiRoamingUdpJson() {
  JsonDocument doc;
  doc["ok"] = true;
  doc["mode"] = roamLastMode;
  doc["frames"] = roamFramesTotal;
  int cntComp = 0, cntParc = 0, cntNao = 0, cntInd = 0, total = 0;
  JsonArray aps = doc["aps"].to<JsonArray>();
  for (int i = 0; i < ROAM_MAX_APS; i++) {
    if (!roamAps[i].used) continue;
    const WiFiRoamingInfo& a = roamAps[i];
    total++;
    const char* st = roamStatusStr(a);
    if (strcmp(st, "COMPLETO") == 0) cntComp++;
    else if (strcmp(st, "PARCIAL") == 0) cntParc++;
    else if (strcmp(st, "NAO_ANUNCIADO") == 0) cntNao++;
    else cntInd++;
    if (aps.size() < 8) {
      JsonObject o = aps.add<JsonObject>();
      o["ssid"] = a.ssid[0] ? String(a.ssid) : String("<oculto>");
      o["bssid"] = roamBssidStr(a.bssid);
      o["ch"] = a.channel;
      o["rssi"] = a.rssi;
      o["r"] = (a.r80211 == ROAM_ANUNCIADO ? "Y" : (a.r80211 == ROAM_NAO_ANUNCIADO ? "N" : "?"));
      o["k"] = (a.k80211 == ROAM_ANUNCIADO ? "Y" : (a.k80211 == ROAM_NAO_ANUNCIADO ? "N" : "?"));
      o["v"] = (a.v80211 == ROAM_ANUNCIADO ? "Y" : (a.v80211 == ROAM_NAO_ANUNCIADO ? "N" : "?"));
      o["st"] = st;
      if (a.hasMdid) {
        char mdBuf[8];
        snprintf(mdBuf, sizeof(mdBuf), "0x%04X", a.mdid);
        o["mdid"] = String(mdBuf);
      }
    }
  }
  JsonObject sum = doc["summary"].to<JsonObject>();
  sum["total"] = total; sum["completo"] = cntComp; sum["parcial"] = cntParc;
  sum["nao_anunciado"] = cntNao; sum["indeterminado"] = cntInd;
  String out;
  serializeJson(doc, out);
  return out;
}

// Integracao UDP leve (W7): escuta na porta 4210 em modo STA sem bloquear o loop.
// Aceita {"command":"WIFI_ROAMING_SCAN","action":"GET_RESULTS"|"START_COMPAT"}.
inline void wifiRoamingPollUdp() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (!roamUdpStarted) {
    roamUdpStarted = roamUdp.begin(ROAM_UDP_PORT);
    if (roamUdpStarted) Serial.printf("[ROAMING] UDP ativo na porta %u\n", (unsigned)ROAM_UDP_PORT);
    return;
  }
  int sz = roamUdp.parsePacket();
  if (sz <= 0) return;
  char buf[256];
  int n = roamUdp.read(buf, min(sz, (int)sizeof(buf) - 1));
  if (n <= 0) return;
  buf[n] = '\0';

  JsonDocument req;
  if (deserializeJson(req, buf)) return;
  String cmd = req["command"] | "";
  if (cmd != "WIFI_ROAMING_SCAN") return;
  String action = req["action"] | "GET_RESULTS";
  if (action == "START_COMPAT") wifiRoamingRunScan(false, 2000);
  String resp = wifiRoamingUdpJson();
  roamUdp.beginPacket(roamUdp.remoteIP(), roamUdp.remotePort());
  roamUdp.write((const uint8_t*)resp.c_str(), resp.length());
  roamUdp.endPacket();
}
