// ---------------------------------------------------------------------------
// Diagnostico Wi-Fi defensivo (somente leitura) - Inteligencia CanalQb
//
// Mede a PROPRIA rede do usuario e os APs vizinhos:
//   - potencia (RSSI), canal, criptografia (aberta/WEP/WPA/WPA2/WPA3/Enterprise)
//   - congestionamento por canal (1..13), canais sobrepostos
//   - canal recomendado (1/6/11) e nota de seguranca da rede
//
// Nao captura trafego, nao injeta frames, nao faz deauth, nao testa senhas.
// Usa apenas WiFi.scanNetworks() (beacon/probe response) do proprio ESP32-S3.
// ---------------------------------------------------------------------------
#pragma once

#include <Arduino.h>
#include <WiFi.h>
#include <ArduinoJson.h>

// Mantem o JSON sempre em UTF-8 valido: apenas ASCII imprimivel (1 byte = 1 char).
inline String wifiCleanText(const String& in, size_t maxLen = 32) {
  String o;
  o.reserve(in.length() < maxLen ? in.length() + 1 : maxLen + 1);
  for (size_t i = 0; i < in.length() && o.length() < maxLen; i++) {
    char c = in[i];
    o += (c >= 0x20 && c <= 0x7E) ? c : '?';
  }
  return o;
}

inline String wifiAuthStr(wifi_auth_mode_t t) {
  switch (t) {
    case WIFI_AUTH_OPEN:            return "ABERTA";
    case WIFI_AUTH_WEP:             return "WEP";
    case WIFI_AUTH_WPA_PSK:         return "WPA";
    case WIFI_AUTH_WPA2_PSK:        return "WPA2";
    case WIFI_AUTH_WPA_WPA2_PSK:    return "WPA/WPA2";
    case WIFI_AUTH_WPA2_ENTERPRISE: return "WPA2-Enterprise";
    case WIFI_AUTH_WPA3_PSK:        return "WPA3";
    case WIFI_AUTH_WPA2_WPA3_PSK:   return "WPA2/WPA3";
    case WIFI_AUTH_WAPI_PSK:        return "WAPI";
    default:                        return "DESCONHECIDA";
  }
}

inline bool wifiAuthIsOpen(wifi_auth_mode_t t) { return t == WIFI_AUTH_OPEN; }
inline bool wifiAuthIsWep(wifi_auth_mode_t t)  { return t == WIFI_AUTH_WEP; }
inline bool wifiAuthIsWpaLegacy(wifi_auth_mode_t t) { return t == WIFI_AUTH_WPA_PSK; }
inline bool wifiAuthHasWpa3(wifi_auth_mode_t t) {
  return t == WIFI_AUTH_WPA3_PSK || t == WIFI_AUTH_WPA2_WPA3_PSK;
}

inline const char* wifiQualityLabel(int q) {
  if (q >= 85) return "Excelente";
  if (q >= 70) return "Boa";
  if (q >= 50) return "Regular";
  if (q >= 30) return "Fraca";
  return "Muito fraca";
}

inline int wifiQualityPct(int rssi) {
  int q = 2 * (rssi + 100);
  if (q < 0) q = 0;
  if (q > 100) q = 100;
  return q;
}

// Distancia aproximada (metros) usando RSSI a 1 m = -40 dBm.
inline int wifiDistanceM(int rssi) {
  double d = pow(10.0, (-40.0 - (double)rssi) / 20.0);
  if (d < 1) d = 1;
  if (d > 999) d = 999;
  return (int)(d + 0.5);
}

struct WifiApRow {
  String ssid;
  String bssid;
  int rssi;
  int ch;
  wifi_auth_mode_t enc;
  bool hidden;
};

// Cache para nao interromper o link a cada abertura do painel.
inline String wifiDiagJson(bool forceScan = true) {
  static String cache;
  static uint32_t cacheAt = 0;
  if (!forceScan && cache.length() && (uint32_t)(millis() - cacheAt) < 120000UL) return cache;

  uint32_t t0 = millis();
  int n = WiFi.scanNetworks(false, true);
  if (n < 0) n = 0;
  uint32_t scanMs = millis() - t0;

  const int MAXAPS = 40;
  static WifiApRow rows[MAXAPS];
  int cap = n < MAXAPS ? n : MAXAPS;
  int used = 0;
  for (int i = 0; i < n && used < cap; i++) {
    String ssid = WiFi.SSID(i);
    int rssi = (int)WiFi.RSSI(i);
    int ch = (int)WiFi.channel(i);
    if (ch < 1 || ch > 13) continue;  // ESP32-S3 e 2.4 GHz (canais 1..13)
    rows[used].ssid = wifiCleanText(ssid, 32);
    rows[used].bssid = WiFi.BSSIDstr(i);
    rows[used].rssi = rssi;
    rows[used].ch = ch;
    rows[used].enc = WiFi.encryptionType(i);
    rows[used].hidden = (ssid.length() == 0);
    used++;
  }
  WiFi.scanDelete();

  // Ordena por potencia (mais forte primeiro)
  for (int i = 1; i < used; i++) {
    WifiApRow key = rows[i];
    int j = i - 1;
    while (j >= 0 && rows[j].rssi < key.rssi) { rows[j + 1] = rows[j]; j--; }
    rows[j + 1] = key;
  }

  String ownBssid = WiFi.BSSIDstr();
  String ownSsid = wifiCleanText(WiFi.SSID(), 32);
  int ownCh = (int)WiFi.channel();
  int ownRssi = (int)WiFi.RSSI();
  wifi_auth_mode_t ownEnc = WIFI_AUTH_OPEN;
  bool ownFound = false;
  for (int i = 0; i < used; i++) {
    if (rows[i].bssid.equalsIgnoreCase(ownBssid)) { ownEnc = rows[i].enc; ownFound = true; break; }
  }
  if (!ownFound) {
    int best = -127;
    for (int i = 0; i < used; i++) {
      if (rows[i].ssid == ownSsid && rows[i].rssi > best) { best = rows[i].rssi; ownEnc = rows[i].enc; ownFound = true; }
    }
  }

  // Congestionamento: peso por potencia, com sobreposicao de canais (±4)
  int chAps[14] = {0};
  int chScore[14] = {0};
  int openCount = 0, wepCount = 0, wpa2Count = 0, wpa3Count = 0, hiddenCount = 0;
  for (int i = 0; i < used; i++) {
    if (rows[i].hidden) hiddenCount++;
    if (wifiAuthIsOpen(rows[i].enc)) openCount++;
    if (wifiAuthIsWep(rows[i].enc)) wepCount++;
    if (rows[i].enc == WIFI_AUTH_WPA2_PSK || rows[i].enc == WIFI_AUTH_WPA_WPA2_PSK || rows[i].enc == WIFI_AUTH_WPA2_ENTERPRISE) wpa2Count++;
    if (wifiAuthHasWpa3(rows[i].enc)) wpa3Count++;
    if (rows[i].rssi < -88) continue;
    int w = 100 + rows[i].rssi;
    if (w < 4) w = 4;
    chAps[rows[i].ch]++;
    for (int c = 1; c <= 13; c++) {
      int d = abs(c - rows[i].ch);
      float f = (d == 0) ? 1.0f : (d <= 2 ? 0.5f : (d <= 4 ? 0.25f : 0.0f));
      chScore[c] += (int)(w * f);
    }
  }

  int bestNonOverlap = 1, bestNonOverlapScore = 0x7FFFFFFF;
  const int CAND[3] = {1, 6, 11};
  for (int k = 0; k < 3; k++) {
    int c = CAND[k];
    if (chScore[c] < bestNonOverlapScore) { bestNonOverlapScore = chScore[c]; bestNonOverlap = c; }
  }
  int bestAny = 1, bestAnyScore = 0x7FFFFFFF;
  for (int c = 1; c <= 13; c++) {
    if (chScore[c] < bestAnyScore) { bestAnyScore = chScore[c]; bestAny = c; }
  }

  int ownChAps = 0;
  int strongestNeighborSameCh = -127;
  for (int i = 0; i < used; i++) {
    if (rows[i].bssid.equalsIgnoreCase(ownBssid)) continue;
    if (rows[i].ch == ownCh) {
      ownChAps++;
      if (rows[i].rssi > strongestNeighborSameCh) strongestNeighborSameCh = rows[i].rssi;
    }
  }

  JsonDocument doc;
  doc["ok"] = true;
  doc["scan_ms"] = scanMs;
  doc["uptime_s"] = (uint32_t)(millis() / 1000UL);
  doc["band"] = "2.4 GHz";
  doc["aps_total"] = n;
  doc["aps_listed"] = used;
  doc["readonly"] = true;

  JsonObject own = doc["own"].to<JsonObject>();
  own["ssid"] = ownSsid;
  own["bssid"] = ownBssid;
  own["rssi"] = ownRssi;
  own["channel"] = ownCh;
  own["enc"] = wifiAuthStr(ownEnc);
  own["enc_found"] = ownFound;
  own["wpa3"] = wifiAuthHasWpa3(ownEnc);
  own["open"] = wifiAuthIsOpen(ownEnc);
  own["wep"] = wifiAuthIsWep(ownEnc);
  own["quality"] = wifiQualityPct(ownRssi);
  own["quality_label"] = wifiQualityLabel(wifiQualityPct(ownRssi));
  own["distance_m"] = wifiDistanceM(ownRssi);

  JsonObject link = doc["link"].to<JsonObject>();
  link["ip"] = WiFi.localIP().toString();
  link["gateway"] = WiFi.gatewayIP().toString();
  link["mask"] = WiFi.subnetMask().toString();
  link["dns"] = WiFi.dnsIP().toString();
  link["mac"] = WiFi.macAddress();

  JsonObject counts = doc["counts"].to<JsonObject>();
  counts["open"] = openCount;
  counts["wep"] = wepCount;
  counts["wpa2"] = wpa2Count;
  counts["wpa3"] = wpa3Count;
  counts["hidden"] = hiddenCount;
  counts["own_channel_aps"] = ownChAps;

  JsonArray load = doc["channel_load"].to<JsonArray>();
  for (int c = 1; c <= 13; c++) {
    JsonObject o = load.add<JsonObject>();
    o["ch"] = c;
    o["aps"] = chAps[c];
    o["score"] = chScore[c];
    o["own"] = (c == ownCh);
    o["recommended"] = (c == bestNonOverlap);
  }

  doc["recommended_channel"] = bestNonOverlap;
  doc["best_channel_any"] = bestAny;
  doc["own_channel_score"] = (ownCh >= 1 && ownCh <= 13) ? chScore[ownCh] : 0;
  doc["recommended_score"] = bestNonOverlapScore;

  String reason;
  if (ownCh == bestNonOverlap) {
    reason = "O canal atual (" + String(ownCh) + ") ja e o menos congestionado entre 1/6/11.";
  } else {
    reason = "Canal " + String(bestNonOverlap) + " esta mais livre que o atual (" + String(ownCh) +
             "). Se o roteador estiver fixo em canal automatico, force o canal " + String(bestNonOverlap) + ".";
  }
  doc["recommended_reason"] = reason;

  JsonArray alerts = doc["alerts"].to<JsonArray>();
  auto addAlert = [&](const char* level, const String& text) {
    JsonObject a = alerts.add<JsonObject>();
    a["level"] = level;
    a["text"] = text;
  };

  if (wifiAuthIsOpen(ownEnc)) {
    addAlert("ALTO", "Sua rede Wi-Fi esta ABERTA (sem senha). Qualquer pessoa no alcance entra na sua rede e ve o trafego nao criptografado. Ative WPA2/WPA3 imediatamente no roteador.");
  } else if (wifiAuthIsWep(ownEnc)) {
    addAlert("ALTO", "Sua rede usa WEP, que e quebravel em minutos com ferramentas publicas. Troque para WPA2-AES ou WPA3.");
  } else if (wifiAuthIsWpaLegacy(ownEnc)) {
    addAlert("ALTO", "Sua rede usa WPA/TKIP (obsoleto). Configure WPA2-AES ou WPA2/WPA3 misto.");
  } else if (wifiAuthHasWpa3(ownEnc)) {
    addAlert("INFO", "Boa: WPA3 ativo (ou modo misto WPA2/WPA3). Mantenha o firmware do roteador atualizado.");
  } else if (ownFound) {
    addAlert("MEDIO", "Sua rede esta em WPA2. Se o roteador suportar, habilite WPA2/WPA3 misto para proteger contra captura de handshake e ataques de dicionario offline.");
  }
  if (ownRssi < -70) {
    addAlert("MEDIO", "Sinal fraco no ponto de uso (" + String(ownRssi) + " dBm). Aproxime o ESP32 do roteador ou considere um repetidor/mesh; sinal fraco derruba a taxa e aumenta retransmissoes.");
  }
  if (ownChAps >= 3) {
    addAlert("MEDIO", String(ownChAps) + " AP(s) vizinho(s) no mesmo canal " + String(ownCh) + ". Isso gera colisao e queda de velocidade: migre para o canal " + String(bestNonOverlap) + ".");
  }
  if (strongestNeighborSameCh > ownRssi + 10) {
    addAlert("MEDIO", "Ha um AP vizinho mais forte que o seu no mesmo canal (" + String(strongestNeighborSameCh) + " dBm). Priorize 5 GHz nos seus aparelhos e fixe o canal 2.4 GHz em " + String(bestNonOverlap) + ".");
  }
  if (openCount > 0) {
    addAlert("INFO", String(openCount) + " rede(s) vizinha(s) aberta(s) no alcance. Nao se conecte a elas: o trafego pode ser interceptado.");
  }
  if (used >= 20) {
    addAlert("INFO", "Ambiente 2.4 GHz muito congestionado (" + String(used) + " APs). Use 5 GHz quando possivel.");
  }
  if (ownCh != bestNonOverlap) {
    addAlert("INFO", "Canal recomendado: " + String(bestNonOverlap) + " (1/6/11 nao se sobrepoem).");
  }

  int score = 100;
  if (wifiAuthIsOpen(ownEnc)) score -= 60;
  else if (wifiAuthIsWep(ownEnc)) score -= 50;
  else if (wifiAuthIsWpaLegacy(ownEnc)) score -= 30;
  else if (wifiAuthHasWpa3(ownEnc)) score -= 0;
  else if (ownFound) score -= 12;
  if (ownRssi < -70) score -= 10;
  if (ownChAps >= 3) score -= 8;
  if (used >= 20) score -= 5;
  if (score < 0) score = 0;
  doc["score"] = score;

  JsonArray aps = doc["aps"].to<JsonArray>();
  for (int i = 0; i < used; i++) {
    // Quantos BSSIDs compartilham o mesmo SSID: indicio de mesh/repetidor/roaming.
    int sameSsid = 0;
    int sameSsidOtherCh = 0;
    for (int k = 0; k < used; k++) {
      if (k == i) continue;
      if (rows[k].hidden || rows[i].hidden) continue;
      if (rows[k].ssid.length() && rows[k].ssid == rows[i].ssid) {
        sameSsid++;
        if (rows[k].ch != rows[i].ch) sameSsidOtherCh++;
      }
    }

    JsonObject o = aps.add<JsonObject>();
    o["ssid"] = rows[i].hidden ? String("(oculta)") : rows[i].ssid;
    o["bssid"] = rows[i].bssid;
    o["rssi"] = rows[i].rssi;
    o["ch"] = rows[i].ch;
    o["enc"] = wifiAuthStr(rows[i].enc);
    o["hidden"] = rows[i].hidden;
    o["quality"] = wifiQualityPct(rows[i].rssi);
    o["own"] = rows[i].bssid.equalsIgnoreCase(ownBssid);
    o["distance_m"] = wifiDistanceM(rows[i].rssi);
    o["same_ssid_bssids"] = sameSsid + 1;

    // Tecnologias provaveis, deduzidas apenas do beacon (sem injecao de frames).
    JsonArray tech = o["tech"].to<JsonArray>();
    if (wifiAuthHasWpa3(rows[i].enc)) {
      tech.add(rows[i].enc == WIFI_AUTH_WPA2_WPA3_PSK
                 ? "WPA2/WPA3 misto (PMF/802.11w provavel)"
                 : "WPA3 (PMF/802.11w obrigatorio)");
    } else if (rows[i].enc == WIFI_AUTH_WPA2_ENTERPRISE) {
      tech.add("WPA2-Enterprise (802.1X/RADIUS)");
    } else if (wifiAuthIsOpen(rows[i].enc)) {
      tech.add("ABERTA (sem criptografia)");
    } else if (wifiAuthIsWep(rows[i].enc)) {
      tech.add("WEP (obsoleto e quebravel)");
    } else if (wifiAuthIsWpaLegacy(rows[i].enc)) {
      tech.add("WPA/TKIP legado");
    }
    if (sameSsid >= 1) {
      tech.add("mesh/repetidor/roaming: mesmo SSID em " + String(sameSsid + 1) + " BSSIDs");
    }
    if (sameSsidOtherCh >= 1) {
      tech.add("band steering / multi-AP: mesmo SSID em canais diferentes");
    }
    if (rows[i].ch <= 13 && rows[i].ch != 1 && rows[i].ch != 6 && rows[i].ch != 11) {
      tech.add("canal " + String(rows[i].ch) + " fora do padrao 1/6/11 (sobreposicao)");
    }
    if (!tech.size()) tech.add("sem indicios adicionais no beacon");
  }

  // Resumo por SSID (todos os SSIDs vistos, inclusive os nao configurados no PC).
  {
    JsonArray groups = doc["ssid_groups"].to<JsonArray>();
    for (int i = 0; i < used && i < 40; i++) {
      if (rows[i].hidden) continue;
      bool already = false;
      for (int g = 0; g < (int)groups.size(); g++) {
        if (String(groups[g]["ssid"] | "") == rows[i].ssid) { already = true; break; }
      }
      if (already) continue;
      int bssids = 0, bestRssi = -127, chans[14] = {0}, nch = 0;
      for (int k = 0; k < used; k++) {
        if (rows[k].hidden || rows[k].ssid != rows[i].ssid) continue;
        bssids++;
        if (rows[k].rssi > bestRssi) bestRssi = rows[k].rssi;
        if (!chans[rows[k].ch]) { chans[rows[k].ch] = 1; nch++; }
      }
      JsonObject g = groups.add<JsonObject>();
      g["ssid"] = rows[i].ssid;
      g["bssids"] = bssids;
      g["channels"] = nch;
      g["best_rssi"] = bestRssi;
      g["enc"] = wifiAuthStr(rows[i].enc);
      g["own"] = rows[i].ssid == ownSsid;
      g["mesh_like"] = (bssids > 1);
    }
  }

  String out;
  out.reserve(3072 + used * 340);
  serializeJson(doc, out);
  cache = out;
  cacheAt = millis();
  return out;
}
