#include <Arduino.h>
#include <WiFi.h>
#include <esp_wifi.h>
#include <esp_netif.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <esp_https_server.h>
#include <esp_heap_caps.h>
#include <freertos/semphr.h>
#include <Update.h>
#include <SHA2Builder.h>
#include <utility>
#include <sys/socket.h>
#include <netinet/in.h>
#include "wifi_store.h"
#include "portal_html.h"
#include "agent_html.h"
#include "legal_html.h"
#include "prefs_store.h"
#include "certs.h"
#include "supabase_ca.h"
#include "backend_config.h"
#include "net_scanner.h"
#include "wifi_diag.h"
#include "wifi_roaming.h"

// ---------------------------------------------------------------------------
// Inteligencia CanalQb - Firmware ESP32-S3
// Etapa 1: portal de configuracao Wi-Fi (AP + scan + conexao + NVS)
// ---------------------------------------------------------------------------

static const char* AP_SSID = "Inteligencia CanalQb";
static const char* AP_PASS = "1234567890Qb";
static const uint8_t RESET_PIN = 0;            // botao BOOT (GPIO0)
static const uint32_t RESET_HOLD_MS = 3000;
static const uint32_t STA_CONNECT_TIMEOUT_MS = 25000;

WifiStore store;
WebServer server(80);
DNSServer dns;
WifiProfile profile;

bool portalActive = false;
bool stationWebStarted = false;
httpd_handle_t httpsServer = NULL;
String deviceToken;
String agentModel;
bool backendReady = false;
bool backendTried = false;
bool switchToSta = false;
uint32_t switchAt = 0;
uint32_t bootMillis = 0;
uint32_t resetPressedAt = 0;
bool resetHandled = false;

// Conversa curta mantida no dispositivo (6 ultimas trocas)
static const int MAX_TURNS = 6;
static String histQ[MAX_TURNS];
static String histA[MAX_TURNS];
static int histCount = 0;
static int histPos = 0;
static String selectedModel;
static String lastUsedModel;
static char availableModels[64][48];  // catalogo operacional do backend (BSS fixo, sem fragmentar heap)
static int availableModelCount = 0;
static bool agentBusy = false;
static volatile bool bgTlsBusy = false;  // heartbeat/config em TLS fora do httpd
static volatile int sbTlsActive = 0;     // 1+ enquanto uma chamada TLS ao Supabase esta em andamento
static SemaphoreHandle_t sbTlsMutex = NULL;

// Serializa qualquer conexao TLS de saida (inclusive o streaming do chat) para
// evitar dois contextos mbedTLS simultaneos consumindo o heap do ESP32.
struct TlsGuard {
  bool locked = false;
  explicit TlsGuard(uint32_t waitMs) {
    if (!sbTlsMutex) sbTlsMutex = xSemaphoreCreateRecursiveMutex();
    if (sbTlsMutex && xSemaphoreTakeRecursive(sbTlsMutex, pdMS_TO_TICKS(waitMs)) == pdTRUE) {
      locked = true;
      sbTlsActive = sbTlsActive + 1;
    }
  }
  ~TlsGuard() {
    if (locked) {
      sbTlsActive = sbTlsActive - 1;
      if (sbTlsMutex) xSemaphoreGiveRecursive(sbTlsMutex);
    }
  }
};
// Espera o heap contiguo subir antes de abrir um novo contexto TLS (mbedTLS
// precisa de ~20-30 KB contiguos para o handshake). Evita falhas intermitentes
// (HTTPC_ERROR_CONNECTION_FAILED) quando outra conexao HTTPS acabou de fechar.
static void waitTlsHeap(uint32_t minMaxAlloc, uint32_t maxWaitMs) {
  uint32_t start = millis();
  while (ESP.getMaxAllocHeap() < minMaxAlloc && (millis() - start) < maxWaitMs) {
    delay(100);
  }
}
static String sbLastFail;
static int sbLastCode = 0;
static uint32_t sbLastHeap = 0;
static uint32_t sbLastMaxAlloc = 0;
static String lastConfigDebug;
static uint32_t lastCfgTry = 0;      // ultima tentativa de buscar device-config
static uint32_t lastConfigRefresh = 0;  // ultima atualizacao bem-sucedida do catalogo
static uint32_t lastWebTry = 0;      // ultima tentativa de subir o HTTPS
static uint32_t portalOpenedAt = 0;  // quando o portal AP foi aberto
static bool portalTouched = false;   // usuario ja interagiu com o portal

// Multi-perfil Wi-Fi (NVS) + failover automatico entre redes salvas
static SavedWifi wifiTryList[WifiStore::MAX_EXTRA + 1];
static int wifiTryCount = 0;
static int wifiTryIdx = 0;
static int wifiVisibleCount = 0;
static uint32_t wifiTryAt = 0;
static bool wifiSwitchPending = false;
static String wifiSwitchTarget;
static uint32_t wifiSwitchAt = 0;
static volatile uint8_t lastWifiReason = 0;
static volatile bool wifiStaL2Up = false;
static volatile uint32_t wifiStaL2At = 0;
static bool wifiDhcpRetried = false;

static void applyWifiStaCompat() {
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(false);
  WiFi.setMinSecurity(WIFI_AUTH_WPA_PSK);
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  WiFi.setSortMethod(WIFI_CONNECT_AP_BY_SIGNAL);
  esp_wifi_set_bandwidth(WIFI_IF_STA, WIFI_BW20);
  esp_wifi_set_ps(WIFI_PS_NONE);
}

// Heartbeat e logs pendentes de envio ao backend
static String pendingLogs[8];
static int pendingLogCount = 0;
static uint32_t lastHeartbeat = 0;
static bool everConnected = false;
static uint32_t disconnectedAt = 0;

String fwVersion() {
#ifdef FW_VERSION
  return String(FW_VERSION);
#else
  return String("0.1.0");
#endif
}

void printBanner() {
  Serial.println();
  Serial.println("==============================================");
  Serial.println(" Inteligencia CanalQb - Firmware ESP32-S3");
  Serial.printf(" Versao: %s\n", fwVersion().c_str());
  Serial.println("==============================================");
}

// ---------------------------------------------------------------------------
// NVS / perfil
// ---------------------------------------------------------------------------
bool loadProfile(WifiProfile& p) { return store.load(p); }

static String trimUtf8Safe(const String& s, size_t maxBytes) {
  if (s.length() <= maxBytes) return s;
  size_t n = maxBytes;
  while (n > 0 && ((uint8_t)s[n] & 0xC0) == 0x80) n--;
  return s.substring(0, n);
}

// ---------------------------------------------------------------------------
// JSON minimo (evita JsonDocument grande e fragmentacao de heap no ESP32)
// ---------------------------------------------------------------------------
static void jsonEscapeAppend(String& out, const char* s) {
  if (!s) return;
  for (size_t i = 0; s[i]; i++) {
    unsigned char c = (unsigned char)s[i];
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buf[8];
          snprintf(buf, sizeof(buf), "\\u%04x", (unsigned)c);
          out += buf;
        } else {
          out += (char)c;
        }
    }
  }
}
static void jsonEscapeAppend(String& out, const String& s) {
  for (size_t i = 0; i < s.length(); i++) {
    unsigned char c = (unsigned char)s[i];
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buf[8];
          snprintf(buf, sizeof(buf), "\\u%04x", (unsigned)c);
          out += buf;
        } else {
          out += (char)c;
        }
    }
  }
}

static const char* jsonSkipWs(const char* p) {
  while (p && (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n')) p++;
  return p;
}

static const char* jsonSkipString(const char* p) {
  if (!p || *p != '"') return p;
  p++;
  while (*p) {
    if (*p == '\\') { p++; if (*p) p++; }
    else if (*p == '"') return p + 1;
    else p++;
  }
  return p;
}

static const char* jsonSkipValue(const char* p) {
  p = jsonSkipWs(p);
  if (!p || !*p) return p;
  if (*p == '"') return jsonSkipString(p);
  if (*p == '{' || *p == '[') {
    char open = *p, close = (open == '{') ? '}' : ']';
    int depth = 0;
    while (*p) {
      if (*p == '"') { p = jsonSkipString(p); continue; }
      if (*p == open) depth++;
      else if (*p == close) { depth--; if (depth == 0) return p + 1; }
      p++;
    }
    return p;
  }
  while (*p && *p != ',' && *p != '}' && *p != ']' && *p != ' ' && *p != '\t' && *p != '\r' && *p != '\n') p++;
  return p;
}

static const char* jsonFindTopLevelValue(const char* json, const char* key) {
  if (!json || !key) return nullptr;
  const char* p = jsonSkipWs(json);
  if (*p != '{') return nullptr;
  p++;
  size_t klen = strlen(key);
  while (*p) {
    p = jsonSkipWs(p);
    if (*p == '}') return nullptr;
    if (*p == ',') { p++; continue; }
    if (*p != '"') return nullptr;
    const char* kstart = p + 1;
    const char* kend = jsonSkipString(p);
    size_t rawlen = (size_t)(kend - kstart - 1);
    bool match = (rawlen == klen && strncmp(kstart, key, klen) == 0);
    p = jsonSkipWs(kend);
    if (*p != ':') return nullptr;
    p = jsonSkipWs(p + 1);
    if (match) return p;
    p = jsonSkipValue(p);
    if (!p) return nullptr;
  }
  return nullptr;
}

static int jsonHexVal(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

static void appendUtf8Codepoint(String& out, uint32_t cp) {
  if (cp <= 0x7F) out += (char)cp;
  else if (cp <= 0x7FF) {
    out += (char)(0xC0 | (cp >> 6));
    out += (char)(0x80 | (cp & 0x3F));
  } else if (cp <= 0xFFFF) {
    out += (char)(0xE0 | (cp >> 12));
    out += (char)(0x80 | ((cp >> 6) & 0x3F));
    out += (char)(0x80 | (cp & 0x3F));
  } else {
    out += (char)(0xF0 | (cp >> 18));
    out += (char)(0x80 | ((cp >> 12) & 0x3F));
    out += (char)(0x80 | ((cp >> 6) & 0x3F));
    out += (char)(0x80 | (cp & 0x3F));
  }
}

static bool jsonDecodeStringValue(const char* p, String& out, size_t maxLen = 0) {
  out = "";
  if (!p) return false;
  p = jsonSkipWs(p);
  if (*p != '"') return false;
  p++;
  while (*p) {
    char c = *p++;
    if (c == '"') return true;
    if (c == '\\') {
      char e = *p++;
      if (!e) break;
      char ch = 0;
      switch (e) {
        case '"': ch = '"'; break;
        case '\\': ch = '\\'; break;
        case '/': ch = '/'; break;
        case 'b': ch = '\b'; break;
        case 'f': ch = '\f'; break;
        case 'n': ch = '\n'; break;
        case 'r': ch = '\r'; break;
        case 't': ch = '\t'; break;
        case 'u': {
          uint32_t cp = 0;
          for (int i = 0; i < 4; i++) {
            int h = jsonHexVal(*p);
            if (h < 0) break;
            cp = (cp << 4) | (uint32_t)h;
            p++;
          }
          if (cp >= 0xD800 && cp <= 0xDBFF && p[0] == '\\' && p[1] == 'u') {
            const char* save = p;
            p += 2;
            uint32_t lo = 0;
            bool ok = true;
            for (int i = 0; i < 4; i++) {
              int h = jsonHexVal(*p);
              if (h < 0) { ok = false; break; }
              lo = (lo << 4) | (uint32_t)h;
              p++;
            }
            if (ok && lo >= 0xDC00 && lo <= 0xDFFF) cp = 0x10000 + (((cp - 0xD800) << 10) | (lo - 0xDC00));
            else p = save;
          }
          if (maxLen && out.length() + 4 > maxLen) return true;
          appendUtf8Codepoint(out, cp);
          continue;
        }
        default: ch = e; break;
      }
      if (maxLen && out.length() >= maxLen) return true;
      out += ch;
    } else {
      if (maxLen && out.length() >= maxLen) return true;
      out += c;
    }
  }
  return true;
}

static bool jsonExtractString(const char* json, const char* key, String& out, size_t maxLen = 0) {
  const char* v = jsonFindTopLevelValue(json, key);
  if (!v) { out = ""; return false; }
  return jsonDecodeStringValue(v, out, maxLen);
}

static bool jsonExtractBool(const char* json, const char* key, bool defVal = false) {
  const char* v = jsonFindTopLevelValue(json, key);
  if (!v) return defVal;
  if (strncmp(v, "true", 4) == 0) return true;
  if (strncmp(v, "false", 5) == 0) return false;
  return defVal;
}

static int jsonExtractInt(const char* json, const char* key, int defVal = 0) {
  const char* v = jsonFindTopLevelValue(json, key);
  if (!v) return defVal;
  return atoi(v);
}

static void waitBgTls(uint32_t maxMs = 10000) {
  uint32_t start = millis();
  while (bgTlsBusy && (millis() - start) < maxMs) delay(80);
}

static size_t jsonEscapedLen(const char* data, size_t len) {
  size_t n = 0;
  for (size_t i = 0; i < len; i++) {
    unsigned char c = (unsigned char)data[i];
    if (c == '"' || c == '\\' || c == '\b' || c == '\f' || c == '\n' || c == '\r' || c == '\t') n += 2;
    else if (c < 0x20) n += 6;
    else n += 1;
  }
  return n;
}

// Retorna o conteudo bruto (ja escapado como JSON) de uma string de topo.
static bool jsonFindRawString(const char* json, const char* key, const char*& start, size_t& len) {
  const char* v = jsonFindTopLevelValue(json, key);
  if (!v) return false;
  v = jsonSkipWs(v);
  if (*v != '"') return false;
  const char* s = v + 1;
  const char* e = jsonSkipString(v);
  if (!e || e <= s) return false;
  start = s;
  len = (size_t)(e - s - 1);
  return true;
}

// No WString do ESP32, atribuir "" mantem a capacidade alocada; atribuir
// nullptr chama invalidate() e devolve o buffer ao heap.
static void releaseString(String& s) {
  s = static_cast<const char*>(nullptr);
}

enum BodySegType : uint8_t { SEG_LIT = 0, SEG_RAW = 1, SEG_ESC = 2 };
struct BodySeg {
  uint8_t type;
  const char* ptr;
  size_t len;
  size_t outLen;
};

static const int MAX_BODY_SEGS = 52;
struct BodyPlan {
  BodySeg segs[MAX_BODY_SEGS];
  char numBuf[16];
  int count;
  size_t total;
  bool ok;
  BodyPlan() : count(0), total(0), ok(true) {}
  void addLit(const char* s) {
    if (!ok || !s) return;
    if (count >= MAX_BODY_SEGS) { ok = false; return; }
    size_t n = strlen(s);
    segs[count++] = { SEG_LIT, s, n, n };
    total += n;
  }
  void addInt(int v) {
    if (!ok) return;
    snprintf(numBuf, sizeof(numBuf), "%d", v);
    addLit(numBuf);
  }
  void addRaw(const char* p, size_t n) {
    if (!ok) return;
    if (count >= MAX_BODY_SEGS) { ok = false; return; }
    segs[count++] = { SEG_RAW, p ? p : "", n, n };
    total += n;
  }
  void addEsc(const char* p, size_t n) {
    if (!ok) return;
    if (count >= MAX_BODY_SEGS) { ok = false; return; }
    if (!p) { p = ""; n = 0; }
    size_t out = jsonEscapedLen(p, n);
    segs[count++] = { SEG_ESC, p, n, out };
    total += out;
  }
  void addEsc(const String& s) { addEsc(s.c_str(), s.length()); }
};

// Stream que gera o JSON do /ai-router sob demanda, sem alocar o corpo inteiro
// no heap durante o handshake TLS.
class BodyStream : public Stream {
public:
  const BodyPlan* plan;
  int segIdx;
  size_t pos;
  size_t produced;
  char pending[8];
  uint8_t pendingLen;
  uint8_t pendingPos;

  explicit BodyStream(const BodyPlan* p)
      : plan(p), segIdx(0), pos(0), produced(0), pendingLen(0), pendingPos(0) {}

  int available() override {
    if (!plan) return 0;
    size_t rem = plan->total > produced ? plan->total - produced : 0;
    return rem > 0x3FFFFFFF ? 0x3FFFFFFF : (int)rem;
  }
  int read() override {
    if (!plan) return -1;
    if (pendingPos < pendingLen) { produced++; return (unsigned char)pending[pendingPos++]; }
    while (segIdx < plan->count) {
      const BodySeg& sg = plan->segs[segIdx];
      if (sg.type == SEG_LIT || sg.type == SEG_RAW) {
        if (pos < sg.len) { produced++; return (unsigned char)sg.ptr[pos++]; }
      } else if (pos < sg.len) {
        unsigned char c = (unsigned char)sg.ptr[pos++];
        const char* esc = nullptr;
        char ubuf[8];
        switch (c) {
          case '"': esc = "\\\""; break;
          case '\\': esc = "\\\\"; break;
          case '\b': esc = "\\b"; break;
          case '\f': esc = "\\f"; break;
          case '\n': esc = "\\n"; break;
          case '\r': esc = "\\r"; break;
          case '\t': esc = "\\t"; break;
          default:
            if (c < 0x20) { snprintf(ubuf, sizeof(ubuf), "\\u%04x", (unsigned)c); esc = ubuf; }
            else { produced++; return c; }
        }
        size_t el = strlen(esc);
        pendingLen = 0;
        pendingPos = 0;
        for (size_t i = 1; i < el; i++) pending[pendingLen++] = esc[i];
        produced++;
        return (unsigned char)esc[0];
      }
      segIdx++;
      pos = 0;
    }
    return -1;
  }
  int peek() override { return -1; }
  void flush() override {}
  size_t write(uint8_t) override { return 0; }
};

// Le o corpo da requisicao httpd sob demanda (durante o envio TLS), sem
// alocar o JSON inteiro no heap antes do handshake. O prefixo ja lido fica
// em buffer estatico e permite repetir a tentativa se o handshake falhar
// antes de consumir o restante do socket.
class HttpdBodyStream : public Stream {
public:
  httpd_req_t* req;
  const char* prefix;
  size_t prefixLen;
  size_t prefixPos;
  size_t remaining;
  size_t totalLen;
  size_t consumed;
  bool failed;

  HttpdBodyStream(httpd_req_t* r, const char* pre, size_t preLen, size_t total)
      : req(r), prefix(pre), prefixLen(preLen), prefixPos(0),
        remaining(total > preLen ? total - preLen : 0),
        totalLen(total), consumed(0), failed(false) {}

  bool canRetry() const { return consumed <= prefixLen; }
  void reset() {
    if (!canRetry()) return;
    prefixPos = 0;
    remaining = totalLen > prefixLen ? totalLen - prefixLen : 0;
    consumed = 0;
    failed = false;
  }
  int available() override {
    if (failed) return 0;
    size_t rem = totalLen > consumed ? totalLen - consumed : 0;
    return rem > 0x3FFFFFFF ? 0x3FFFFFFF : (int)rem;
  }
  int read() override {
    uint8_t b = 0;
    return readBytes((char*)&b, 1) == 1 ? (int)b : -1;
  }
  size_t readBytes(char* buffer, size_t length) override {
    if (!buffer || !length || failed) return 0;
    size_t out = 0;
    while (out < length && prefixPos < prefixLen) {
      buffer[out++] = prefix[prefixPos++];
      consumed++;
    }
    while (out < length && remaining > 0) {
      size_t want = length - out;
      if (want > remaining) want = remaining;
      if (want > 1024) want = 1024;
      int ret = httpd_req_recv(req, buffer + out, want);
      if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
      if (ret <= 0) { failed = true; break; }
      out += (size_t)ret;
      remaining -= (size_t)ret;
      consumed += (size_t)ret;
    }
    return out;
  }
  int peek() override { return -1; }
  void flush() override {}
  size_t write(uint8_t) override { return 0; }
};

static String sanitizeMcpServerId(const String& raw) {
  String out;
  for (size_t i = 0; i < raw.length() && out.length() < 64; i++) {
    char c = raw[i];
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '.') out += c;
  }
  return out;
}

// Monta o plano do JSON do /ai-router. systemIsRaw=true quando systemContent
// ja e o conteudo escapado de uma string JSON (system_prompt do chatBuf).
static bool buildAiRouterPlan(BodyPlan& plan,
                              const char* message, size_t msgLen,
                              const char* clientId, size_t cidLen,
                              const char* systemContent, size_t sysLen, bool systemIsRaw,
                              bool useHistory, int maxTokens, bool longTask, bool stream,
                              const char* mcpServerId = nullptr, size_t mcpSidLen = 0,
                              const char* mcpServerName = nullptr, size_t mcpSnameLen = 0) {
  plan.addLit("{\"messages\":[{\"role\":\"system\",\"content\":\"");
  if (systemIsRaw) plan.addRaw(systemContent, sysLen);
  else plan.addEsc(systemContent, sysLen);
  plan.addLit("\"}");
  if (useHistory) {
    for (int i = 0; i < histCount; i++) {
      int idx = (histPos - histCount + i + MAX_TURNS) % MAX_TURNS;
      plan.addLit(",{\"role\":\"user\",\"content\":\"");
      plan.addEsc(histQ[idx]);
      plan.addLit("\"},{\"role\":\"assistant\",\"content\":\"");
      plan.addEsc(histA[idx]);
      plan.addLit("\"}");
    }
  }
  plan.addLit(",{\"role\":\"user\",\"content\":\"");
  plan.addEsc(message, msgLen);
  plan.addLit("\"}]");
  if (selectedModel.length()) {
    plan.addLit(",\"model\":\"");
    plan.addEsc(selectedModel);
    plan.addLit("\"");
  }
  if (cidLen) {
    plan.addLit(",\"client_id\":\"");
    plan.addEsc(clientId, cidLen);
    plan.addLit("\"");
  }
  if (mcpSidLen) {
    plan.addLit(",\"mcp_server_id\":\"");
    plan.addEsc(mcpServerId, mcpSidLen);
    plan.addLit("\"");
  }
  if (mcpSnameLen) {
    plan.addLit(",\"mcp_server_name\":\"");
    plan.addEsc(mcpServerName, mcpSnameLen);
    plan.addLit("\"");
  }
  plan.addLit(",\"max_tokens\":");
  plan.addInt(maxTokens);
  if (longTask) plan.addLit(",\"long_task\":true");
  if (stream) plan.addLit(",\"stream\":true");
  plan.addLit("}");
  return plan.ok && plan.total > 0;
}

void histAdd(const String& pergunta, const String& resposta) {
  histQ[histPos] = trimUtf8Safe(pergunta, 1000);
  histA[histPos] = trimUtf8Safe(resposta, 1600);
  histPos = (histPos + 1) % MAX_TURNS;
  if (histCount < MAX_TURNS) histCount++;
}

void histClear() {
  histCount = 0;
  histPos = 0;
  for (int i = 0; i < MAX_TURNS; i++) { histQ[i] = ""; histA[i] = ""; }
}

void queueLog(const char* level, const String& message) {
  if (pendingLogCount >= 8) {
    for (int i = 1; i < 8; i++) pendingLogs[i - 1] = pendingLogs[i];
    pendingLogCount = 7;
  }
  pendingLogs[pendingLogCount++] = String(level) + "|" + message.substring(0, 180);
}

// ---------------------------------------------------------------------------
// JSON / util
// ---------------------------------------------------------------------------
const char* encToString(wifi_auth_mode_t m) {
  switch (m) {
    case WIFI_AUTH_OPEN: return "open";
    case WIFI_AUTH_WEP: return "wep";
    case WIFI_AUTH_WPA_PSK: return "wpa";
    case WIFI_AUTH_WPA2_PSK: return "wpa2";
    case WIFI_AUTH_WPA_WPA2_PSK: return "wpa";
    case WIFI_AUTH_WPA2_ENTERPRISE: return "enterprise";
    case WIFI_AUTH_WPA3_PSK: return "wpa3";
    case WIFI_AUTH_WPA2_WPA3_PSK: return "wpa3";
    default: return "wpa2";
  }
}

void sendJson(int code, const String& body) {
  server.sendHeader("Cache-Control", "no-store");
  server.send(code, "application/json; charset=utf-8", body);
}

static void adminCacheSet(const String& cid, bool val);
static bool adminKnownCached(const String& cid);

String statusJson(bool includeHome = true) {
  const bool showHome = includeHome || portalActive;
  String out;
  out.reserve(2300);
  out += "{\"model\":\"ESP32-S3\"";
  if (showHome) { out += ",\"mac\":\""; jsonEscapeAppend(out, WiFi.macAddress()); out += "\""; }
  out += ",\"fw\":\""; jsonEscapeAppend(out, fwVersion()); out += "\"";
  out += ",\"uptime\":" + String((unsigned long)(millis() / 1000));
  out += ",\"heap\":" + String((unsigned)ESP.getFreeHeap());
  out += ",\"max_alloc\":" + String((unsigned)ESP.getMaxAllocHeap());
  out += ",\"heap_total\":" + String((unsigned)ESP.getHeapSize());
  out += ",\"psram\":" + String((unsigned)ESP.getPsramSize());
  out += ",\"free_psram\":" + String((unsigned)ESP.getFreePsram());
  out += ",\"max_alloc_psram\":" + String((unsigned)ESP.getMaxAllocPsram());
  multi_heap_info_t hinfo;
  heap_caps_get_info(&hinfo, MALLOC_CAP_INTERNAL);
  out += ",\"heap_free_blocks\":" + String((unsigned)hinfo.free_blocks);
  out += ",\"heap_alloc_blocks\":" + String((unsigned)hinfo.allocated_blocks);
  out += ",\"heap_largest\":" + String((unsigned)hinfo.largest_free_block);
  out += ",\"agent_model\":\""; jsonEscapeAppend(out, agentModel); out += "\"";
  out += ",\"backend\":\""; out += backendReady ? "ready" : "offline"; out += "\"";
  out += ",\"selected_model\":\""; jsonEscapeAppend(out, selectedModel); out += "\"";
  out += ",\"last_model\":\""; jsonEscapeAppend(out, lastUsedModel); out += "\"";
  out += ",\"turns\":" + String(histCount);
  if (showHome) { out += ",\"cfg_debug\":\""; jsonEscapeAppend(out, lastConfigDebug); out += "\""; }
  out += ",\"home_restricted\":"; out += showHome ? "false" : "true";
  out += ",\"models\":[";
  for (int i = 0; i < availableModelCount; i++) {
    if (i) out += ",";
    out += "\"";
    jsonEscapeAppend(out, availableModels[i]);
    out += "\"";
  }
  out += "]";
  if (portalActive) {
    out += ",\"state\":\"configuration\",\"ssid\":\"\",\"ip\":\"";
    jsonEscapeAppend(out, WiFi.softAPIP().toString());
    out += "\"";
  } else if (WiFi.status() == WL_CONNECTED) {
    out += ",\"state\":\"connected\"";
    if (showHome) {
      out += ",\"ssid\":\""; jsonEscapeAppend(out, WiFi.SSID()); out += "\"";
      out += ",\"ip\":\""; jsonEscapeAppend(out, WiFi.localIP().toString()); out += "\"";
      out += ",\"rssi\":" + String(WiFi.RSSI());
    }
  } else {
    out += ",\"state\":\"connecting\"";
    if (showHome) {
      out += ",\"ssid\":\""; jsonEscapeAppend(out, profile.ssid); out += "\",\"ip\":\"\"";
    }
  }
  out += "}";
  return out;
}

// ---------------------------------------------------------------------------
// Backend Supabase (Edge Functions) via HTTPS com a CA GTS Root R4
// ---------------------------------------------------------------------------
String deviceUid() {
  String mac = WiFi.macAddress();
  mac.replace(":", "");
  mac.toLowerCase();
  return String("esp32-") + mac;
}

bool deviceAuth(bool force = false);   // declaracao antecipada (usada no retry 401)
static bool authRetryBusy = false;

static bool sbRequestRawUnlocked(const char* method, const String& path, const char* body, size_t bodyLen, String& out, int& code, uint32_t timeoutMs, int maxAttempts, const BodyPlan* plan = nullptr) {
  code = 0;
  out = "";
  sbLastFail = "";
  sbLastCode = 0;
  if (maxAttempts < 1) maxAttempts = 1;
  uint32_t secTimeout = (timeoutMs / 1000) + 5;
  for (int attempt = 0; attempt < maxAttempts; attempt++) {
    uint32_t attemptStart = millis();
    waitTlsHeap(24000, 2500);
    WiFiClientSecure client;
    client.setCACert(SUPABASE_ROOT_CA);
    client.setTimeout(secTimeout);
    client.setHandshakeTimeout(15);
    HTTPClient http;
    http.setTimeout(timeoutMs);
    if (!http.begin(client, String(SB_FUNCTIONS_URL) + path)) {
      sbLastFail = "begin";
      sbLastCode = 0;
      sbLastHeap = ESP.getFreeHeap();
      sbLastMaxAlloc = ESP.getMaxAllocHeap();
      delay(400);
      continue;
    }
    http.addHeader("Content-Type", "application/json");
    if (deviceToken.length()) http.addHeader("Authorization", String("Bearer ") + deviceToken);
    if (plan) {
      BodyStream stream(plan);
      code = http.sendRequest(method, &stream, plan->total);
    } else {
      code = (strcmp(method, "GET") == 0) ? http.GET() : http.POST((uint8_t*)body, (size_t)bodyLen);
    }
    if (code > 0) out = http.getString();
    http.end();
    // Sessao do dispositivo vence (30 dias): renova sozinho e repete a chamada,
    // para o Drive nunca "expirar" do ponto de vista do usuario.
    if (code == 401 && !authRetryBusy) {
      Serial.println("[AUTH] sessao do dispositivo expirada; renovando token...");
      authRetryBusy = true;
      deviceToken = "";
      bool ok = deviceAuth(true);
      authRetryBusy = false;
      if (!ok) {
        sbLastFail = "auth_renovar";
        sbLastCode = code;
        sbLastHeap = ESP.getFreeHeap();
        sbLastMaxAlloc = ESP.getMaxAllocHeap();
        return false;
      }
      continue;
    }
    // Falha de rede/TLS (code <= 0): uma nova tentativa costuma resolver quando
    // o httpd esta atendendo outra requisicao ao mesmo tempo.
    if (code <= 0) {
      uint32_t spent = millis() - attemptStart;
      sbLastFail = "http";
      sbLastCode = code;
      sbLastHeap = ESP.getFreeHeap();
      sbLastMaxAlloc = ESP.getMaxAllocHeap();
      Serial.printf("[API] %s falhou (code=%d heap=%u max=%u em %us); %s\n",
                    path.c_str(), code, (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMaxAllocHeap(),
                    (unsigned)(spent / 1000), spent <= 12000 ? "tentando de novo" : "sem nova tentativa");
      if (spent > 12000) return false;  // timeout longo: repetir dobraria a espera
      delay(500);
      continue;
    }
    sbLastFail = "";
    sbLastCode = code;
    return true;
  }
  return code > 0;
}

// Serializa todas as chamadas TLS de saida (httpd, heartbeat e config) para evitar
// dois contextos mbedTLS simultaneos consumindo o heap do ESP32.
bool sbRequestRaw(const char* method, const String& path, const char* body, size_t bodyLen, String& out, int& code, uint32_t timeoutMs = 65000, int maxAttempts = 3) {
  if (!sbTlsMutex) sbTlsMutex = xSemaphoreCreateRecursiveMutex();
  if (sbTlsMutex && xSemaphoreTakeRecursive(sbTlsMutex, pdMS_TO_TICKS(30000)) != pdTRUE) {
    code = -100;
    out = "";
    sbLastFail = "tls_ocupado";
    sbLastCode = code;
    sbLastHeap = ESP.getFreeHeap();
    sbLastMaxAlloc = ESP.getMaxAllocHeap();
    return false;
  }
  sbTlsActive = sbTlsActive + 1;
  bool ok = sbRequestRawUnlocked(method, path, body, bodyLen, out, code, timeoutMs, maxAttempts);
  sbTlsActive = sbTlsActive - 1;
  if (sbTlsMutex) xSemaphoreGiveRecursive(sbTlsMutex);
  return ok;
}

bool sbRequest(const char* method, const String& path, const String& body, String& out, int& code, uint32_t timeoutMs = 65000, int maxAttempts = 3) {
  return sbRequestRaw(method, path, body.c_str(), body.length(), out, code, timeoutMs, maxAttempts);
}

// Igual a sbRequestRaw, mas envia o corpo gerado sob demanda por BodyPlan
// (sem alocar o JSON inteiro no heap durante o handshake TLS).
bool sbRequestPlan(const char* method, const String& path, const BodyPlan* plan, String& out, int& code, uint32_t timeoutMs = 65000, int maxAttempts = 3) {
  if (!sbTlsMutex) sbTlsMutex = xSemaphoreCreateRecursiveMutex();
  if (sbTlsMutex && xSemaphoreTakeRecursive(sbTlsMutex, pdMS_TO_TICKS(30000)) != pdTRUE) {
    code = -100;
    out = "";
    sbLastFail = "tls_ocupado";
    sbLastCode = code;
    sbLastHeap = ESP.getFreeHeap();
    sbLastMaxAlloc = ESP.getMaxAllocHeap();
    return false;
  }
  sbTlsActive = sbTlsActive + 1;
  bool ok = sbRequestRawUnlocked(method, path, nullptr, plan ? plan->total : 0, out, code, timeoutMs, maxAttempts, plan);
  sbTlsActive = sbTlsActive - 1;
  if (sbTlsMutex) xSemaphoreGiveRecursive(sbTlsMutex);
  return ok;
}

static String sbFailJson(const char* msg, int code) {
  String ej = "{\"ok\":false,\"error\":\"";
  jsonEscapeAppend(ej, msg);
  ej += "\",\"detail\":\"";
  jsonEscapeAppend(ej, sbLastFail.length() ? sbLastFail : String("desconhecido"));
  ej += "\",\"code\":" + String(code);
  ej += ",\"heap\":" + String((unsigned)ESP.getFreeHeap());
  ej += ",\"max_alloc\":" + String((unsigned)ESP.getMaxAllocHeap()) + "}";
  return ej;
}

void saveDeviceToken(const String& token, const String& model) {
  Preferences p;
  if (p.begin("dev_cfg", false)) {
    p.putString("token", token);
    if (model.length()) p.putString("model", model);
    p.end();
  }
}

bool loadDeviceToken() {
  Preferences p;
  if (!p.begin("dev_cfg", true)) return false;
  deviceToken = p.getString("token", "");
  agentModel = p.getString("model", "");
  String sel = p.getString("sel", "");
  if (sel.length()) selectedModel = sel;
  p.end();
  return deviceToken.length() > 0;
}

void saveSelectedModel(const String& model) {
  Preferences p;
  if (p.begin("dev_cfg", false)) {
    p.putString("sel", model);
    p.end();
  }
}

bool deviceAuth(bool force) {
  if (!force && deviceToken.length()) return true;
  String body = String("{\"device_uid\":\"") + deviceUid() + "\",\"mac\":\"" + WiFi.macAddress() +
                "\",\"firmware_version\":\"" + fwVersion() +
                "\",\"hardware_info\":{\"chip\":\"ESP32-S3\",\"flash_mb\":4,\"psram_mb\":2}}";
  String out;
  int code = 0;
  if (!sbRequest("POST", "/device-auth", body, out, code, 20000, 2)) {
    Serial.printf("[API] device-auth sem resposta (code=%d)\n", code);
    return false;
  }
  String tok;
  if (!jsonExtractString(out.c_str(), "token", tok, 512) || !jsonExtractBool(out.c_str(), "ok", false)) {
    Serial.printf("[API] device-auth falhou (HTTP %d): %s\n", code, out.substring(0, 120).c_str());
    return false;
  }
  deviceToken = tok;
  saveDeviceToken(deviceToken, "");
  Serial.printf("[API] dispositivo autenticado: %s\n", deviceUid().c_str());
  return true;
}

bool fetchDeviceConfig() {
  String out;
  int code = 0;
  if (!sbRequest("GET", "/device-config", "", out, code, 25000, 2)) {
    Serial.printf("[API] device-config sem resposta (%d)\n", code);
    return false;
  }
  if (code == 401) {
    if (!deviceAuth(true)) return false;
    if (!sbRequest("GET", "/device-config", "", out, code, 25000, 2)) return false;
  }
  if (code != 200) {
    Serial.printf("[API] device-config HTTP %d\n", code);
    return false;
  }
  // Parse minimo: extrai model_id de cada objeto do array model_list sem montar JsonDocument grande.
  const char* p = jsonFindTopLevelValue(out.c_str(), "catalog");
  if (!p) return false;
  const char* ml = jsonFindTopLevelValue(p, "model_list");
  int parsed = 0;
  availableModelCount = 0;
  if (ml && *ml == '[') {
    const char* q = ml + 1;
    while (*q) {
      q = jsonSkipWs(q);
      if (*q == ']' || !*q) break;
      if (*q == ',') { q++; continue; }
      if (*q == '{') {
        const char* objEnd = jsonSkipValue(q);
        if (!objEnd) break;
        size_t objLen = (size_t)(objEnd - q);
        String obj;
        obj.reserve(objLen + 1);
        for (size_t i = 0; i < objLen; i++) obj += q[i];
        String id;
        if (jsonExtractString(obj.c_str(), "model_id", id, 96) && id.length()) {
          parsed++;
          if (availableModelCount < 64) { strlcpy(availableModels[availableModelCount], id.c_str(), sizeof(availableModels[0])); availableModelCount++; }
        }
        q = objEnd;
      } else {
        q = jsonSkipValue(q);
      }
    }
  }
  lastConfigDebug = String("model_list-size=") + parsed + String(" parsed=") + availableModelCount;
  String m;
  const char* defModel = jsonFindTopLevelValue(p, "default_model");
  if (defModel && *defModel == '{') {
    const char* defEnd = jsonSkipValue(defModel);
    if (defEnd) {
      String obj;
      size_t len = (size_t)(defEnd - defModel);
      obj.reserve(len + 1);
      for (size_t i = 0; i < len; i++) obj += defModel[i];
      if (jsonExtractString(obj.c_str(), "model_id", m, 96) && m.length()) {
        agentModel = m;
        saveDeviceToken(deviceToken, agentModel);
      }
    }
  }
  // mantem a escolha do usuario somente se o modelo ainda estiver no catalogo
  if (availableModelCount > 0) {
    bool aindaExiste = false;
    for (int i = 0; i < availableModelCount; i++) {
      if (selectedModel == availableModels[i]) { aindaExiste = true; break; }
    }
    if (!aindaExiste) {
      if (selectedModel != agentModel) {
        selectedModel = agentModel;
        saveSelectedModel(selectedModel);
      }
    }
  } else if (!selectedModel.length()) {
    selectedModel = agentModel;
  }
  int activeModels = jsonExtractInt(p, "active_models", 0);
  bool ran = jsonExtractBool(out.c_str(), "ran", false);
  Serial.printf("[API] config recebida: %d modelo(s) ativo(s), padrao=%s, sync=%s\n",
                activeModels, agentModel.c_str(), ran ? "executada agora" : "em dia");
  backendReady = true;
  lastConfigRefresh = millis();
  return true;
}

bool lastReplyPartial = false;
String lastFinishReason;

String callAgent(const String& message, const String& clientId = "", String customSystem = "", bool useHistory = true, bool saveHistory = true, int maxTokens = 3200, bool longTask = false, const char* rawRequestJson = nullptr, const String& mcpServerId = "", const String& mcpServerName = "") {
  agentBusy = true;
  lastReplyPartial = false;
  lastFinishReason = "";
  waitBgTls();
  if (!backendReady) {
    loadDeviceToken();
    if (!deviceAuth(false) && !deviceAuth(true)) {
      agentBusy = false;
      queueLog("error", "falha ao autenticar o dispositivo no backend");
      return "ERRO: nao foi possivel autenticar o dispositivo no servidor.";
    }
    // tenta a configuracao no maximo 1x por minuto e segue mesmo se falhar
    if (millis() - lastCfgTry > 60000) {
      lastCfgTry = millis();
      if (fetchDeviceConfig()) backendReady = true;
    }
  }
  TlsGuard tlsGuard(30000);
  if (!tlsGuard.locked) {
    agentBusy = false;
    queueLog("error", "ai-router: TLS ocupado");
    return "ERRO: servidor ocupado, tente novamente.";
  }
  const char* sysRaw = nullptr;
  size_t sysRawLen = 0;
  bool sysIsRaw = rawRequestJson && jsonFindRawString(rawRequestJson, "system_prompt", sysRaw, sysRawLen) && sysRawLen > 0;
  String sysBuilt;
  const char* sysPtr = nullptr;
  size_t sysLen = 0;
  if (sysIsRaw) {
    sysPtr = sysRaw;
    sysLen = sysRawLen;
  } else if (customSystem.length()) {
    sysPtr = customSystem.c_str();
    sysLen = customSystem.length();
  } else {
    sysBuilt = buildSystemPrompt();
    sysPtr = sysBuilt.c_str();
    sysLen = sysBuilt.length();
  }
  BodyPlan plan;
  if (!buildAiRouterPlan(plan, message.c_str(), message.length(), clientId.c_str(), clientId.length(),
                         sysPtr, sysLen, sysIsRaw, useHistory, maxTokens, longTask, false,
                         mcpServerId.c_str(), mcpServerId.length(), mcpServerName.c_str(), mcpServerName.length())) {
    releaseString(sysBuilt);
    releaseString(customSystem);
    agentBusy = false;
    queueLog("error", "ai-router: corpo grande demais");
    return "ERRO: mensagem muito grande.";
  }
  String out;
  uint32_t reqTimeout = longTask ? 95000 : 75000;
  int reqAttempts = longTask ? 1 : 4;
  int code = 0;
  bool ok = sbRequestPlan("POST", "/ai-router", &plan, out, code, reqTimeout, reqAttempts);
  if (ok && code == 401) {
    if (deviceAuth(true)) ok = sbRequestPlan("POST", "/ai-router", &plan, out, code, reqTimeout, reqAttempts);
  }
  releaseString(sysBuilt);
  releaseString(customSystem);
  agentBusy = false;
  if (!ok) {
    releaseString(out);
    queueLog("error", "ai-router sem resposta");
    return "ERRO: sem resposta do servidor.";
  }
  bool okField = jsonExtractBool(out.c_str(), "ok", false);
  if (code == 200 && okField) {
    String content;
    jsonExtractString(out.c_str(), "content", content);
    String m;
    if (jsonExtractString(out.c_str(), "model", m) && m.length()) lastUsedModel = m;
    else lastUsedModel = selectedModel;
    lastReplyPartial = jsonExtractBool(out.c_str(), "partial", false);
    jsonExtractString(out.c_str(), "finish_reason", lastFinishReason, 48);
    releaseString(out);
    if (content.length() == 0) content = "(o modelo nao retornou texto; tente novamente)";
    if (saveHistory) histAdd(message, content);
    return content;
  }
  String e;
  if (!jsonExtractString(out.c_str(), "error", e, 240) || !e.length()) e = "falha no servidor";
  releaseString(out);
  queueLog("error", String("ai-router: ") + e.substring(0, 120));
  return String("ERRO: ") + e;
}

class SseForwardStream : public Stream {
public:
  httpd_req_t* req;
  bool saveHist;
  bool clientClosed = false;
  bool sawDone = false;
  bool streamOk = false;
  String histSample;
  String lineBuf;
  size_t bytesForwarded = 0;

  SseForwardStream(httpd_req_t* r, bool sh) : req(r), saveHist(sh) {
    if (saveHist) histSample.reserve(1700);
    lineBuf.reserve(512);
  }
  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }
  void flush() override {}
  size_t write(uint8_t b) override { return write(&b, 1); }

  void handleLine(const String& line) {
    if (!line.startsWith("data:")) return;
    const char* js = line.c_str() + 5;
    while (*js == ' ') js++;
    if (*js != '{') return;
    if (strstr(js, "\"type\":\"reset\"")) {
      histSample = "";
      return;
    }
    if (saveHist && histSample.length() < 1600 && strstr(js, "\"type\":\"delta\"")) {
      String ds;
      if (jsonExtractString(js, "d", ds) && ds.length()) {
        size_t room = 1600 - histSample.length();
        if (ds.length() > room) ds.remove(room);
        histSample += ds;
      }
      return;
    }
    if (strstr(js, "\"type\":\"done\"")) {
      sawDone = true;
      streamOk = jsonExtractBool(js, "ok", false);
      String m;
      if (jsonExtractString(js, "model", m, 96) && m.length()) lastUsedModel = m;
      lastReplyPartial = jsonExtractBool(js, "partial", false);
      jsonExtractString(js, "finish_reason", lastFinishReason, 48);
    }
  }

  size_t write(const uint8_t* buffer, size_t size) override {
    if (!size || clientClosed) return 0;
    if (httpd_resp_send_chunk(req, (const char*)buffer, size) != ESP_OK) {
      clientClosed = true;
      return 0;
    }
    bytesForwarded += size;
    for (size_t i = 0; i < size; i++) {
      char c = (char)buffer[i];
      if (c == '\n') {
        if (lineBuf.length()) {
          handleLine(lineBuf);
          lineBuf = "";
        }
      } else if (c != '\r' && lineBuf.length() < 3072) {
        lineBuf += c;
      }
    }
    return size;
  }
};

// Encaminha a resposta JSON do Supabase em chunks para o navegador sem
// alocar a resposta inteira em um unico String (evita truncamento quando o
// heap do ESP32 esta fragmentado, ex.: /api/mcp com ~25 KB).
class JsonForwardStream : public Stream {
public:
  httpd_req_t* req;
  bool clientClosed = false;
  size_t bytesForwarded = 0;
  char firstChar = 0;
  char lastChar = 0;
  JsonForwardStream(httpd_req_t* r) : req(r) {}
  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }
  void flush() override {}
  size_t write(uint8_t b) override { return write(&b, 1); }
  size_t write(const uint8_t* buffer, size_t size) override {
    if (!size || clientClosed) return 0;
    if (httpd_resp_send_chunk(req, (const char*)buffer, size) != ESP_OK) {
      clientClosed = true;
      return 0;
    }
    bytesForwarded += size;
    for (size_t i = 0; i < size; i++) {
      char c = (char)buffer[i];
      if (c != ' ' && c != '\r' && c != '\n' && c != '\t') {
        if (!firstChar) firstChar = c;
        lastChar = c;
      }
    }
    return size;
  }
};

// Le a resposta SSE do ai-router direto do socket TLS, com suporte a
// Transfer-Encoding: chunked. O HTTPClient::writeToStream() verifica
// connected() antes de drenar o buffer e pode perder o ultimo chunk (deltas
// + done) quando o servidor fecha a conexao logo apos envia-lo, causando
// "conexao interrompida durante a geracao". Aqui sempre drenamos available()
// antes de considerar EOF.
static int pumpSseStream(WiFiClient* c, SseForwardStream& fwd, uint32_t idleMs) {
  if (!c) return -1;
  uint32_t lastData = millis();
  auto waitAvail = [&]() -> int {
    while (true) {
      int av = c->available();
      if (av > 0) { lastData = millis(); return av; }
      if (!c->connected()) {
        if (c->available() > 0) continue;
        return 0;  // EOF
      }
      if (millis() - lastData >= idleMs) return -1;  // timeout
      delay(1);
    }
  };
  auto readByte = [&](uint8_t& b) -> int {
    int av = waitAvail();
    if (av <= 0) return av;
    int r = c->read();
    if (r < 0) return 0;
    b = (uint8_t)r;
    return 1;
  };
  auto readLine = [&](String& out) -> int {
    out = "";
    while (out.length() < 1024) {
      uint8_t b;
      int r = readByte(b);
      if (r <= 0) return r;
      if (b == '\n') return 1;
      if (b != '\r') out += (char)b;
    }
    return 2;
  };
  auto feed = [&](const uint8_t* buf, size_t n) -> bool {
    if (!n) return true;
    return fwd.write(buf, n) == n;
  };
  auto readExactFeed = [&](long n) -> int {
    uint8_t buf[512];
    while (n > 0) {
      int av = c->available();
      if (av <= 0) {
        if (!c->connected()) {
          if (c->available() > 0) continue;
          return 0;
        }
        if (millis() - lastData >= idleMs) return -1;
        delay(1);
        continue;
      }
      int want = av;
      if (want > (int)sizeof(buf)) want = (int)sizeof(buf);
      if (want > n) want = (int)n;
      int got = c->read(buf, want);
      if (got <= 0) {
        if (!c->connected()) return 0;
        delay(1);
        continue;
      }
      lastData = millis();
      if (!feed(buf, got)) return -2;  // cliente fechou
      n -= got;
    }
    return 1;
  };
  auto readExactBytes = [&](uint8_t* dst, size_t n) -> int {
    size_t got = 0;
    while (got < n) {
      int av = c->available();
      if (av <= 0) {
        if (!c->connected()) {
          if (c->available() > 0) continue;
          return 0;
        }
        if (millis() - lastData >= idleMs) return -1;
        delay(1);
        continue;
      }
      int take = av;
      if (take > (int)(n - got)) take = (int)(n - got);
      int r = c->read(dst + got, take);
      if (r <= 0) {
        if (!c->connected()) return 0;
        delay(1);
        continue;
      }
      got += r;
      lastData = millis();
    }
    return 1;
  };

  // Detecta chunked pela primeira linha (tamanho em hex). SSE puro comeca
  // com ':' (padding) ou "data:", nunca com hex isolado.
  String line;
  int r = readLine(line);
  if (r <= 0) return r;
  line.trim();
  String sizePart = line;
  int semi = sizePart.indexOf(';');
  if (semi >= 0) sizePart = sizePart.substring(0, semi);
  sizePart.trim();
  bool chunked = sizePart.length() > 0 && sizePart.length() <= 16;
  if (chunked) {
    for (size_t i = 0; i < sizePart.length(); i++) {
      char ch = sizePart[i];
      if (!((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F'))) {
        chunked = false;
        break;
      }
    }
  }
  if (!chunked) {
    String raw = line + "\n";
    if (!feed((const uint8_t*)raw.c_str(), raw.length())) return -2;
    while (true) {
      int av = c->available();
      if (av > 0) {
        uint8_t buf[512];
        int want = av > (int)sizeof(buf) ? (int)sizeof(buf) : av;
        int got = c->read(buf, want);
        if (got > 0) {
          lastData = millis();
          if (!feed(buf, got)) return -2;
        }
        continue;
      }
      if (!c->connected()) {
        if (c->available() > 0) continue;
        break;
      }
      if (millis() - lastData >= idleMs) return -1;
      delay(1);
    }
    return 1;
  }
  while (true) {
    line.trim();
    if (!line.length()) {
      int rr = readLine(line);
      if (rr <= 0) return rr;
      continue;
    }
    char* endp = nullptr;
    long chunk = strtol(line.c_str(), &endp, 16);
    if (chunk <= 0) {
      // consome trailers ate linha vazia/EOF
      uint32_t t0 = millis();
      while (millis() - t0 < 2000) {
        String tr;
        int rr = readLine(tr);
        if (rr <= 0) break;
        tr.trim();
        if (!tr.length()) break;
      }
      break;
    }
    int rr = readExactFeed(chunk);
    if (rr <= 0) return rr;
    uint8_t crlf[2];
    int r2 = readExactBytes(crlf, 2);
    if (r2 <= 0) return r2;
    rr = readLine(line);
    if (rr <= 0) return rr;
  }
  return 1;
}

esp_err_t streamAgentToHttps(httpd_req_t* req, const String& message, const String& clientId, const char* rawRequestJson, bool useHistory, bool saveHistory, int maxTokens, bool longTask, const String& mcpServerId = "", const String& mcpServerName = "") {
  agentBusy = true;
  lastReplyPartial = false;
  lastFinishReason = "";
  waitBgTls();

  auto sendSseError = [&](const String& errMsg) -> esp_err_t {
    httpd_resp_set_type(req, "text/event-stream; charset=utf-8");
    httpd_resp_set_hdr(req, "Cache-Control", "no-cache, no-transform");
    httpd_resp_set_hdr(req, "X-Accel-Buffering", "no");
    httpd_resp_set_hdr(req, "Connection", "close");
    String s = "data: {\"type\":\"done\",\"ok\":false,\"error\":\"";
    jsonEscapeAppend(s, errMsg);
    s += "\"}\n\n";
    httpd_resp_send_chunk(req, s.c_str(), s.length());
    return httpd_resp_send_chunk(req, NULL, 0);
  };

  if (!backendReady) {
    loadDeviceToken();
    if (!deviceAuth(false) && !deviceAuth(true)) {
      agentBusy = false;
      queueLog("error", "falha ao autenticar o dispositivo no backend");
      return sendSseError("nao foi possivel autenticar o dispositivo no servidor.");
    }
    if (millis() - lastCfgTry > 60000) {
      lastCfgTry = millis();
      if (fetchDeviceConfig()) backendReady = true;
    }
  }

  // O streaming tambem usa TLS de saida: espera/segura o mutex para nao abrir
  // uma segunda conexao mbedTLS enquanto outra chamada (portais, Drive, heartbeat)
  // estiver em andamento. Sem isso o heap cai e a conexao falha com "sem resposta".
  TlsGuard tlsGuard(20000);
  if (!tlsGuard.locked) {
    agentBusy = false;
    queueLog("error", "ai-router stream: TLS ocupado");
    return sendSseError("servidor ocupado, tente novamente.");
  }

  const char* sysRaw = nullptr;
  size_t sysRawLen = 0;
  bool sysIsRaw = rawRequestJson && jsonFindRawString(rawRequestJson, "system_prompt", sysRaw, sysRawLen) && sysRawLen > 0;
  String sysBuilt;
  const char* sysPtr = nullptr;
  size_t sysLen = 0;
  if (sysIsRaw) {
    sysPtr = sysRaw;
    sysLen = sysRawLen;
  } else {
    sysBuilt = buildSystemPrompt();
    sysPtr = sysBuilt.c_str();
    sysLen = sysBuilt.length();
  }
  BodyPlan plan;
  if (!buildAiRouterPlan(plan, message.c_str(), message.length(), clientId.c_str(), clientId.length(),
                         sysPtr, sysLen, sysIsRaw, useHistory, maxTokens, longTask, true,
                         mcpServerId.c_str(), mcpServerId.length(), mcpServerName.c_str(), mcpServerName.length())) {
    releaseString(sysBuilt);
    agentBusy = false;
    queueLog("error", "ai-router stream: corpo grande demais");
    return sendSseError("mensagem muito grande.");
  }

  uint32_t reqTimeout = longTask ? 95000 : 75000;
  uint32_t secTimeout = (reqTimeout / 1000) + 5;

  for (int attempt = 0; attempt < 5; attempt++) {
    uint32_t attemptStart = millis();
    WiFiClientSecure client;
    client.setCACert(SUPABASE_ROOT_CA);
    client.setTimeout(secTimeout);
    client.setHandshakeTimeout(15);
    HTTPClient http;
    http.setTimeout(reqTimeout);
    if (!http.begin(client, String(SB_FUNCTIONS_URL) + "/ai-router")) {
      delay(400);
      continue;
    }
    http.addHeader("Content-Type", "application/json");
    if (deviceToken.length()) http.addHeader("Authorization", String("Bearer ") + deviceToken);

    int code = 0;
    {
      BodyStream stream(&plan);
      code = http.sendRequest("POST", &stream, plan.total);
    }
    if (code == 401 && attempt == 0) {
      http.end();
      deviceToken = "";
      if (deviceAuth(true)) continue;
      releaseString(sysBuilt);
      agentBusy = false;
      return sendSseError("sessao do dispositivo expirada.");
    }
    if (code <= 0) {
      uint32_t spent = millis() - attemptStart;
      Serial.printf("[API] /ai-router stream tentativa %d falhou (code=%d heap=%u max=%u em %us); %s\n",
                    attempt + 1, code, (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMaxAllocHeap(),
                    (unsigned)(spent / 1000), (attempt < 4 && spent <= 12000) ? "tentando de novo" : "sem nova tentativa");
      queueLog("warn", String("ai-router stream tentativa ") + String(attempt + 1) + " falhou: code=" + String(code) +
                        " heap=" + String((unsigned)ESP.getFreeHeap()) + " max=" + String((unsigned)ESP.getMaxAllocHeap()) +
                        " em " + String((unsigned)(spent / 1000)) + "s");
      http.end();
      if (attempt < 4 && spent <= 12000) {
        delay(900);
        waitBgTls();
        continue;
      }
      releaseString(sysBuilt);
      agentBusy = false;
      queueLog("error", "ai-router stream sem resposta (timeout)");
      return sendSseError("sem resposta do servidor.");
    }

    if (code == 200) {
      httpd_resp_set_type(req, "text/event-stream; charset=utf-8");
      httpd_resp_set_hdr(req, "Cache-Control", "no-cache, no-transform");
      httpd_resp_set_hdr(req, "X-Accel-Buffering", "no");
      httpd_resp_set_hdr(req, "Connection", "close");

      SseForwardStream fwd(req, saveHistory);
      int pumpRes = pumpSseStream(http.getStreamPtr(), fwd, reqTimeout);
      http.end();
      agentBusy = false;

      if (fwd.lineBuf.length()) fwd.handleLine(fwd.lineBuf);
      if (!fwd.clientClosed && !fwd.sawDone) {
        queueLog("warn", String("ai-router stream incompleto: pump=") + String(pumpRes) +
                          " bytes=" + String((unsigned)fwd.bytesForwarded) +
                          " hist=" + String((unsigned)fwd.histSample.length()) +
                          " heap=" + String((unsigned)ESP.getFreeHeap()) +
                          " max=" + String((unsigned)ESP.getMaxAllocHeap()));
        String tail = "data: {\"type\":\"done\",";
        if (fwd.histSample.length() > 0) {
          tail += "\"ok\":true,\"partial\":true,\"finish_reason\":\"stream_interrupted\",\"model\":\"";
          jsonEscapeAppend(tail, lastUsedModel.length() ? lastUsedModel : selectedModel);
          tail += "\"}";
          fwd.streamOk = true;
          lastReplyPartial = true;
        } else {
          tail += "\"ok\":false,\"error\":\"conexao interrompida durante a geracao\"}";
        }
        tail += "\n\n";
        httpd_resp_send_chunk(req, tail.c_str(), tail.length());
      }
      if (saveHistory && fwd.streamOk && fwd.histSample.length()) {
        histAdd(message, fwd.histSample);
      }
      if (!fwd.clientClosed) {
        return httpd_resp_send_chunk(req, NULL, 0);
      }
      return ESP_OK;
    }

    String errOut = code > 0 ? http.getString() : "";
    http.end();
    agentBusy = false;
    String errMsg = "sem resposta do servidor.";
    if (errOut.length()) {
      String em;
      if (jsonExtractString(errOut.c_str(), "error", em, 240) && em.length()) errMsg = em;
      else errMsg = String("HTTP ") + code;
    } else if (code > 0) {
      errMsg = String("HTTP ") + code;
    }
    queueLog("error", String("ai-router stream: ") + errMsg.substring(0, 120));
    return sendSseError(errMsg);
  }

  releaseString(sysBuilt);
  agentBusy = false;
  queueLog("error", "ai-router stream sem resposta");
  return sendSseError("sem resposta do servidor.");
}

void sendHeartbeat() {
  if (agentBusy || bgTlsBusy || sbTlsActive || WiFi.status() != WL_CONNECTED) return;
  if (!deviceToken.length()) return;  // a autenticacao acontece no boot ou ao conversar
  lastHeartbeat = millis();
  bgTlsBusy = true;
  String body;
  body.reserve(320 + pendingLogCount * 220);
  body = "{\"uptime\":" + String((millis() - bootMillis) / 1000) +
         ",\"rssi\":" + String(WiFi.RSSI()) +
         ",\"ip\":\"" + WiFi.localIP().toString() +
         "\",\"ssid\":\"" + WiFi.SSID() +
         "\",\"firmware_version\":\"" + fwVersion() +
         "\",\"model\":\"";
  jsonEscapeAppend(body, selectedModel.length() ? selectedModel : agentModel);
  body += "\",\"turns\":" + String(histCount) + ",\"logs\":[";
  for (int i = 0; i < pendingLogCount; i++) {
    String linha = pendingLogs[i];
    int sep = linha.indexOf('|');
    if (i > 0) body += ",";
    body += "{\"level\":\"";
    jsonEscapeAppend(body, sep > 0 ? linha.substring(0, sep) : String("warn"));
    body += "\",\"message\":\"";
    jsonEscapeAppend(body, sep > 0 ? linha.substring(sep + 1) : linha);
    body += "\"}";
  }
  body += "]}";
  String out;
  int code = 0;
  bool ok = sbRequest("POST", "/device-heartbeat", body, out, code, 15000, 2);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/device-heartbeat", body, out, code, 15000, 2);
  bgTlsBusy = false;
  if (ok && code == 200) {
    pendingLogCount = 0;
    Serial.println("[API] heartbeat enviado");
  } else {
    Serial.printf("[API] heartbeat falhou (HTTP %d)\n", code);
  }
}

// ---------------------------------------------------------------------------
// Portal handlers
// ---------------------------------------------------------------------------
void handleRoot() {
  server.sendHeader("Cache-Control", "no-store");
  if (portalActive) {
    server.send_P(200, "text/html; charset=utf-8", PORTAL_HTML);
  } else {
    server.sendHeader("Content-Encoding", "gzip");
    server.sendHeader("Vary", "Accept-Encoding");
    server.send_P(200, "text/html; charset=utf-8", (const char*)AGENT_HTML_GZ, AGENT_HTML_GZ_LEN);
  }
}

void handleConfig() {
  server.sendHeader("Cache-Control", "no-store");
  server.sendHeader("Location", portalActive ? "/" : "/?cfg=1", true);
  server.send(302, "text/plain", "");
}

void handleChat() {
  if (portalActive) {
    sendJson(400, "{\"ok\":false,\"error\":\"agente indisponivel no modo de configuracao\"}");
    return;
  }
  if (!server.hasArg("plain")) {
    sendJson(400, "{\"ok\":false,\"error\":\"corpo vazio\"}");
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, server.arg("plain"))) {
    sendJson(400, "{\"ok\":false,\"error\":\"JSON invalido\"}");
    return;
  }
  String msg = doc["message"] | "";
  msg.trim();
  if (!msg.length()) {
    sendJson(400, "{\"ok\":false,\"error\":\"mensagem vazia\"}");
    return;
  }
  Serial.printf("[AGENTE] pergunta: %s\n", msg.c_str());
  String cid = doc["client_id"] | "";
  String mcpSid = sanitizeMcpServerId(doc["mcp_server_id"] | "");
  String mcpSname = trimUtf8Safe(doc["mcp_server_name"] | "", 120);
  String csys = doc["system_prompt"] | "";
  bool ephemeral = doc["ephemeral"] | false;
  bool longTask = doc["long_task"] | false;
  int maxTok = doc["max_tokens"] | (longTask ? 6400 : 3200);
  if (maxTok < 64) maxTok = 64;
  if (maxTok > 8192) maxTok = 8192;
  doc.clear();
  String reply = callAgent(msg, cid, std::move(csys), !ephemeral, !ephemeral, maxTok, longTask, nullptr, mcpSid, mcpSname);
  bool ok = !reply.startsWith("ERRO:");
  Serial.printf("[AGENTE] resposta (%s): %s\n", ok ? "ok" : "erro", reply.substring(0, 140).c_str());
  JsonDocument r;
  r["ok"] = ok;
  r["partial"] = ok && lastReplyPartial;
  if (ok && lastFinishReason.length()) r["finish_reason"] = lastFinishReason;
  if (ok) r["reply"] = reply; else r["error"] = reply.substring(6);
  reply = "";
  String out;
  serializeJson(r, out);
  r.clear();
  sendJson(200, out);
}

void handleScan() {
  if (!portalActive) {
    sendJson(400, "{\"ok\":false,\"error\":\"scan disponivel apenas no modo de configuracao\"}");
    return;
  }
  int n = WiFi.scanNetworks(false, true);
  JsonDocument doc;
  JsonArray arr = doc["networks"].to<JsonArray>();
  for (int i = 0; i < n; i++) {
    String ssid = WiFi.SSID(i);
    if (ssid.length() == 0) continue;
    bool dup = false;
    for (JsonObject o : arr) {
      if (o["ssid"].as<String>() == ssid) { dup = true; break; }
    }
    if (dup) continue;
    JsonObject o = arr.add<JsonObject>();
    o["ssid"] = ssid;
    o["rssi"] = WiFi.RSSI(i);
    o["enc"] = encToString(WiFi.encryptionType(i));
    o["ch"] = WiFi.channel(i);
  }
  WiFi.scanDelete();
  String out;
  serializeJson(doc, out);
  sendJson(200, out);
}

void handleStatus() { sendJson(200, statusJson()); }

void handleReset() {
  sendJson(200, "{\"ok\":true}");
  delay(300);
  store.clear();
  Serial.println("[WIFI] Credenciais apagadas pelo portal. Reiniciando...");
  ESP.restart();
}

bool parseBool(JsonVariant v, bool def = false) {
  if (v.is<bool>()) return v.as<bool>();
  if (v.is<int>()) return v.as<int>() != 0;
  if (v.is<const char*>()) {
    String s = v.as<String>();
    s.toLowerCase();
    return s == "1" || s == "true" || s == "on" || s == "yes";
  }
  return def;
}

String jstr(JsonObject o, const char* key) {
  if (o[key].is<const char*>()) return String(o[key].as<const char*>());
  return String("");
}

void handleConnect() {
  if (!portalActive) {
    sendJson(400, "{\"ok\":false,\"error\":\"conexao disponivel apenas no modo de configuracao\"}");
    return;
  }
  portalTouched = true;
  if (!server.hasArg("plain")) {
    sendJson(400, "{\"ok\":false,\"error\":\"corpo da requisicao vazio\"}");
    return;
  }
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, server.arg("plain"));
  if (err) {
    sendJson(400, "{\"ok\":false,\"error\":\"JSON invalido\"}");
    return;
  }
  JsonObject o = doc.as<JsonObject>();
  WifiProfile p;
  p.ssid = jstr(o, "ssid");
  p.ssid.trim();
  p.pass = jstr(o, "pass");
  p.security = jstr(o, "security"); if (!p.security.length()) p.security = "auto";
  p.hidden = parseBool(o["hidden"]);
  p.eapMethod = jstr(o, "eapMethod"); if (!p.eapMethod.length()) p.eapMethod = "peap";
  p.identity = jstr(o, "identity");
  p.username = jstr(o, "username");
  p.eapPass = jstr(o, "eapPass");
  p.caCert = jstr(o, "caCert");
  p.clientCert = jstr(o, "clientCert");
  p.clientKey = jstr(o, "clientKey");
  p.staticIp = parseBool(o["staticIp"]);
  p.ip = jstr(o, "ip");
  p.gateway = jstr(o, "gateway");
  p.netmask = jstr(o, "netmask");
  p.dns1 = jstr(o, "dns1");
  p.dns2 = jstr(o, "dns2");
  p.useProxy = parseBool(o["useProxy"]);
  p.proxyHost = jstr(o, "proxyHost");
  p.proxyPort = jstr(o, "proxyPort");
  p.proxyUser = jstr(o, "proxyUser");
  p.proxyPass = jstr(o, "proxyPass");
  p.captive = parseBool(o["captive"]);

  if (p.ssid.length() == 0) {
    sendJson(400, "{\"ok\":false,\"error\":\"SSID vazio\"}");
    return;
  }
  if (p.security != "open" && p.security != "enterprise" && p.pass.length() < 8) {
    sendJson(400, "{\"ok\":false,\"error\":\"a senha precisa ter ao menos 8 caracteres\"}");
    return;
  }

  Serial.printf("[WIFI] Tentando conectar em '%s' (seguranca=%s)\n", p.ssid.c_str(), p.security.c_str());

  // Desliga tentativa anterior sem desligar o radio e aplica compatibilidade 2.4GHz
  WiFi.disconnect(false, true);
  delay(120);
  applyWifiStaCompat();

  if (p.staticIp) {
    IPAddress ip, gw, mask, d1, d2;
    if (!ip.fromString(p.ip) || !gw.fromString(p.gateway) || !mask.fromString(p.netmask)) {
      sendJson(400, "{\"ok\":false,\"error\":\"IP estatico invalido (preencha IP, gateway e mascara)\"}");
      return;
    }
    if (p.dns1.length() && !d1.fromString(p.dns1)) d1 = gw;
    if (p.dns2.length() && !d2.fromString(p.dns2)) d2 = IPAddress(0, 0, 0, 0);
    if (!p.dns1.length()) d1 = gw;
    WiFi.config(ip, gw, mask, d1, d2);
  } else {
    WiFi.config(IPAddress(0, 0, 0, 0), IPAddress(0, 0, 0, 0), IPAddress(0, 0, 0, 0));
  }

  if (p.security == "enterprise") {
    wpa2_auth_method_t method = WPA2_AUTH_PEAP;
    if (p.eapMethod == "ttls") method = WPA2_AUTH_TTLS;
    else if (p.eapMethod == "tls") method = WPA2_AUTH_TLS;
    const char* ca = p.caCert.length() ? p.caCert.c_str() : NULL;
    const char* cc = p.clientCert.length() ? p.clientCert.c_str() : NULL;
    const char* ck = p.clientKey.length() ? p.clientKey.c_str() : NULL;
    WiFi.begin(p.ssid.c_str(), method, p.identity.c_str(), p.username.c_str(), p.eapPass.c_str(), ca, cc, ck, true);
  } else {
    WiFi.begin(p.ssid.c_str(), p.pass.length() ? p.pass.c_str() : NULL);
  }

  uint32_t t0 = millis();
  wl_status_t st = WiFi.status();
  while (millis() - t0 < STA_CONNECT_TIMEOUT_MS) {
    st = WiFi.status();
    if (st == WL_CONNECTED) break;
    if (st == WL_CONNECT_FAILED || st == WL_NO_SSID_AVAIL) {
      // deixa mais alguns instantes para o driver concluir
      delay(1500);
      st = WiFi.status();
      if (st != WL_CONNECTED) break;
    }
    delay(200);
  }

  if (st == WL_CONNECTED) {
    String ip = WiFi.localIP().toString();
    store.save(p);
    profile = p;
    Serial.printf("[WIFI] Conectado! IP=%s RSSI=%d dBm\n", ip.c_str(), WiFi.RSSI());
    JsonDocument r;
    r["ok"] = true;
    r["ip"] = ip;
    r["ssid"] = p.ssid;
    String out; serializeJson(r, out);
    sendJson(200, out);
    switchToSta = true;
    switchAt = millis() + 6500;  // tempo para a pagina exibir o contador de 5 segundos
    return;
  }

  String motivo = "falha ao conectar";
  if (st == WL_NO_SSID_AVAIL) motivo = "rede nao encontrada (SSID incorreto ou fora de alcance)";
  else if (st == WL_CONNECT_FAILED) motivo = "senha ou configuracao rejeitada pela rede";
  else if (st == WL_CONNECTION_LOST) motivo = "conexao perdida";
  Serial.printf("[WIFI] Falha: %s (status=%d)\n", motivo.c_str(), (int)st);
  WiFi.disconnect(false, false);
  JsonDocument r;
  r["ok"] = false;
  r["error"] = motivo;
  String out; serializeJson(r, out);
  sendJson(200, out);
}

void handleNotFound() {
  if (!portalActive) {
    server.send(404, "text/plain; charset=utf-8", "404 - nao encontrado");
    return;
  }
  // Captive portal: qualquer URL desconhecida cai no portal
  server.sendHeader("Location", String("http://") + WiFi.softAPIP().toString() + "/", true);
  server.send(302, "text/plain", "");
}

// ---------------------------------------------------------------------------
// Servidor HTTPS (modo estacao) - biblioteca esp_https_server do SDK
// ---------------------------------------------------------------------------
bool readHttpsBody(httpd_req_t* req, char* buf, size_t maxLen) {
  int total = req->content_len;
  if (total <= 0 || total >= (int)maxLen) return false;
  int got = 0;
  while (got < total) {
    int ret = httpd_req_recv(req, buf + got, total - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) return false;
    got += ret;
  }
  buf[got] = 0;
  return true;
}

esp_err_t sendHttpsJson(httpd_req_t* req, const String& s) {
  httpd_resp_set_type(req, "application/json; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, s.c_str(), s.length());
}

bool refreshDriveFromBackend() {
  if (!deviceToken.length() && !deviceAuth(false)) {
    driveState.lastError = "dispositivo nao autenticado no servidor";
    return false;
  }
  String out;
  int code = 0;
  bool ok = sbRequest("GET", "/drive-status", "", out, code);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("GET", "/drive-status", "", out, code);
  if (!ok) {
    driveState.lastError = "sem resposta do servidor ao consultar o Drive";
    return false;
  }
  if (code == 404) {
    driveState.lastError = "endpoint drive-status ainda nao publicado no servidor (HTTP 404)";
    return false;
  }
  JsonDocument doc;
  if (deserializeJson(doc, out) || code != 200) {
    driveState.lastError = String("erro do servidor ao consultar Drive (HTTP ") + code + ")";
    return false;
  }
  driveState.connected = doc["connected"] | false;
  driveState.account   = doc["account"] | "";
  String fol = doc["folder"] | "";
  if (fol.length()) driveState.folder = fol;
  driveState.quota     = doc["quota"] | "";
  driveState.lastError = "";
  saveDriveState();
  return true;
}

esp_err_t httpsRootHandler(httpd_req_t* req) {
  httpd_resp_set_type(req, "text/html; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Content-Encoding", "gzip");
  httpd_resp_set_hdr(req, "Vary", "Accept-Encoding");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, (const char*)AGENT_HTML_GZ, AGENT_HTML_GZ_LEN);
}

// Deep-link de sessao e link camuflado de grupos WhatsApp (/g/<slug>):
// permite abrir/recarregar https://esp32.canalqb.com.br/<hashdasessao> e redirecionar
// https://esp32.canalqb.com.br/g/<slug> para wa-group-redirect (failover automatico).
esp_err_t httpsSessionDeepLinkHandler(httpd_req_t* req) {
  const char* uri = req->uri;
  if (strncmp(uri, "/api/", 5) == 0 || strcmp(uri, "/api") == 0) {
    httpd_resp_set_status(req, "404 Not Found");
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"rota nao encontrada\"}");
  }
  if (strncmp(uri, "/g/", 3) == 0) {
    const char* s = uri + 3;
    String slug = "";
    while (*s && *s != '?' && *s != '/' && slug.length() < 80) {
      char c = *s++;
      if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
          (c >= '0' && c <= '9') || c == '-' || c == '_') {
        slug += c;
      }
    }
    if (slug.length() >= 2) {
      String loc = String(SB_FUNCTIONS_URL) + "/wa-group-redirect?g=" + slug;
      httpd_resp_set_status(req, "302 Found");
      httpd_resp_set_hdr(req, "Location", loc.c_str());
      httpd_resp_set_hdr(req, "Cache-Control", "no-store");
      httpd_resp_set_hdr(req, "Connection", "close");
      return httpd_resp_send(req, "", 0);
    }
  }
  const char* p = (uri[0] == '/') ? (uri + 1) : uri;
  size_t len = 0;
  bool valid = true;
  while (p[len] && p[len] != '?') {
    char c = p[len];
    bool okChar = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
                  (c >= '0' && c <= '9') || c == '-' || c == '_';
    if (!okChar) { valid = false; break; }
    len++;
    if (len > 128) { valid = false; break; }
  }
  if (valid && len >= 8) {
    return httpsRootHandler(req);
  }
  httpd_resp_set_status(req, "404 Not Found");
  httpd_resp_set_type(req, "text/plain; charset=utf-8");
  return httpd_resp_send(req, "Not Found", HTTPD_RESP_USE_STRLEN);
}

static const char OAUTH_DONE_HTML[] PROGMEM = R"HTML(<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IA no ESP32 - Login Google</title><style>body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f2f6fc;color:#16223d;margin:0;padding:24px;display:flex;min-height:100vh;align-items:center;justify-content:center}.card{background:#fff;border:1px solid #dde5f1;border-radius:16px;padding:24px;max-width:420px;width:100%;box-shadow:0 12px 36px rgba(10,20,40,.12)}.logo{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#2563eb,#0f9d76);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;margin-bottom:12px;font-size:17px}h1{font-size:20px;margin:0 0 8px}p{font-size:14px;line-height:1.55;color:#5d6e8e;margin:0 0 14px}.ok{color:#0b6b52}.err{color:#9b1c2c}.btn{display:inline-block;border:0;border-radius:10px;background:#2563eb;color:#fff;padding:10px 16px;font-size:14px;font-weight:700;cursor:pointer;text-decoration:none;margin:4px 6px 0 0;font-family:inherit}.btn.ghost{background:#eef3fb;color:#1d2c4e;border:1px solid #dde5f1}</style></head><body><div class="card"><div class="logo">Qb</div><h1 id="t">Concluindo conex&atilde;o...</h1><p id="m">Aguarde enquanto o login do Google &eacute; finalizado.</p><div id="acts"></div></div><script>(function(){var q=new URLSearchParams(location.search);var ok=q.get("ok")==="1",err=q.get("err")||"",acc=q.get("account")||"";var payload={type:"drive-oauth",ok:ok,err:err,account:acc,ts:Date.now()};try{localStorage.setItem("qb_oauth_result",JSON.stringify(payload));}catch(e){}try{if(window.BroadcastChannel){var bc=new BroadcastChannel("qb_oauth");bc.postMessage(payload);bc.close();}}catch(e){}try{if(window.opener){window.opener.postMessage(payload,location.origin);}}catch(e){}var t=document.getElementById("t"),m=document.getElementById("m"),a=document.getElementById("acts");if(ok){t.textContent="Login concluido";t.className="ok";m.textContent="Conta Google conectada"+(acc?" ("+acc+")":"")+". Esta janela pode ser fechada; o agente sera atualizado automaticamente.";}else{t.textContent="Autorizacao nao concluida";t.className="err";m.textContent="O Google retornou: "+(err||"cancelado")+". Volte ao agente e tente novamente.";}a.innerHTML='<button type="button" class="btn" onclick="window.close()">Fechar janela</button><a class="btn ghost" href="/">Voltar ao agente</a>';if(ok){fetch("/api/drive",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"check"})}).catch(function(){});}var isPopup=(window.name==="canalqb_oauth"),inFrame=false;try{inFrame=window.self!==window.top;}catch(e){inFrame=true;}if(ok&&!isPopup&&!inFrame){setTimeout(function(){location.replace("/")},900);}else if(!inFrame){setTimeout(function(){try{window.close();}catch(e){}},ok?700:200);}})();</script></body></html>)HTML";

esp_err_t httpsOAuthDoneHandler(httpd_req_t* req) {
  httpd_resp_set_type(req, "text/html; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, OAUTH_DONE_HTML, HTTPD_RESP_USE_STRLEN);
}

esp_err_t httpsAdsTxtHandler(httpd_req_t* req) {
  static const char ADS_TXT[] = "google.com, pub-3614622181047762, DIRECT, f08c47fec0942fa0\n";
  httpd_resp_set_type(req, "text/plain; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "public, max-age=3600");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, ADS_TXT, sizeof(ADS_TXT) - 1);
}

struct LegalPageDef {
  const char* path;
  const uint8_t* data;
  size_t len;
};

static const LegalPageDef LEGAL_PAGES[] = {
  {"/sobre", LEGAL_SOBRE_GZ, LEGAL_SOBRE_GZ_LEN},
  {"/sobre.html", LEGAL_SOBRE_GZ, LEGAL_SOBRE_GZ_LEN},
  {"/contato", LEGAL_CONTATO_GZ, LEGAL_CONTATO_GZ_LEN},
  {"/contato.html", LEGAL_CONTATO_GZ, LEGAL_CONTATO_GZ_LEN},
  {"/privacidade", LEGAL_PRIVACIDADE_GZ, LEGAL_PRIVACIDADE_GZ_LEN},
  {"/privacidade.html", LEGAL_PRIVACIDADE_GZ, LEGAL_PRIVACIDADE_GZ_LEN},
  {"/cookies", LEGAL_COOKIES_GZ, LEGAL_COOKIES_GZ_LEN},
  {"/cookies.html", LEGAL_COOKIES_GZ, LEGAL_COOKIES_GZ_LEN},
  {"/termos", LEGAL_TERMOS_GZ, LEGAL_TERMOS_GZ_LEN},
  {"/termos.html", LEGAL_TERMOS_GZ, LEGAL_TERMOS_GZ_LEN},
  {"/disclaimer", LEGAL_DISCLAIMER_GZ, LEGAL_DISCLAIMER_GZ_LEN},
  {"/disclaimer.html", LEGAL_DISCLAIMER_GZ, LEGAL_DISCLAIMER_GZ_LEN},
};

static const LegalPageDef* legalFindPage(const char* uri) {
  if (!uri) return nullptr;
  const char* q = strchr(uri, '?');
  size_t len = q ? (size_t)(q - uri) : strlen(uri);
  for (size_t i = 0; i < sizeof(LEGAL_PAGES) / sizeof(LEGAL_PAGES[0]); i++) {
    const char* p = LEGAL_PAGES[i].path;
    if (strlen(p) == len && strncmp(p, uri, len) == 0) return &LEGAL_PAGES[i];
  }
  return nullptr;
}

esp_err_t httpsLegalHandler(httpd_req_t* req) {
  const LegalPageDef* pg = legalFindPage(req->uri);
  if (!pg) return httpd_resp_send_err(req, HTTPD_404_NOT_FOUND, "404 - pagina nao encontrada");
  httpd_resp_set_type(req, "text/html; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "public, max-age=600");
  httpd_resp_set_hdr(req, "Content-Encoding", "gzip");
  httpd_resp_set_hdr(req, "Vary", "Accept-Encoding");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, (const char*)pg->data, pg->len);
}

esp_err_t httpsStaticHandler(httpd_req_t* req) {
  const char* uri = req->uri;
  const char* ct = "text/plain; charset=utf-8";
  const char* body = LEGAL_ROBOTS_TXT;
  if (strncmp(uri, "/sitemap.xml", 12) == 0) {
    ct = "application/xml; charset=utf-8";
    body = LEGAL_SITEMAP_XML;
  } else if (strncmp(uri, "/favicon.svg", 12) == 0) {
    ct = "image/svg+xml";
    body = LEGAL_FAVICON_SVG;
  }
  httpd_resp_set_type(req, ct);
  httpd_resp_set_hdr(req, "Cache-Control", "public, max-age=3600");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, body, HTTPD_RESP_USE_STRLEN);
}

// Proxy opcional para usar https://esp32.canalqb.com.br/oauth-callback como
// redirect_uri do Google (GOOGLE_REDIRECT_URI no Supabase), mantendo o
// callback real no Supabase sem expor o dominio supabase.co na URL de retorno.
esp_err_t httpsOAuthCallbackHandler(httpd_req_t* req) {
  String loc = String(SB_FUNCTIONS_URL) + "/drive-oauth-callback";
  const char* q = strchr(req->uri, '?');
  if (q) loc += q;
  httpd_resp_set_status(req, "302 Found");
  httpd_resp_set_hdr(req, "Location", loc.c_str());
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, "", 0);
}

// Callback OAuth dos servidores MCP usando o proprio ESP32:
// https://esp32.canalqb.com.br/mcp/oauth/callback -> Supabase /mcp/oauth/callback.
// Preserva somente a query string (code/state/error/iss) e nunca registra o conteudo.
esp_err_t httpsMcpOAuthCallbackHandler(httpd_req_t* req) {
  String loc = String(SB_FUNCTIONS_URL) + "/mcp/oauth/callback";
  const char* q = strchr(req->uri, '?');
  if (q) loc += q;
  httpd_resp_set_status(req, "302 Found");
  httpd_resp_set_hdr(req, "Location", loc.c_str());
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, "", 0);
}

void handleLegal() {
  const LegalPageDef* pg = legalFindPage(server.uri().c_str());
  if (!pg) { handleNotFound(); return; }
  server.sendHeader("Cache-Control", "public, max-age=600");
  server.sendHeader("Content-Encoding", "gzip");
  server.sendHeader("Vary", "Accept-Encoding");
  server.send_P(200, "text/html; charset=utf-8", (const char*)pg->data, pg->len);
}

void handleStatic() {
  String uri = server.uri();
  server.sendHeader("Cache-Control", "public, max-age=3600");
  if (uri == "/sitemap.xml") {
    server.send_P(200, "application/xml; charset=utf-8", LEGAL_SITEMAP_XML);
  } else if (uri == "/favicon.svg") {
    server.send_P(200, "image/svg+xml", LEGAL_FAVICON_SVG);
  } else {
    server.send_P(200, "text/plain; charset=utf-8", LEGAL_ROBOTS_TXT);
  }
}

esp_err_t httpsConfigHandler(httpd_req_t* req) {
  httpd_resp_set_status(req, "302 Found");
  httpd_resp_set_hdr(req, "Location", "/?cfg=1");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, "", 0);
}

esp_err_t httpsPrefsGetHandler(httpd_req_t* req) {
  return sendHttpsJson(req, prefsJson());
}

esp_err_t httpsPrefsPostHandler(httpd_req_t* req) {
  static char pbuf[4096];
  if (!readHttpsBody(req, pbuf, sizeof(pbuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  JsonDocument doc;
  if (deserializeJson(doc, pbuf)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"JSON invalido\"}");
  }
  if (doc["lang"].is<const char*>())     userPrefs.lang    = doc["lang"].as<String>();
  if (doc["enter"].is<const char*>())    userPrefs.enter   = doc["enter"].as<String>();
  if (doc["v_canal"].is<const char*>())  userPrefs.vCanal  = doc["v_canal"].as<String>().substring(0, 80);
  if (doc["v_pag"].is<const char*>())    userPrefs.vPag    = doc["v_pag"].as<String>().substring(0, 80);
  if (doc["v_dom"].is<const char*>())    userPrefs.vDom    = doc["v_dom"].as<String>().substring(0, 140);
  if (doc["v_nicho"].is<const char*>())  userPrefs.vNicho  = doc["v_nicho"].as<String>().substring(0, 200);
  if (doc["v_yt"].is<const char*>())     userPrefs.vYt     = doc["v_yt"].as<String>().substring(0, 160);
  if (doc["v_extra"].is<const char*>())  userPrefs.vExtra  = doc["v_extra"].as<String>().substring(0, 600);
  if (doc["theme"].is<const char*>())    userPrefs.theme   = doc["theme"].as<String>();
  if (doc["accent"].is<const char*>())   userPrefs.accent  = doc["accent"].as<String>().substring(0, 16);
  if (doc["bg"].is<const char*>())       userPrefs.bg      = doc["bg"].as<String>().substring(0, 16);
  if (doc["fg"].is<const char*>())       userPrefs.fg      = doc["fg"].as<String>().substring(0, 16);
  if (doc["font"].is<int>()) {
    int f = doc["font"].as<int>();
    if (f >= 12 && f <= 20) userPrefs.font = f;
  }
  if (doc["rm"].is<bool>())              userPrefs.rm      = doc["rm"].as<bool>();
  if (doc["notif"].is<bool>())           userPrefs.notif   = doc["notif"].as<bool>();
  if (doc["sound"].is<bool>())           userPrefs.sound   = doc["sound"].as<bool>();
  if (doc["tone"].is<const char*>())     userPrefs.tone    = doc["tone"].as<String>();
  if (doc["emoji"].is<const char*>())    userPrefs.emoji   = doc["emoji"].as<String>();
  if (doc["instr"].is<const char*>())    userPrefs.instr   = doc["instr"].as<String>().substring(0, 600);
  if (doc["ext_url"].is<const char*>())  userPrefs.extUrl  = doc["ext_url"].as<String>().substring(0, 160);
  if (doc["ext_mode"].is<const char*>()) userPrefs.extMode = doc["ext_mode"].as<String>().substring(0, 32);
  if (doc["cf_name"].is<const char*>())  userPrefs.cfName  = doc["cf_name"].as<String>().substring(0, 80);
  if (doc["cf_id"].is<const char*>())    userPrefs.cfId    = doc["cf_id"].as<String>().substring(0, 80);
  if (doc["cf_acc"].is<const char*>())   userPrefs.cfAcc   = doc["cf_acc"].as<String>().substring(0, 80);
  if (doc["cf_zone"].is<const char*>())  userPrefs.cfZone  = doc["cf_zone"].as<String>().substring(0, 80);
  if (doc["cf_notls"].is<bool>())        userPrefs.cfNoTls = doc["cf_notls"].as<bool>();
  saveUserPrefs();
  return sendHttpsJson(req, prefsJson());
}

esp_err_t httpsTokenPostHandler(httpd_req_t* req) {
  static char tbuf[1024];
  if (!readHttpsBody(req, tbuf, sizeof(tbuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  JsonDocument doc;
  if (deserializeJson(doc, tbuf)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"JSON invalido\"}");
  }
  String act = doc["action"] | "";
  if (act == "add") {
    if (tokenCount >= MAX_TOKENS) {
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"limite de 8 itens na NVS local\"}");
    }
    String nm = doc["name"] | ""; nm.trim();
    String lk = doc["link"] | ""; lk.trim();
    String vl = doc["value"] | ""; vl.trim();
    if (!nm.length() || !vl.length()) {
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"nome e valor sao obrigatorios\"}");
    }
    tokenItems[tokenCount].name  = nm.substring(0, 60);
    tokenItems[tokenCount].link  = lk.substring(0, 160);
    tokenItems[tokenCount].value = vl.substring(0, 200);
    tokenCount++;
    saveTokens();
  } else if (act == "del") {
    int idx = doc["index"] | -1;
    if (idx >= 0 && idx < tokenCount) {
      for (int i = idx; i < tokenCount - 1; i++) tokenItems[i] = tokenItems[i + 1];
      tokenCount--;
      saveTokens();
    }
  } else {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"acao invalida\"}");
  }
  JsonDocument r;
  r["ok"] = true;
  appendTokensJson(r["tokens"].to<JsonArray>());
  String out;
  serializeJson(r, out);
  return sendHttpsJson(req, out);
}

esp_err_t httpsDriveGetHandler(httpd_req_t* req) {
  JsonDocument doc;
  JsonObject d = doc["drive"].to<JsonObject>();
  d["connected"] = driveState.connected;
  d["skip"]      = driveState.skip;
  d["account"]   = driveState.account;
  d["folder"]    = driveState.folder;
  d["quota"]     = driveState.quota;
  d["error"]     = driveState.lastError;
  JsonObject s = doc["status"].to<JsonObject>();
  s["ssid"] = WiFi.SSID();
  s["ip"]   = WiFi.localIP().toString();
  s["fw"]   = fwVersion();
  s["backend"] = backendReady ? "ready" : "offline";
  String out;
  serializeJson(doc, out);
  return sendHttpsJson(req, out);
}

esp_err_t httpsDrivePostHandler(httpd_req_t* req) {
  static char dbuf[8192];
  if (!readHttpsBody(req, dbuf, sizeof(dbuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String act, cidAct;
  jsonExtractString(dbuf, "action", act, 32);
  jsonExtractString(dbuf, "client_id", cidAct, 96);
  if (act == "start") {
    String retUrl;
    jsonExtractString(dbuf, "return_url", retUrl, 220);
    if (!retUrl.length()) retUrl = String("https://") + WiFi.localIP().toString() + "/oauth-done";
    String sreq = "{\"return_url\":\"";
    jsonEscapeAppend(sreq, retUrl);
    sreq += "\",\"client_id\":\"";
    jsonEscapeAppend(sreq, cidAct.length() ? cidAct : String("default"));
    sreq += "\"}";
    String out; int code = 0;
    waitBgTls();
    bool ok = sbRequest("POST", "/drive-oauth-start", sreq, out, code, 15000, 4);
    if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/drive-oauth-start", sreq, out, code, 15000, 4);
    if (ok && (code >= 500 || out.length() == 0)) {
      delay(700);
      waitBgTls();
      ok = sbRequest("POST", "/drive-oauth-start", sreq, out, code, 15000, 4);
      if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/drive-oauth-start", sreq, out, code, 15000, 4);
    }
    if (!ok) {
      queueLog("warn", String("drive-oauth-start sem resposta: ") + sbLastFail + " code=" + String(code) + " heap=" + String((unsigned)ESP.getFreeHeap()) + " max=" + String((unsigned)ESP.getMaxAllocHeap()));
      return sendHttpsJson(req, sbFailJson("sem resposta do servidor", code));
    }
    return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
  }
  if (act == "check" || act == "setup_folder" || act == "save_config" || act == "save_cloudflare" || act == "disconnect") {
    String sout; int code = 0;
    uint32_t driveTo = 25000;
    int driveAtt = 3;
    if (act == "check") {
      bool withCfg = jsonExtractBool(dbuf, "with_config", true);
      if (!withCfg) { driveTo = 10000; driveAtt = 1; }  // keepalive leve: nao segura o TLS por muito tempo
      else { driveTo = 20000; driveAtt = 2; }
    }
    waitBgTls();
    bool ok = sbRequest("POST", "/drive-status", String(dbuf), sout, code, driveTo, driveAtt);
    if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/drive-status", String(dbuf), sout, code, driveTo, driveAtt);
    if (!ok) {
      queueLog("warn", String("drive-status sem resposta: ") + sbLastFail + " code=" + String(code) + " heap=" + String((unsigned)ESP.getFreeHeap()) + " max=" + String((unsigned)ESP.getMaxAllocHeap()));
      return sendHttpsJson(req, sbFailJson("sem resposta do servidor", code));
    }
    if (cidAct.length()) {
      if (act == "disconnect") adminCacheSet(cidAct, false);
      else if (sout.indexOf("\"is_admin\":true") >= 0 || sout.indexOf("\"is_admin\": true") >= 0) adminCacheSet(cidAct, true);
      else if (sout.indexOf("\"is_admin\":false") >= 0 || sout.indexOf("\"is_admin\": false") >= 0) adminCacheSet(cidAct, false);
    }
    return sendHttpsJson(req, sout.length() ? sout : "{\"ok\":false,\"error\":\"resposta vazia\"}");
  }
  return sendHttpsJson(req, "{\"ok\":false,\"error\":\"acao invalida\"}");
}

esp_err_t httpsKeysGetHandler(httpd_req_t* req) {
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado\"}");
  }
  String out; int code = 0;
  bool ok = sbRequest("GET", "/device-keys", "", out, code);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("GET", "/device-keys", "", out, code);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

esp_err_t httpsKeysPostHandler(httpd_req_t* req) {
  static char kbuf[1024];
  if (!readHttpsBody(req, kbuf, sizeof(kbuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado\"}");
  }
  String out; int code = 0;
  bool ok = sbRequest("POST", "/device-keys", String(kbuf), out, code);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/device-keys", String(kbuf), out, code);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// Buffer compartilhado pelos proxies JSON de configuracao no servidor
// (httpd do ESP-IDF processa um handler por vez; economiza 4 KB de RAM).
static char sbProxyBuf[4096];

// Envia o corpo em streaming ao Supabase e encaminha a resposta JSON em chunks
// direto para o navegador, sem alocar a resposta inteira nem o corpo grande.
static esp_err_t sbPostStreamToHttpd(httpd_req_t* req, const String& path, HttpdBodyStream& bodyStream, uint32_t timeoutMs, int maxAttempts) {
  if (!sbTlsMutex) sbTlsMutex = xSemaphoreCreateRecursiveMutex();
  if (sbTlsMutex && xSemaphoreTakeRecursive(sbTlsMutex, pdMS_TO_TICKS(30000)) != pdTRUE) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"servidor ocupado, tente novamente\"}");
  }
  sbTlsActive = sbTlsActive + 1;
  bool authRetried = false;
  bool sent = false;
  int lastCode = 0;
  for (int attempt = 0; attempt < maxAttempts && !sent; attempt++) {
    if (!bodyStream.canRetry()) break;
    bodyStream.reset();
    waitTlsHeap(24000, 2500);
    WiFiClientSecure client;
    client.setCACert(SUPABASE_ROOT_CA);
    uint32_t secTimeout = (timeoutMs / 1000) + 5;
    client.setTimeout(secTimeout);
    client.setHandshakeTimeout(15);
    HTTPClient http;
    http.setTimeout(timeoutMs);
    if (!http.begin(client, String(SB_FUNCTIONS_URL) + path)) {
      sbLastFail = "begin"; sbLastCode = 0;
      sbLastHeap = ESP.getFreeHeap(); sbLastMaxAlloc = ESP.getMaxAllocHeap();
      delay(400);
      continue;
    }
    http.addHeader("Content-Type", "application/json");
    if (deviceToken.length()) http.addHeader("Authorization", String("Bearer ") + deviceToken);
    uint32_t t0 = millis();
    int code = http.sendRequest("POST", &bodyStream, bodyStream.totalLen);
    lastCode = code;
    if (code == 401 && !authRetried) {
      authRetried = true;
      http.end();
      if (deviceAuth(true)) { attempt--; continue; }
      break;
    }
    if (code <= 0) {
      uint32_t spent = millis() - t0;
      sbLastFail = "http"; sbLastCode = code;
      sbLastHeap = ESP.getFreeHeap(); sbLastMaxAlloc = ESP.getMaxAllocHeap();
      http.end();
      Serial.printf("[API] %s falhou (code=%d heap=%u max=%u em %us); %s\n",
                    path.c_str(), code, (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMaxAllocHeap(),
                    (unsigned)(spent / 1000), (spent <= 12000 && bodyStream.canRetry()) ? "tentando de novo" : "sem nova tentativa");
      if (spent > 12000 || !bodyStream.canRetry()) break;
      delay(500);
      continue;
    }
    if (code == 200) {
      httpd_resp_set_status(req, "200 OK");
      httpd_resp_set_type(req, "application/json; charset=utf-8");
      httpd_resp_set_hdr(req, "Cache-Control", "no-store");
      httpd_resp_set_hdr(req, "Connection", "close");
      JsonForwardStream fwd(req);
      int wr = http.writeToStream(&fwd);
      http.end();
      if (fwd.bytesForwarded == 0) {
        const char* fallback = "{\"ok\":false,\"error\":\"resposta vazia do servidor\"}";
        httpd_resp_send_chunk(req, fallback, strlen(fallback));
      } else if (wr < 0 || (fwd.firstChar != '{' && fwd.firstChar != '[') ||
                 (fwd.firstChar == '{' && fwd.lastChar != '}') ||
                 (fwd.firstChar == '[' && fwd.lastChar != ']')) {
        queueLog("warn", String("sessions stream incompleto: ") + String((unsigned)fwd.bytesForwarded) + " bytes wr=" + String(wr));
      }
      if (!fwd.clientClosed) httpd_resp_send_chunk(req, NULL, 0);
      sent = true;
      break;
    }
    String out = http.getString();
    http.end();
    if (code == 404 && out.indexOf("\"ok\"") < 0) {
      out = "{\"ok\":false,\"error\":\"endpoint ainda nao publicado no servidor (HTTP 404)\"}";
    }
    sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
    sent = true;
    break;
  }
  sbTlsActive = sbTlsActive - 1;
  if (sbTlsMutex) xSemaphoreGiveRecursive(sbTlsMutex);
  if (!sent) {
    queueLog("warn", String("drive-sessions sem resposta: ") + (sbLastFail.length() ? sbLastFail : String("http")) +
             " code=" + String(lastCode) + " heap=" + String((unsigned)ESP.getFreeHeap()) +
             " max=" + String((unsigned)ESP.getMaxAllocHeap()));
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  }
  return ESP_OK;
}

esp_err_t httpsSessionsPostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total >= 24576) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado\"}");
  }
  size_t preLen = (size_t)total;
  if (preLen > 512) preLen = 512;
  size_t got = 0;
  while (got < preLen) {
    int ret = httpd_req_recv(req, sbProxyBuf + got, preLen - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
    got += (size_t)ret;
  }
  sbProxyBuf[got] = 0;
  String act;
  jsonExtractString(sbProxyBuf, "action", act, 32);
  bool isImport = (act == "project_import_base44");
  HttpdBodyStream body(req, sbProxyBuf, got, (size_t)total);
  return sbPostStreamToHttpd(req, "/drive-sessions", body, 65000, isImport ? 1 : 3);
}

// Portais e credenciais compartilhadas (Edge Function portal-credentials).
// A senha fica criptografada no banco e nunca trafega de volta para o navegador.
esp_err_t httpsPortalsPostHandler(httpd_req_t* req) {
  if (!readHttpsBody(req, sbProxyBuf, sizeof(sbProxyBuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String out; int code = 0;
  String act;
  jsonExtractString(sbProxyBuf, "action", act, 32);
  // A listagem de portais e leve; nao pode segurar o TLS por 65s x 4 e travar o chat.
  uint32_t ptTo = (act == "list") ? 15000 : 65000;
  int ptAtt = (act == "list") ? 2 : 4;
  bool ok = sbRequest("POST", "/portal-credentials", String(sbProxyBuf), out, code, ptTo, ptAtt);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/portal-credentials", String(sbProxyBuf), out, code, ptTo, ptAtt);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  if (code == 404 && out.indexOf("\"ok\"") < 0) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"endpoint portal-credentials ainda nao publicado no servidor (HTTP 404)\"}");
  }
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// Player/Streams: consulta de streams (portal, internet, link direto ou importado)
// pelo ESP32 e pelo Edge Player. Proxy autenticado em /media-stream e /portal-credentials.
static String kbUrlDecode(const String& s);
static bool streamUrlAllowed(const String& u) {
  String low = u;
  low.toLowerCase();
  if (low.indexOf("javascript:") >= 0 || low.indexOf("file:") >= 0) return false;
  return low.startsWith("http://") || low.startsWith("https://") || low.startsWith("drive:") || low.startsWith("stream:") || low.startsWith("portal:");
}

static bool streamResolveRemote(const String& payload, String& out, int& code, uint32_t timeoutMs, int maxAttempts) {
  bool ok = sbRequest("POST", "/media-stream", payload, out, code, timeoutMs, maxAttempts);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/media-stream", payload, out, code, timeoutMs, maxAttempts);
  return ok;
}

esp_err_t httpsStreamGetHandler(httpd_req_t* req) {
  String action = "list", id = "", url = "", ref = "", fmt = "";
  bool play = false, redirect = false;
  char q[1536];
  if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
    char v[1024];
    if (httpd_query_key_value(q, "action", v, sizeof(v)) == ESP_OK) action = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "id", v, sizeof(v)) == ESP_OK) id = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "url", v, sizeof(v)) == ESP_OK) url = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "ref", v, sizeof(v)) == ESP_OK) ref = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "portal", v, sizeof(v)) == ESP_OK) ref = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "portal_id", v, sizeof(v)) == ESP_OK) ref = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "format", v, sizeof(v)) == ESP_OK) fmt = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "play", v, sizeof(v)) == ESP_OK) play = (String(v) == "1" || String(v) == "true");
    if (httpd_query_key_value(q, "redirect", v, sizeof(v)) == ESP_OK) redirect = (String(v) == "1" || String(v) == "true");
  }
  action.trim();
  action.toLowerCase();
  if (action == "info" || action == "help") {
    String out = "{\"ok\":true,\"service\":\"esp32-stream\",\"endpoints\":{";
    out += "\"list\":\"/api/stream?action=list\",";
    out += "\"play\":\"/api/stream?id=ID&play=1\",";
    out += "\"url\":\"/api/stream?url=URL&play=1\",";
    out += "\"redirect\":\"/api/stream?id=ID&redirect=1\",";
    out += "\"portal\":\"/api/stream?action=portal&portal_id=ID\",";
    out += "\"post\":\"/api/stream (action=list|register|resolve|delete|import|portal_video)\"";
    out += "},\"media_stream\":\"/media-stream\",\"portal_credentials\":\"/portal-credentials\"}";
    return sendHttpsJson(req, out);
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String out;
  int code = 0;
  if (action == "portal" || action == "portal_video" || action == "portal_stream") {
    String pid = id.length() ? id : ref;
    if (!pid.length()) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"informe portal_id\"}");
    String payload = "{\"action\":\"stream\",\"portal_id\":\"";
    jsonEscapeAppend(payload, pid);
    payload += "\"";
    if (url.length()) {
      payload += ",\"path\":\"";
      jsonEscapeAppend(payload, url);
      payload += "\"";
    }
    payload += "}";
    bool ok = sbRequest("POST", "/portal-credentials", payload, out, code, 65000, 3);
    if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/portal-credentials", payload, out, code, 65000, 3);
    if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
    return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
  }
  if (action == "list" && !id.length() && !url.length() && !ref.length()) {
    bool ok = streamResolveRemote("{\"action\":\"list\"}", out, code, 20000, 2);
    if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
    if (code == 404 && out.indexOf("\"ok\"") < 0) {
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"endpoint media-stream ainda nao publicado no servidor (HTTP 404)\"}");
    }
    return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
  }
  String targetRef = id.length() ? id : (ref.length() ? ref : url);
  if (!targetRef.length()) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"informe id, url, ref ou action=list\"}");
  }
  if (targetRef.length() > 900) targetRef = targetRef.substring(0, 900);
  String payload = "{\"action\":\"resolve\",\"ref\":\"";
  jsonEscapeAppend(payload, targetRef);
  payload += "\"}";
  bool ok = streamResolveRemote(payload, out, code, 20000, 2);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  if (code >= 400) return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"stream nao encontrado\"}");
  if ((play || redirect) && fmt != "json") {
    JsonDocument doc;
    if (!deserializeJson(doc, out)) {
      String mode = doc["mode"] | "";
      String direct = doc["direct_url"] | "";
      String openUrl = doc["open_url"] | "";
      bool drm = doc["drm"] | false;
      String loc = "";
      if (!drm && mode != "portal_browser" && mode != "embed" && direct.length() && streamUrlAllowed(direct)) {
        loc = direct;
      } else if (drm && openUrl.length() && streamUrlAllowed(openUrl)) {
        loc = openUrl;
      }
      if (loc.length()) {
        httpd_resp_set_status(req, "302 Found");
        httpd_resp_set_hdr(req, "Location", loc.c_str());
        httpd_resp_set_hdr(req, "Cache-Control", "no-store");
        httpd_resp_set_hdr(req, "Connection", "close");
        return httpd_resp_send(req, "", 0);
      }
    }
  }
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

esp_err_t httpsStreamPostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total >= 24576) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  char* sbuf = (char*)malloc((size_t)total + 1);
  if (!sbuf) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"memoria insuficiente\"}");
  int got = 0;
  while (got < total) {
    int ret = httpd_req_recv(req, sbuf + got, total - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) {
      free(sbuf);
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
    }
    got += ret;
  }
  sbuf[got] = 0;
  if (!deviceToken.length() && !deviceAuth(false)) {
    free(sbuf);
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String act;
  jsonExtractString(sbuf, "action", act, 32);
  act.trim();
  act.toLowerCase();
  String path = "/media-stream";
  String payload(sbuf);
  if (act == "portal_video" || act == "portal_stream" || act == "video") {
    path = "/portal-credentials";
    JsonDocument doc;
    if (!deserializeJson(doc, sbuf)) {
      doc["action"] = "stream";
      payload = "";
      serializeJson(doc, payload);
    }
    act = "portal_stream";
  }
  uint32_t timeoutMs = (act == "import") ? 90000 : ((act == "list" || act == "resolve") ? 20000 : 65000);
  int maxAttempts = (act == "import") ? 1 : ((act == "list" || act == "resolve") ? 2 : 3);
  TlsGuard tlsGuard(30000);
  if (!tlsGuard.locked) {
    free(sbuf);
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"servidor ocupado, tente novamente\"}");
  }
  String out;
  int code = 0;
  bool ok = sbRequestRaw("POST", path, payload.c_str(), payload.length(), out, code, timeoutMs, maxAttempts);
  if (ok && code == 401 && deviceAuth(true)) {
    ok = sbRequestRaw("POST", path, payload.c_str(), payload.length(), out, code, timeoutMs, maxAttempts);
  }
  free(sbuf);
  if (!ok) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  }
  if (code == 404 && out.indexOf("\"ok\"") < 0) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"endpoint ainda nao publicado no servidor (HTTP 404)\"}");
  }
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// Integracao WhatsApp Business Cloud API (Edge Function whatsapp-config).
// Tokens da Meta ficam cifrados no Supabase; nunca na flash/NVS do ESP32.
// Suporta payloads pequenos (<4 KB) em buffer e uploads de imagem (ate 1 MB) em streaming.
esp_err_t httpsWhatsappPostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total > 1048576) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido ou imagem maior que 1 MB\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  if (total >= (int)sizeof(sbProxyBuf)) {
    size_t preLen = 512;
    size_t got = 0;
    while (got < preLen) {
      int ret = httpd_req_recv(req, sbProxyBuf + got, preLen - got);
      if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
      if (ret <= 0) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"falha ao ler imagem\"}");
      got += (size_t)ret;
    }
    sbProxyBuf[got] = 0;
    HttpdBodyStream body(req, sbProxyBuf, got, (size_t)total);
    return sbPostStreamToHttpd(req, "/whatsapp-config", body, 65000, 1);
  }
  if (!readHttpsBody(req, sbProxyBuf, sizeof(sbProxyBuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  String out; int code = 0;
  bool ok = sbRequest("POST", "/whatsapp-config", String(sbProxyBuf), out, code);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/whatsapp-config", String(sbProxyBuf), out, code);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  if (code == 404 && out.indexOf("\"ok\"") < 0) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"endpoint whatsapp-config ainda nao publicado no servidor (HTTP 404)\"}");
  }
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// Integracao Meta Graph API: Facebook Pages + Instagram Business (Edge Function meta-social).
esp_err_t httpsMetaSocialPostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total > 1048576) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido ou maior que 1 MB\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  if (total >= (int)sizeof(sbProxyBuf)) {
    size_t preLen = 512;
    size_t got = 0;
    while (got < preLen) {
      int ret = httpd_req_recv(req, sbProxyBuf + got, preLen - got);
      if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
      if (ret <= 0) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"falha ao ler corpo\"}");
      got += (size_t)ret;
    }
    sbProxyBuf[got] = 0;
    HttpdBodyStream body(req, sbProxyBuf, got, (size_t)total);
    return sbPostStreamToHttpd(req, "/meta-social", body, 65000, 1);
  }
  if (!readHttpsBody(req, sbProxyBuf, sizeof(sbProxyBuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  String out; int code = 0;
  bool ok = sbRequest("POST", "/meta-social", String(sbProxyBuf), out, code, 65000, 2);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/meta-social", String(sbProxyBuf), out, code, 65000, 2);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// MCP (Model Context Protocol): gerenciamento e execucao de ferramentas remotas.
// Configuracao e segredos ficam cifrados no Google Drive do usuario (Edge Function mcp).
esp_err_t httpsMcpPostHandler(httpd_req_t* req) {
  if (!readHttpsBody(req, sbProxyBuf, sizeof(sbProxyBuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido ou muito grande (limite 4 KB)\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String action;
  jsonExtractString(sbProxyBuf, "action", action);
  bool isExec = action == "execute";
  uint32_t timeoutMs = isExec ? 90000 : 65000;
  int maxAttempts = isExec ? 1 : 3;
  TlsGuard tlsGuard(30000);
  if (!tlsGuard.locked) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"servidor ocupado, tente novamente\"}");
  }
  bool done = false;
  bool authRetried = false;
  int lastCode = 0;
  esp_err_t result = ESP_OK;
  for (int attempt = 0; attempt < maxAttempts && !done; attempt++) {
    waitTlsHeap(24000, 2500);
    WiFiClientSecure client;
    client.setCACert(SUPABASE_ROOT_CA);
    uint32_t secTimeout = (timeoutMs / 1000) + 5;
    client.setTimeout(secTimeout);
    client.setHandshakeTimeout(15);
    HTTPClient http;
    http.setTimeout(timeoutMs);
    if (!http.begin(client, String(SB_FUNCTIONS_URL) + "/mcp")) {
      delay(400);
      continue;
    }
    http.addHeader("Content-Type", "application/json");
    if (deviceToken.length()) http.addHeader("Authorization", String("Bearer ") + deviceToken);
    uint32_t attemptStart = millis();
    int code = http.POST((uint8_t*)sbProxyBuf, strlen(sbProxyBuf));
    lastCode = code;
    if (code == 401 && !authRetried) {
      authRetried = true;
      http.end();
      if (deviceAuth(true)) {
        attempt--;
        continue;
      }
      break;
    }
    if (code <= 0) {
      http.end();
      if ((millis() - attemptStart) > 12000) break;
      delay(600);
      continue;
    }
    if (code == 200) {
      httpd_resp_set_status(req, "200 OK");
      httpd_resp_set_type(req, "application/json; charset=utf-8");
      httpd_resp_set_hdr(req, "Cache-Control", "no-store");
      httpd_resp_set_hdr(req, "Connection", "close");
      JsonForwardStream fwd(req);
      int wr = http.writeToStream(&fwd);
      http.end();
      if (fwd.bytesForwarded == 0) {
        result = sendHttpsJson(req, "{\"ok\":false,\"error\":\"resposta vazia do servidor MCP\"}");
      } else {
        if (wr < 0 || (fwd.firstChar != '{' && fwd.firstChar != '[') ||
            (fwd.firstChar == '{' && fwd.lastChar != '}') ||
            (fwd.firstChar == '[' && fwd.lastChar != ']')) {
          queueLog("warn", String("mcp stream incompleto: ") + String((unsigned)fwd.bytesForwarded) + " bytes wr=" + String(wr));
        }
        if (!fwd.clientClosed) httpd_resp_send_chunk(req, NULL, 0);
        result = ESP_OK;
      }
      done = true;
      break;
    }
    String out = http.getString();
    http.end();
    if (code == 404 && out.indexOf("\"ok\"") < 0) {
      result = sendHttpsJson(req, "{\"ok\":false,\"error\":\"endpoint mcp ainda nao publicado no servidor (HTTP 404)\"}");
      done = true;
      break;
    }
    result = sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia do servidor MCP\"}");
    done = true;
    break;
  }
  if (!done) {
    queueLog("warn", String("mcp sem resposta: code=") + String(lastCode) + " heap=" + String((unsigned)ESP.getFreeHeap()) + " max=" + String((unsigned)ESP.getMaxAllocHeap()));
    result = sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  }
  return result;
}

// Motor de imagens (Edge Function image-engine): configuracao de fornecedores
// (pesquisa/geracao), testes e execucao. Tokens ficam cifrados no Drive do usuario.
esp_err_t httpsImagesPostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total >= 16384) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido ou muito grande (limite 16 KB)\"}");
  }
  char* ibuf = (char*)malloc((size_t)total + 1);
  if (!ibuf) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"memoria insuficiente\"}");
  int got = 0;
  while (got < total) {
    int ret = httpd_req_recv(req, ibuf + got, total - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) {
      free(ibuf);
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
    }
    got += ret;
  }
  ibuf[got] = 0;
  if (!deviceToken.length() && !deviceAuth(false)) {
    free(ibuf);
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String action;
  jsonExtractString(ibuf, "action", action);
  bool isVideo = (action == "video");
  bool slow = (action == "search" || action == "generate" || action == "video" || action == "auto" || action == "test");
  int imgTimeout = isVideo ? 95000 : (slow ? 90000 : 65000);
  int imgTries = isVideo ? 1 : (slow ? 1 : 2);
  String out;
  int code = 0;
  bool ok = sbRequest("POST", "/image-engine", String(ibuf), out, code, imgTimeout, imgTries);
  if (ok && code == 401 && deviceAuth(true)) {
    ok = sbRequest("POST", "/image-engine", String(ibuf), out, code, imgTimeout, imgTries);
  }
  free(ibuf);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  if (code == 404 && out.indexOf("\"ok\"") < 0) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"endpoint image-engine ainda nao publicado no servidor (HTTP 404)\"}");
  }
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// Motor de Inteligencia Vocal (Edge Function voice-config): configuracao,
// provedores, testes de voz e ticket assinado para o TTS. Tokens ficam cifrados
// no Drive do usuario; o ESP32 so repassa o JSON (nunca guarda tokens).
esp_err_t httpsVoicePostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total >= 16384) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido ou muito grande (limite 16 KB)\"}");
  }
  char* ibuf = (char*)malloc((size_t)total + 1);
  if (!ibuf) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"memoria insuficiente\"}");
  int got = 0;
  while (got < total) {
    int ret = httpd_req_recv(req, ibuf + got, total - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) {
      free(ibuf);
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
    }
    got += ret;
  }
  ibuf[got] = 0;
  if (!deviceToken.length() && !deviceAuth(false)) {
    free(ibuf);
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String action;
  jsonExtractString(ibuf, "action", action);
  bool slow = (action == "test");
  String out;
  int code = 0;
  bool ok = sbRequest("POST", "/voice-config", String(ibuf), out, code, slow ? 90000 : 65000, slow ? 1 : 2);
  if (ok && code == 401 && deviceAuth(true)) {
    ok = sbRequest("POST", "/voice-config", String(ibuf), out, code, slow ? 90000 : 65000, slow ? 1 : 2);
  }
  free(ibuf);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  if (code == 404 && out.indexOf("\"ok\"") < 0) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"endpoint voice-config ainda nao publicado no servidor (HTTP 404)\"}");
  }
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// Integracao de mapas e rotas (Edge Function maps: Google Maps + fallback OpenStreetMap/OSRM).
esp_err_t httpsMapsPostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total >= 8192) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido ou maior que 8 KB\"}");
  }
  char* ibuf = (char*)malloc((size_t)total + 1);
  if (!ibuf) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"memoria insuficiente\"}");
  int got = 0;
  while (got < total) {
    int ret = httpd_req_recv(req, ibuf + got, total - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) {
      free(ibuf);
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
    }
    got += ret;
  }
  ibuf[got] = 0;
  if (!deviceToken.length() && !deviceAuth(false)) {
    free(ibuf);
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String out;
  int code = 0;
  bool ok = sbRequest("POST", "/maps", String(ibuf), out, code, 35000, 1);
  if (ok && code == 401 && deviceAuth(true)) {
    ok = sbRequest("POST", "/maps", String(ibuf), out, code, 35000, 1);
  }
  free(ibuf);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// Orquestrador de documentos Master Rules 9.6 (Edge Function doc-job).
// Inicia jobs em segundo plano e consulta status/resultado em blocos, sem
// prender o ESP32 na geracao longa (o trabalho pesado roda no Supabase).
esp_err_t httpsDocJobPostHandler(httpd_req_t* req) {
  int total = req->content_len;
  if (total <= 0 || total >= 16384) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido ou muito grande (limite 16 KB)\"}");
  }
  char* ibuf = (char*)malloc((size_t)total + 1);
  if (!ibuf) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"memoria insuficiente\"}");
  int got = 0;
  while (got < total) {
    int ret = httpd_req_recv(req, ibuf + got, total - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) {
      free(ibuf);
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
    }
    got += ret;
  }
  ibuf[got] = 0;
  if (!deviceToken.length() && !deviceAuth(false)) {
    free(ibuf);
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado no servidor\"}");
  }
  String action;
  jsonExtractString(ibuf, "action", action);
  // start/status/cancel/result sao rapidos: o processamento roda em segundo plano no Supabase.
  uint32_t to = (action == "result") ? 45000 : 30000;
  String out;
  int code = 0;
  bool ok = sbRequest("POST", "/doc-job", String(ibuf), out, code, to, 2);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/doc-job", String(ibuf), out, code, to, 2);
  free(ibuf);
  if (!ok) return sendHttpsJson(req, "{\"ok\":false,\"error\":\"sem resposta do servidor\"}");
  if (code == 404 && out.indexOf("\"ok\"") < 0) {
    return sendHttpsJson(req, "{\"ok\":false,\"code\":\"not_deployed\",\"error\":\"endpoint doc-job ainda nao publicado no servidor (HTTP 404)\"}");
  }
  return sendHttpsJson(req, out.length() ? out : "{\"ok\":false,\"error\":\"resposta vazia\"}");
}

// ---------------------------------------------------------------------------
// Atualizacao de firmware por HTTPS (OTA), restrita ao administrador.
// O binario chega em streaming para a particao ota_1 (min_spiffs.csv), sem
// nunca ser carregado inteiro na RAM.
// ---------------------------------------------------------------------------
static bool otaAdminOk(const String& cid) {
  if (!cid.length()) return false;
  waitBgTls();
  if (!deviceToken.length() && !deviceAuth(false)) return false;
  JsonDocument vreq;
  vreq["action"] = "verify_admin";
  vreq["client_id"] = cid;
  String vbody, vout;
  serializeJson(vreq, vbody);
  int code = 0;
  bool ok = sbRequest("POST", "/drive-status", vbody, vout, code, 8000, 2);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/drive-status", vbody, vout, code, 8000, 2);
  JsonDocument vres;
  return ok && code == 200 && !deserializeJson(vres, vout) && (vres["is_admin"] | false);
}

// Cache curto (8 slots) da verificacao de administrador para evitar chamadas
// TLS repetidas ao Supabase em endpoints de rede/OTA/KB e permitir que
// /api/status mascare dados da rede de casa sem latencia extra.
struct AdminCacheSlot {
  String cid;
  bool val = false;
  uint32_t at = 0;
};
static AdminCacheSlot adminCache[8];
static uint8_t adminCacheNext = 0;

static void adminCacheSet(const String& cid, bool val) {
  String c = cid;
  c.trim();
  if (!c.length()) return;
  uint32_t now = millis();
  for (int i = 0; i < 8; i++) {
    if (adminCache[i].cid == c) {
      adminCache[i].val = val;
      adminCache[i].at = now;
      return;
    }
  }
  adminCache[adminCacheNext].cid = c;
  adminCache[adminCacheNext].val = val;
  adminCache[adminCacheNext].at = now;
  adminCacheNext = (adminCacheNext + 1) & 7;
}

static bool adminKnownCached(const String& cid) {
  String c = cid;
  c.trim();
  if (!c.length()) return false;
  uint32_t now = millis();
  for (int i = 0; i < 8; i++) {
    if (adminCache[i].cid == c && (uint32_t)(now - adminCache[i].at) < 1200000UL) {
      return adminCache[i].val;
    }
  }
  return false;
}

static bool adminOkCached(const String& cid) {
  String c = cid;
  c.trim();
  if (!c.length()) return false;
  uint32_t now = millis();
  for (int i = 0; i < 8; i++) {
    if (adminCache[i].cid == c && (uint32_t)(now - adminCache[i].at) < 120000UL) {
      return adminCache[i].val;
    }
  }
  bool ok = otaAdminOk(c);
  adminCacheSet(c, ok);
  return ok;
}

static bool isHexSha256(const String& s) {
  if (s.length() != 64) return false;
  for (size_t i = 0; i < 64; i++) {
    char c = s[i];
    bool ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    if (!ok) return false;
  }
  return true;
}

static bool parseSemver(const String& s, int out[3]) {
  out[0] = out[1] = out[2] = 0;
  String t = s;
  t.trim();
  if (t.startsWith("v") || t.startsWith("V")) t = t.substring(1);
  if (!t.length()) return false;
  int idx = 0;
  int start = 0;
  for (int i = 0; i <= (int)t.length() && idx < 3; i++) {
    if (i == (int)t.length() || t[i] == '.') {
      String part = t.substring(start, i);
      if (!part.length()) return false;
      for (size_t j = 0; j < part.length(); j++) {
        if (part[j] < '0' || part[j] > '9') return false;
      }
      out[idx++] = part.toInt();
      start = i + 1;
    }
  }
  return idx >= 2;
}

static int compareSemver(const String& a, const String& b) {
  int va[3], vb[3];
  if (!parseSemver(a, va) || !parseSemver(b, vb)) return 0;
  for (int i = 0; i < 3; i++) {
    if (va[i] != vb[i]) return va[i] < vb[i] ? -1 : 1;
  }
  return 0;
}

esp_err_t httpsOtaHandler(httpd_req_t* req) {
  String cid, expectedSha, targetVer;
  bool allowDowngrade = false;
  char q[320];
  if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
    char v[96];
    if (httpd_query_key_value(q, "cid", v, sizeof(v)) == ESP_OK) cid = String(v);
    if (httpd_query_key_value(q, "sha256", v, sizeof(v)) == ESP_OK) expectedSha = String(v);
    if (httpd_query_key_value(q, "ver", v, sizeof(v)) == ESP_OK) targetVer = String(v);
    if (httpd_query_key_value(q, "allow_downgrade", v, sizeof(v)) == ESP_OK) allowDowngrade = (String(v) == "1" || String(v) == "true");
  }
  if (!expectedSha.length()) {
    char hbuf[96];
    if (httpd_req_get_hdr_value_str(req, "X-OTA-SHA256", hbuf, sizeof(hbuf)) == ESP_OK) expectedSha = String(hbuf);
  }
  if (!targetVer.length()) {
    char hbuf[48];
    if (httpd_req_get_hdr_value_str(req, "X-OTA-Version", hbuf, sizeof(hbuf)) == ESP_OK) targetVer = String(hbuf);
  }
  expectedSha.trim();
  expectedSha.toLowerCase();
  targetVer.trim();

  if (!otaAdminOk(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  if (expectedSha.length() && !isHexSha256(expectedSha)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"SHA-256 esperado invalido (exige 64 hex)\"}");
  }
  if (targetVer.length()) {
    int pv[3];
    if (!parseSemver(targetVer, pv)) {
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"versao OTA invalida (ex.: 0.8.14)\"}");
    }
    if (!allowDowngrade && compareSemver(targetVer, String(FW_VERSION)) < 0) {
      String e = "{\"ok\":false,\"error\":\"downgrade bloqueado: versao atual " + String(FW_VERSION) + " e superior a " + targetVer + "\"}";
      return sendHttpsJson(req, e);
    }
  }
  int total = req->content_len;
  if (total <= 0) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"binario vazio\"}");
  }
  if (total > 3 * 1024 * 1024) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"binario grande demais\"}");
  }
  Serial.printf("[OTA] recebendo %d bytes (sha256=%s ver=%s)...\n",
                total, expectedSha.length() ? "sim" : "nao", targetVer.length() ? targetVer.c_str() : "-");
  if (!Update.begin((size_t)total)) {
    String e = "{\"ok\":false,\"error\":\"falha ao iniciar OTA: " + String(Update.errorString()) + "\"}";
    return sendHttpsJson(req, e);
  }
  SHA256Builder sha;
  sha.begin();

  static char obuf[4096];
  int got = 0;
  while (got < total) {
    int want = total - got;
    if (want > (int)sizeof(obuf)) want = (int)sizeof(obuf);
    int ret = httpd_req_recv(req, obuf, want);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) {
      Update.abort();
      Serial.printf("[OTA] falha na leitura (ret=%d) apos %d bytes\n", ret, got);
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"falha ao ler o binario\"}");
    }
    if (got == 0 && (uint8_t)obuf[0] != 0xE9) {
      Update.abort();
      Serial.printf("[OTA] cabecalho invalido: 0x%02X (esperado 0xE9)\n", (uint8_t)obuf[0]);
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"arquivo invalido: nao e uma imagem de firmware ESP32 (magic 0xE9 ausente)\"}");
    }
    sha.add((const uint8_t*)obuf, (size_t)ret);
    if (Update.write((uint8_t*)obuf, ret) != ret) {
      String e = "{\"ok\":false,\"error\":\"falha ao gravar: " + String(Update.errorString()) + "\"}";
      Update.abort();
      return sendHttpsJson(req, e);
    }
    got += ret;
  }
  sha.calculate();
  String actualSha = sha.toString();
  actualSha.toLowerCase();

  bool verified = false;
  if (expectedSha.length()) {
    if (actualSha != expectedSha) {
      Update.abort();
      Serial.printf("[OTA] SHA-256 divergente! esperado=%s obtido=%s\n", expectedSha.c_str(), actualSha.c_str());
      JsonDocument errDoc;
      errDoc["ok"] = false;
      errDoc["error"] = "falha de integridade SHA-256: o binario recebido nao corresponde ao hash esperado";
      errDoc["expected_sha256"] = expectedSha;
      errDoc["actual_sha256"] = actualSha;
      String e;
      serializeJson(errDoc, e);
      return sendHttpsJson(req, e);
    }
    verified = true;
  }
  if (!Update.end(true)) {
    String e = "{\"ok\":false,\"error\":\"falha ao finalizar: " + String(Update.errorString()) + "\"}";
    return sendHttpsJson(req, e);
  }
  Serial.printf("[OTA] concluido (%d bytes, sha256=%s, verified=%s). Reiniciando...\n",
                got, actualSha.c_str(), verified ? "true" : "false");
  JsonDocument okDoc;
  okDoc["ok"] = true;
  okDoc["bytes"] = got;
  okDoc["sha256"] = actualSha;
  okDoc["verified"] = verified;
  if (targetVer.length()) okDoc["version"] = targetVer;
  okDoc["restarting"] = true;
  String ok;
  serializeJson(okDoc, ok);
  sendHttpsJson(req, ok);
  vTaskDelay(pdMS_TO_TICKS(600));
  ESP.restart();
  return ESP_OK;
}

esp_err_t httpsResetHandler(httpd_req_t* req) {
  static char rbuf[512];
  String cid = "";
  if (readHttpsBody(req, rbuf, sizeof(rbuf))) {
    JsonDocument doc;
    if (!deserializeJson(doc, rbuf)) cid = doc["client_id"] | "";
  }
  if (!cid.length()) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  if (!deviceToken.length() && !deviceAuth(false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"dispositivo nao autenticado\"}");
  }
  JsonDocument vreq;
  vreq["action"] = "verify_admin";
  vreq["client_id"] = cid;
  String vbody, vout; serializeJson(vreq, vbody);
  int code = 0;
  bool ok = sbRequest("POST", "/drive-status", vbody, vout, code);
  if (ok && code == 401 && deviceAuth(true)) ok = sbRequest("POST", "/drive-status", vbody, vout, code);
  JsonDocument vres;
  bool isAdmin = ok && code == 200 && !deserializeJson(vres, vout) && (vres["is_admin"] | false);
  if (!isAdmin) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  sendHttpsJson(req, "{\"ok\":true}");
  vTaskDelay(pdMS_TO_TICKS(300));
  store.clear();
  Serial.println("[WIFI] Credenciais apagadas pelo administrador via HTTPS. Reiniciando...");
  ESP.restart();
  return ESP_OK;
}

// Buffer fora da pilha: o handler roda na tarefa do httpd e acentos em UTF-8
// ocupam mais de um byte por caractere. 20 KB cobre a auditoria Wi-Fi com IA
// (prompt de ate ~11 KB + system_prompt com regras de formato + JSON escapado).
static char chatBuf[20480];

esp_err_t httpsChatHandler(httpd_req_t* req) {
  char* buf = chatBuf;
  int total = req->content_len;
  if (total <= 0 || total > (int)sizeof(chatBuf) - 1) {
    httpd_resp_set_type(req, "application/json; charset=utf-8");
    httpd_resp_set_hdr(req, "Connection", "close");
    return httpd_resp_sendstr(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  int got = 0;
  while (got < total) {
    int ret = httpd_req_recv(req, buf + got, total - got);
    if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
    if (ret <= 0) {
      httpd_resp_set_type(req, "application/json; charset=utf-8");
      httpd_resp_set_hdr(req, "Connection", "close");
      return httpd_resp_sendstr(req, "{\"ok\":false,\"error\":\"falha ao ler corpo\"}");
    }
    got += ret;
  }
  buf[got] = 0;
  String msg, escolhida, cid;
  jsonExtractString(buf, "message", msg);
  msg.trim();
  if (!msg.length()) {
    httpd_resp_set_type(req, "application/json; charset=utf-8");
    httpd_resp_set_hdr(req, "Connection", "close");
    return httpd_resp_sendstr(req, "{\"ok\":false,\"error\":\"mensagem vazia\"}");
  }
  jsonExtractString(buf, "model", escolhida, 96);
  escolhida.trim();
  if (escolhida.length()) {
    bool encontrada = availableModelCount == 0;  // sem catalogo: confia no pedido
    for (int i = 0; i < availableModelCount; i++) {
      if (escolhida == availableModels[i]) { encontrada = true; break; }
    }
    if (encontrada) {
      selectedModel = escolhida;
      saveSelectedModel(selectedModel);
    } else if (selectedModel != agentModel) {
      selectedModel = agentModel;
      saveSelectedModel(selectedModel);
    }
  }
  Serial.printf("[AGENTE] pergunta (https): %s\n", msg.c_str());
  jsonExtractString(buf, "client_id", cid, 96);
  String mcpSid, mcpSname;
  jsonExtractString(buf, "mcp_server_id", mcpSid, 64);
  jsonExtractString(buf, "mcp_server_name", mcpSname, 160);
  mcpSid = sanitizeMcpServerId(mcpSid);
  mcpSname = trimUtf8Safe(mcpSname, 120);
  bool ephemeral = jsonExtractBool(buf, "ephemeral", false);
  bool longTask = jsonExtractBool(buf, "long_task", false);
  bool wantStream = jsonExtractBool(buf, "stream", false);
  int maxTok = jsonExtractInt(buf, "max_tokens", longTask ? 6400 : 3200);
  if (maxTok < 64) maxTok = 64;
  if (maxTok > 8192) maxTok = 8192;
  if (wantStream) {
    return streamAgentToHttps(req, msg, cid, buf, !ephemeral, !ephemeral, maxTok, longTask, mcpSid, mcpSname);
  }
  httpd_resp_set_hdr(req, "Connection", "close");
  String reply = callAgent(msg, cid, "", !ephemeral, !ephemeral, maxTok, longTask, buf, mcpSid, mcpSname);
  bool ok = !reply.startsWith("ERRO:");
  Serial.printf("[AGENTE] resposta (%s): %s\n", ok ? "ok" : "erro", reply.substring(0, 140).c_str());
  String out;
  out.reserve(reply.length() + 220);
  out = String("{\"ok\":") + (ok ? "true" : "false") + ",\"model\":\"";
  jsonEscapeAppend(out, lastUsedModel);
  out += "\",\"partial\":";
  out += (ok && lastReplyPartial) ? "true" : "false";
  if (ok && lastFinishReason.length()) {
    out += ",\"finish_reason\":\"";
    jsonEscapeAppend(out, lastFinishReason);
    out += "\"";
  }
  if (ok) {
    out += ",\"reply\":\"";
    jsonEscapeAppend(out, reply);
    out += "\"";
  } else {
    out += ",\"error\":\"";
    jsonEscapeAppend(out, reply.length() > 6 ? reply.substring(6) : reply);
    out += "\"";
  }
  out += "}";
  reply = "";
  httpd_resp_set_type(req, "application/json; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_sendstr(req, out.c_str());
}

static uint32_t netScanWinStart = 0;
static int netScanWinCount = 0;
static uint32_t netScanLastMs = 0;

esp_err_t httpsNetDiscoverHandler(httpd_req_t* req) {
  static char nbuf[512];
  if (!readHttpsBody(req, nbuf, sizeof(nbuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo inv\u00e1lido\"}");
  }
  JsonDocument doc;
  if (deserializeJson(doc, nbuf)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"JSON inv\u00e1lido\"}");
  }
  if (!(doc["consent"] | false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"permiss\u00e3o expl\u00edcita do usu\u00e1rio obrigat\u00f3ria\"}");
  }
  String cid = doc["cid"] | "";
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  // Rate limit de varredura (S7): protege ESP32 contra flood de requisicoes
  uint32_t nowMs = millis();
  if (netScanWinStart == 0 || (nowMs - netScanWinStart) >= 60000UL) {
    netScanWinStart = nowMs;
    netScanWinCount = 0;
  }
  if ((nowMs - netScanLastMs) < 100 || netScanWinCount >= 90) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"limite de taxa de varredura excedido; aguarde alguns segundos\"}");
  }
  netScanLastMs = nowMs;
  netScanWinCount++;

  int st = doc["start"] | 1;
  int en = doc["end"] | 24;
  String sub = doc["subnet"] | ""; sub.trim();
  if (st == 1) {
    char cip[64] = {0};
    if (httpd_req_get_hdr_value_str(req, "Cf-Connecting-IP", cip, sizeof(cip)) != ESP_OK) {
      httpd_req_get_hdr_value_str(req, "X-Real-Ip", cip, sizeof(cip));
    }
    queueLog("info", String("net_scan subnet=") + (sub.length() ? sub : String("local")) + " by=" + (cip[0] ? String(cip) : String("lan")));
  }
  return sendHttpsJson(req, netDiscoverChunkJson(st, en, sub));
}

esp_err_t httpsNetDlnaHandler(httpd_req_t* req) {
  static char dbuf[256];
  if (!readHttpsBody(req, dbuf, sizeof(dbuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo inválido\"}");
  }
  JsonDocument doc;
  if (deserializeJson(doc, dbuf)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"JSON inválido\"}");
  }
  if (!(doc["consent"] | false)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"permissão explícita do usuário obrigatória\"}");
  }
  String cid = doc["cid"] | "";
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  return sendHttpsJson(req, netDiscoverDlnaJson());
}

esp_err_t httpsNetInspectHandler(httpd_req_t* req) {
  static char ibuf[1024];
  if (!readHttpsBody(req, ibuf, sizeof(ibuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  JsonDocument doc;
  if (deserializeJson(doc, ibuf)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"JSON invalido\"}");
  }
  String ip = doc["ip"] | ""; ip.trim();
  String comm = doc["snmp_community"] | "public";
  String user = doc["user"] | "";
  String pass = doc["pass"] | "";
  int rStart = doc["range_start"] | 0;
  int rEnd   = doc["range_end"] | 0;
  String cid = doc["cid"] | "";
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  return sendHttpsJson(req, netInspectHostJson(ip, comm, user, pass, rStart, rEnd));
}

esp_err_t httpsWifiDiagHandler(httpd_req_t* req) {
  bool force = true;
  String cid;
  char q[192];
  if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
    char v[8];
    if (httpd_query_key_value(q, "refresh", v, sizeof(v)) == ESP_OK && String(v) == "0") force = false;
    char c[96];
    if (httpd_query_key_value(q, "cid", c, sizeof(c)) == ESP_OK) cid = String(c);
  }
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  return sendHttpsJson(req, wifiDiagJson(force));
}

esp_err_t httpsWifiProfilesGetHandler(httpd_req_t* req) {
  String cid;
  bool reveal = false;
  bool doScan = false;
  char q[256];
  if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
    char c[96];
    if (httpd_query_key_value(q, "cid", c, sizeof(c)) == ESP_OK) cid = String(c);
    char v[8];
    if (httpd_query_key_value(q, "reveal", v, sizeof(v)) == ESP_OK && String(v) == "1") reveal = true;
    if (httpd_query_key_value(q, "scan", v, sizeof(v)) == ESP_OK && String(v) == "1") doScan = true;
  }
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  SavedWifi all[WifiStore::MAX_EXTRA + 1];
  int n = store.loadAll(all, WifiStore::MAX_EXTRA + 1);
  String curSsid = WiFi.status() == WL_CONNECTED ? WiFi.SSID() : "";
  JsonDocument doc;
  doc["ok"] = true;
  doc["max_profiles"] = WifiStore::MAX_EXTRA + 1;
  doc["connected_ssid"] = curSsid;
  doc["ip"] = WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "";
  doc["rssi"] = WiFi.status() == WL_CONNECTED ? WiFi.RSSI() : 0;
  doc["channel"] = WiFi.status() == WL_CONNECTED ? WiFi.channel() : 0;
  doc["bssid"] = WiFi.status() == WL_CONNECTED ? WiFi.BSSIDstr() : "";
  doc["last_reason"] = (int)lastWifiReason;
  JsonArray arr = doc["profiles"].to<JsonArray>();
  for (int i = 0; i < n; i++) {
    JsonObject o = arr.add<JsonObject>();
    o["ssid"] = all[i].ssid;
    o["primary"] = all[i].primary;
    o["connected"] = (curSsid.length() > 0 && curSsid == all[i].ssid);
    o["has_pass"] = all[i].pass.length() > 0;
    if (reveal) o["pass"] = all[i].pass;
  }
  if (doScan) {
    JsonArray near = doc["nearby"].to<JsonArray>();
    int found = WiFi.scanNetworks(false, false, false, 160);
    if (found > 0) {
      int idxs[32];
      int cnt = found > 32 ? 32 : found;
      for (int i = 0; i < cnt; i++) idxs[i] = i;
      for (int i = 0; i < cnt - 1; i++) {
        for (int j = i + 1; j < cnt; j++) {
          if (WiFi.RSSI(idxs[j]) > WiFi.RSSI(idxs[i])) {
            int t = idxs[i]; idxs[i] = idxs[j]; idxs[j] = t;
          }
        }
      }
      String seen[14];
      int added = 0;
      for (int k = 0; k < cnt && added < 14; k++) {
        int i = idxs[k];
        String ss = WiFi.SSID(i);
        ss.trim();
        if (!ss.length()) continue;
        bool dup = false;
        for (int m = 0; m < added; m++) { if (seen[m] == ss) { dup = true; break; } }
        if (dup) continue;
        seen[added++] = ss;
        JsonObject o = near.add<JsonObject>();
        o["ssid"] = ss;
        o["rssi"] = WiFi.RSSI(i);
        o["channel"] = WiFi.channel(i);
        o["open"] = (WiFi.encryptionType(i) == WIFI_AUTH_OPEN);
      }
      WiFi.scanDelete();
    }
  }
  String out;
  serializeJson(doc, out);
  return sendHttpsJson(req, out);
}

esp_err_t httpsWifiProfilesPostHandler(httpd_req_t* req) {
  static char wbuf[768];
  if (!readHttpsBody(req, wbuf, sizeof(wbuf))) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"corpo invalido\"}");
  }
  JsonDocument doc;
  if (deserializeJson(doc, wbuf)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"JSON invalido\"}");
  }
  String cid = doc["cid"] | "";
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  String action = doc["action"] | "add";
  String ssid = doc["ssid"] | "";
  String pass = doc["pass"] | "";
  bool connectNow = doc["connect"] | false;
  ssid.trim();
  if (!ssid.length()) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"SSID obrigatorio\"}");
  }
  if (action == "remove") {
    bool ok = store.removeProfile(ssid);
    loadProfile(profile);
    return sendHttpsJson(req, ok ? "{\"ok\":true,\"removed\":true}" : "{\"ok\":false,\"error\":\"rede nao encontrada\"}");
  }
  if (action == "connect") {
    if (!store.setPrimary(ssid, pass)) {
      return sendHttpsJson(req, "{\"ok\":false,\"error\":\"falha ao promover rede\"}");
    }
    loadProfile(profile);
    wifiSwitchTarget = ssid;
    wifiSwitchPending = true;
    wifiSwitchAt = millis() + 450;
    JsonDocument r;
    r["ok"] = true;
    r["switching"] = true;
    r["ssid"] = ssid;
    String out; serializeJson(r, out);
    return sendHttpsJson(req, out);
  }
  // action == "add" ou "save"
  if (pass.length() > 0 && pass.length() < 8) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"senha precisa ter ao menos 8 caracteres\"}");
  }
  bool ok = connectNow ? store.setPrimary(ssid, pass) : store.upsertExtra(ssid, pass);
  if (!ok) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"falha ao salvar rede na NVS\"}");
  }
  loadProfile(profile);
  if (connectNow) {
    wifiSwitchTarget = ssid;
    wifiSwitchPending = true;
    wifiSwitchAt = millis() + 450;
  }
  JsonDocument r;
  r["ok"] = true;
  r["ssid"] = ssid;
  r["switching"] = connectNow;
  String out; serializeJson(r, out);
  return sendHttpsJson(req, out);
}

esp_err_t httpsWifiRoamingScanHandler(httpd_req_t* req) {
  static char rbuf[256];
  bool fullMode = false;
  uint32_t dur = 2500;
  String cid;
  if (req->content_len > 0 && readHttpsBody(req, rbuf, sizeof(rbuf))) {
    JsonDocument doc;
    if (!deserializeJson(doc, rbuf)) {
      String mode = doc["mode"] | "compat";
      fullMode = (mode == "full");
      dur = doc["duration_ms"] | 2500;
      cid = doc["cid"] | "";
    }
  }
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  queueLog("info", String("wifi_roaming_scan mode=") + (fullMode ? "full" : "compat"));
  return sendHttpsJson(req, wifiRoamingRunScan(fullMode, dur));
}

esp_err_t httpsWifiRoamingResultsHandler(httpd_req_t* req) {
  String cid;
  char q[192];
  if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
    char c[96];
    if (httpd_query_key_value(q, "cid", c, sizeof(c)) == ESP_OK) cid = String(c);
  }
  if (!adminOkCached(cid)) {
    return sendHttpsJson(req, "{\"ok\":false,\"error\":\"Acesso restrito ao administrador do dispositivo\"}");
  }
  return sendHttpsJson(req, wifiRoamingResultsJson());
}

// ---------------------------------------------------------------------------
// Contexto de rede: descobre a rede DE QUEM ESTA ACESSANDO (o usuario), nao a
// rede da placa. O IP do cliente chega pelo Cloudflare (Cf-Connecting-IP) e o
// Caddy repassa como X-Real-Ip; sem tunel, cai no par TCP direto.
// ---------------------------------------------------------------------------
static String netCleanIp(const String& in) {
  String s = in;
  s.trim();
  int comma = s.indexOf(',');
  if (comma > 0) s = s.substring(0, comma);
  s.trim();
  if (s.startsWith("::ffff:")) s = s.substring(7);
  if (s.startsWith("[")) {
    int close = s.indexOf(']');
    if (close > 0) s = s.substring(1, close);
  } else {
    int colon = s.indexOf(':');
    if (colon > 0 && s.indexOf(':', colon + 1) < 0) s = s.substring(0, colon);  // ipv4:porta
  }
  if (!s.length() || s.length() > 45) return "";
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    bool ok = (c >= '0' && c <= '9') || c == '.' || c == ':' || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    if (!ok) return "";
  }
  return s;
}

static String netSlash24(const String& ip) {
  if (ip.indexOf(':') >= 0) return "";  // IPv6: sem noção de /24
  int a = ip.indexOf('.');
  if (a < 0) return "";
  int b = ip.indexOf('.', a + 1);
  if (b < 0) return "";
  int c = ip.indexOf('.', b + 1);
  if (c < 0) return "";
  return ip.substring(0, c);
}

// Prefixo /64 de um IPv6 global (o roteador de casa anuncia um /64 por LAN).
static String netV6Prefix64(const String& ip) {
  if (ip.indexOf(':') < 0) return "";
  String groups[8];
  int n = 0;
  int start = 0;
  for (int i = 0; i <= (int)ip.length() && n < 8; i++) {
    if (i == (int)ip.length() || ip[i] == ':') {
      groups[n++] = ip.substring(start, i);
      start = i + 1;
    }
  }
  if (n < 2) return "";
  String out;
  for (int i = 0; i < 4 && i < n; i++) {
    if (i) out += ":";
    out += groups[i];
  }
  return out;
}

static bool netIsPrivate(const String& ip) {
  if (ip.startsWith("10.")) return true;
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("172.")) {
    int a = ip.indexOf('.');
    int b = ip.indexOf('.', a + 1);
    if (a > 0 && b > 0) {
      int o = ip.substring(a + 1, b).toInt();
      return o >= 16 && o <= 31;
    }
  }
  if (ip.startsWith("127.")) return true;
  if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("FE80") || ip.startsWith("fe80")) return true;
  return false;
}

// IP publico deste roteador (o mesmo que o Cloudflare ve quando o usuario
// acessa de casa). Cache de 10 min; serve apenas para o selo "mesma rede".
static String netPublicIp() {
  static String cached;
  static uint32_t at = 0;
  if (cached.length() && (uint32_t)(millis() - at) < 600000UL) return cached;
  WiFiClient plain;
  HTTPClient http;
  http.setTimeout(4000);
  if (!http.begin(plain, "http://api64.ipify.org")) return cached;
  int code = http.GET();
  if (code == 200) {
    String ip = netCleanIp(http.getString());
    if (ip.length()) { cached = ip; at = millis(); }
  }
  http.end();
  return cached;
}

esp_err_t httpsNetContextHandler(httpd_req_t* req) {
  static char hbuf[160];
  String clientIp;
  const char* hdrs[] = {"X-Real-Ip", "CF-Connecting-IP", "X-Forwarded-For", "X-Real-IP"};
  for (int i = 0; i < 4 && !clientIp.length(); i++) {
    if (httpd_req_get_hdr_value_str(req, hdrs[i], hbuf, sizeof(hbuf)) == ESP_OK) {
      clientIp = netCleanIp(String(hbuf));
    }
  }
  if (!clientIp.length()) {
    // Sem proxy: usa o par TCP da conexao (acesso direto na LAN).
    int fd = httpd_req_to_sockfd(req);
    struct sockaddr_storage addr;
    socklen_t alen = sizeof(addr);
    if (fd >= 0 && getpeername(fd, (struct sockaddr*)&addr, &alen) == 0) {
      if (addr.ss_family == AF_INET) {
        struct sockaddr_in* s4 = (struct sockaddr_in*)&addr;
        clientIp = IPAddress(s4->sin_addr.s_addr).toString();
      } else if (addr.ss_family == AF_INET6) {
        struct sockaddr_in6* s6 = (struct sockaddr_in6*)&addr;
        clientIp = IPAddress(s6->sin6_addr.s6_addr).toString();
      }
    }
  }

  String cid;
  {
    char q[192];
    if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
      char c[96];
      if (httpd_query_key_value(q, "cid", c, sizeof(c)) == ESP_OK) cid = String(c);
    }
  }
  if (!cid.length()) {
    char hcid[96];
    if (httpd_req_get_hdr_value_str(req, "X-Client-Id", hcid, sizeof(hcid)) == ESP_OK) cid = String(hcid);
  }
  if (!adminOkCached(cid)) {
    String cliSub = netSlash24(clientIp);
    bool cliPrivate = netIsPrivate(clientIp);
    JsonDocument doc;
    doc["ok"] = true;
    doc["restricted"] = true;
    doc["home_restricted"] = true;
    doc["client_ip"] = clientIp;
    doc["client_subnet"] = cliSub;
    doc["client_private"] = cliPrivate;
    doc["same_network"] = false;
    doc["scanner_target"] = cliSub;
    doc["scanner_source"] = "client-local-agent";
    doc["note"] = "Dados da rede de casa (ESP32) restritos ao administrador. Use o agente local no dispositivo para analisar a rede atual.";
    doc["scanner_note"] = "O scanner do ESP32 e os dados da rede de casa sao restritos ao administrador. Para analisar a rede atual, use o agente local no dispositivo (ferramentas/network-local-agent.py, porta 8775).";
    String out;
    serializeJson(doc, out);
    return sendHttpsJson(req, out);
  }
  String espIp = WiFi.localIP().toString();
  String espSub = netSlash24(espIp);
  String cliSub = netSlash24(clientIp);
  bool cliPrivate = netIsPrivate(clientIp);
  bool sameSubnet = cliSub.length() && espSub.length() && cliSub == espSub;

  String wan = netPublicIp();
  bool sameWan = wan.length() && clientIp.length() && wan == clientIp;

  // IPv6: compara o /64 anunciado pelo roteador de casa.
  String espV6 = WiFi.globalIPv6().toString();
  if (espV6 == "::" || espV6.length() < 4) espV6 = "";
  String espV6Pfx = netV6Prefix64(espV6);
  String cliV6Pfx = netV6Prefix64(clientIp);
  bool sameV6 = espV6Pfx.length() && cliV6Pfx.length() && espV6Pfx == cliV6Pfx;

  bool same = sameSubnet || sameWan || sameV6;

  JsonDocument doc;
  doc["ok"] = true;
  doc["restricted"] = false;
  doc["home_restricted"] = false;
  doc["client_ip"] = clientIp;
  doc["client_subnet"] = cliSub;
  doc["client_private"] = cliPrivate;
  doc["esp_ip"] = espIp;
  doc["esp_subnet"] = espSub;
  doc["esp_mask"] = WiFi.subnetMask().toString();
  doc["esp_ipv6"] = espV6;
  doc["gateway"] = WiFi.gatewayIP().toString();
  doc["ssid"] = WiFi.SSID();
  doc["wan_ip"] = wan;
  doc["same_wan"] = sameWan;
  doc["same_ipv6_prefix"] = sameV6;
  doc["same_network"] = same;
  doc["scanner_target"] = espSub;
  doc["scanner_source"] = same ? "esp32" : "client-local-agent";

  String note;
  if (same) {
    note = "Confirmado: voce esta na mesma rede deste ESP32 (" + espSub + ".x). A lista abaixo e a dos equipamentos da sua rede.";
  } else if (!clientIp.length()) {
    note = "Nao foi possivel identificar o IP do seu acesso. O scanner cobre a rede onde este ESP32 esta (" + espSub + ".x), que e a sua rede quando voce esta em casa.";
  } else if (cliPrivate) {
    note = "Seu acesso esta em " + cliSub + ".x e o ESP32 em " + espSub + ".x. O scanner alcanca apenas a rede onde ele esta plugado.";
  } else if (cliV6Pfx.length() && !espV6Pfx.length()) {
    note = "Nao confirmado: seu acesso chega por IPv6 e este ESP32 nao obteve IPv6 do roteador. O scanner cobre a rede onde ele esta (" + espSub + ".x).";
  } else {
    note = "Voce esta acessando de fora de casa (IP " + clientIp + "). O scanner alcanca somente a rede local onde este ESP32 esta (" + espSub + ".x).";
  }
  doc["note"] = note;
  String scannerNote;
  if (same) {
    scannerNote = "Voce esta na mesma rede do ESP32; o scanner do ESP32 pode ser usado.";
  } else {
    scannerNote = "O scanner do ESP32 cobre apenas a rede de casa (" + espSub + ".x). Para analisar a rede onde voce esta, use o agente local no dispositivo que esta acessando (ferramentas/network-local-agent.py, porta 8775).";
  }
  doc["scanner_note"] = scannerNote;

  String out;
  serializeJson(doc, out);
  return sendHttpsJson(req, out);
}

esp_err_t httpsClearHandler(httpd_req_t* req) {
  histClear();
  httpd_resp_set_type(req, "application/json; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_sendstr(req, "{\"ok\":true}");
}

esp_err_t httpsModelHandler(httpd_req_t* req) {
  char buf[512];
  String resp = "{\"ok\":false,\"error\":\"corpo invalido\"}";
  int total = req->content_len;
  if (total > 0 && total < (int)sizeof(buf)) {
    int got = 0;
    while (got < total) {
      int ret = httpd_req_recv(req, buf + got, total - got);
      if (ret == HTTPD_SOCK_ERR_TIMEOUT) continue;
      if (ret <= 0) { got = -1; break; }
      got += ret;
    }
    if (got > 0) {
      buf[got] = 0;
      JsonDocument doc;
      if (!deserializeJson(doc, buf)) {
        String m = doc["model"] | "";
        m.trim();
        bool ok = m.length() > 0;
        if (ok && availableModelCount > 0) {
          ok = false;
          for (int i = 0; i < availableModelCount; i++) {
            if (m == availableModels[i]) { ok = true; break; }
          }
        }
        if (ok) {
          selectedModel = m;
          saveSelectedModel(selectedModel);
          JsonDocument r;
          r["ok"] = true;
          r["model"] = selectedModel;
          String out;
          serializeJson(r, out);
          resp = out;
          Serial.printf("[AGENTE] modelo ativo definido: %s\n", selectedModel.c_str());
        } else {
          resp = "{\"ok\":false,\"error\":\"modelo nao disponivel\"}";
        }
      }
    }
  }
  httpd_resp_set_type(req, "application/json; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_sendstr(req, resp.c_str());
}

esp_err_t httpsStatusHandler(httpd_req_t* req) {
  String cid;
  {
    char q[192];
    if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
      char c[96];
      if (httpd_query_key_value(q, "cid", c, sizeof(c)) == ESP_OK) cid = String(c);
    }
  }
  if (!cid.length()) {
    char hcid[96];
    if (httpd_req_get_hdr_value_str(req, "X-Client-Id", hcid, sizeof(hcid)) == ESP_OK) cid = String(hcid);
  }
  String j = statusJson(adminKnownCached(cid));
  httpd_resp_set_type(req, "application/json; charset=utf-8");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_hdr(req, "Connection", "close");
  return httpd_resp_send(req, j.c_str(), j.length());
}


struct HeapWalkCtx {
  int freeCount;
  int usedCount;
  int ge16k;
  int ge32k;
  size_t freeTotal;
  size_t usedTotal;
  size_t topFree[12];
  size_t topUsed[12];
};

static bool heapWalkCb(walker_heap_into_t, walker_block_info_t b, void* ud) {
  HeapWalkCtx* c = (HeapWalkCtx*)ud;
  if (b.used) {
    c->usedCount++; c->usedTotal += b.size;
    for (int i = 0; i < 12; i++) {
      if (b.size > c->topUsed[i]) {
        for (int j = 11; j > i; j--) c->topUsed[j] = c->topUsed[j - 1];
        c->topUsed[i] = b.size;
        break;
      }
    }
  } else {
    c->freeCount++; c->freeTotal += b.size;
    if (b.size >= 16000) c->ge16k++;
    if (b.size >= 32000) c->ge32k++;
    for (int i = 0; i < 12; i++) {
      if (b.size > c->topFree[i]) {
        for (int j = 11; j > i; j--) c->topFree[j] = c->topFree[j - 1];
        c->topFree[i] = b.size;
        break;
      }
    }
  }
  return true;
}

esp_err_t httpsHeapGetHandler(httpd_req_t* req) {
  HeapWalkCtx c = {};
  heap_caps_walk(MALLOC_CAP_INTERNAL, heapWalkCb, &c);
  String out;
  out.reserve(700);
  out += "{\"ok\":true,\"heap\":" + String((unsigned)ESP.getFreeHeap());
  out += ",\"max_alloc\":" + String((unsigned)ESP.getMaxAllocHeap());
  out += ",\"heap_total\":" + String((unsigned)ESP.getHeapSize());
  out += ",\"psram\":" + String((unsigned)ESP.getPsramSize());
  out += ",\"free_psram\":" + String((unsigned)ESP.getFreePsram());
  out += ",\"max_alloc_psram\":" + String((unsigned)ESP.getMaxAllocPsram());
  out += ",\"free_blocks\":" + String(c.freeCount);
  out += ",\"used_blocks\":" + String(c.usedCount);
  out += ",\"free_total\":" + String((unsigned)c.freeTotal);
  out += ",\"used_total\":" + String((unsigned)c.usedTotal);
  out += ",\"ge16k\":" + String(c.ge16k);
  out += ",\"ge32k\":" + String(c.ge32k);
  out += ",\"top_free\":[";
  for (int i = 0; i < 12; i++) { if (i) out += ","; out += String((unsigned)c.topFree[i]); }
  out += "],\"top_used\":[";
  for (int i = 0; i < 12; i++) { if (i) out += ","; out += String((unsigned)c.topUsed[i]); }
  out += "]}";
  return sendHttpsJson(req, out);
}

static const char* KB_DEFAULT_BASE = "http://192.168.0.2:8772";

static String kbErrJson(const String& msg) {
  JsonDocument r;
  r["ok"] = false;
  r["error"] = msg;
  String out;
  serializeJson(r, out);
  return out;
}

static String kbBaseFromDoc(JsonDocument& doc) {
  String base = doc["kb_url"] | "";
  base.trim();
  while (base.endsWith("/")) base.remove(base.length() - 1);
  if (!base.length()) base = KB_DEFAULT_BASE;
  return base;
}

// So permite a base de manuais em IP privado via HTTP (LAN), evitando SSRF.
static bool kbHostAllowed(const String& base) {
  if (!base.startsWith("http://")) return false;
  String rest = base.substring(7);
  if (!rest.length() || rest.indexOf('/') >= 0 || rest.indexOf('@') >= 0 ||
      rest.indexOf('?') >= 0 || rest.indexOf('#') >= 0) return false;
  String host = rest;
  int colon = rest.indexOf(':');
  if (colon >= 0) {
    host = rest.substring(0, colon);
    String ps = rest.substring(colon + 1);
    if (!ps.length() || ps.length() > 5) return false;
    for (int i = 0; i < (int)ps.length(); i++) {
      if (ps[i] < '0' || ps[i] > '9') return false;
    }
    long port = ps.toInt();
    if (port < 1 || port > 65535) return false;
  }
  if (!host.length() || host.length() > 15) return false;
  for (int i = 0; i < (int)host.length(); i++) {
    char c = host[i];
    if (!((c >= '0' && c <= '9') || c == '.')) return false;
  }
  int a = 0, b = 0, c = 0, d = 0;
  char extra = 0;
  if (sscanf(host.c_str(), "%d.%d.%d.%d%c", &a, &b, &c, &d, &extra) != 4) return false;
  if (a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255) return false;
  return netIsPrivate(host);
}

static bool kbPathAllowed(const String& path) {
  if (!path.length() || path[0] != '/') return false;
  if (path.indexOf("..") >= 0 || path.indexOf('?') >= 0 || path.indexOf('#') >= 0 || path.indexOf('\\') >= 0) return false;
  static const char* allowed[] = {
    "/search", "/status", "/health", "/statistics", "/documents",
    "/equipment", "/parts", "/procedures", "/images"
  };
  for (int i = 0; i < 9; i++) {
    if (path == allowed[i]) return true;
  }
  return false;
}

static String kbUrlDecode(const String& s) {
  String out;
  out.reserve(s.length());
  for (int i = 0; i < (int)s.length(); i++) {
    char c = s[i];
    if (c == '+') { out += ' '; continue; }
    if (c == '%' && i + 2 < (int)s.length()) {
      char h1 = s[i + 1], h2 = s[i + 2];
      int v1 = (h1 >= '0' && h1 <= '9') ? h1 - '0' : (h1 >= 'a' && h1 <= 'f') ? h1 - 'a' + 10 : (h1 >= 'A' && h1 <= 'F') ? h1 - 'A' + 10 : -1;
      int v2 = (h2 >= '0' && h2 <= '9') ? h2 - '0' : (h2 >= 'a' && h2 <= 'f') ? h2 - 'a' + 10 : (h2 >= 'A' && h2 <= 'F') ? h2 - 'A' + 10 : -1;
      if (v1 >= 0 && v2 >= 0) {
        out += (char)((v1 << 4) | v2);
        i += 2;
        continue;
      }
    }
    out += c;
  }
  return out;
}

static bool kbForward(const String& base, const String& path, const String& method,
                      const String& payload, String& out, int& code, String& err) {
  code = 0;
  err = "";
  out = "";
  WiFiClient plain;
  HTTPClient http;
  http.setTimeout(5000);
  String url = base + path;
  if (!http.begin(plain, url)) {
    err = "nao foi possivel iniciar conexao com a base de manuais em " + base;
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  if (method == "GET") code = http.GET();
  else code = http.POST(payload);
  if (code > 0) out = http.getString();
  else err = "base de manuais sem resposta em " + base + " (" + http.errorToString(code) + ")";
  http.end();
  return code > 0;
}

static bool kbHandleRequestJson(const String& body, String& out, String& err) {
  JsonDocument doc;
  if (deserializeJson(doc, body)) {
    err = "JSON invalido";
    return false;
  }
  String base = kbBaseFromDoc(doc);
  if (!kbHostAllowed(base)) {
    err = "kb_url deve apontar para um IP privado HTTP (ex.: http://192.168.0.2:8772)";
    return false;
  }
  // U06: alteracao de kb_url personalizada e restrita ao administrador (validado no servidor)
  if (base != String(KB_DEFAULT_BASE)) {
    String cid = doc["client_id"] | "";
    cid.trim();
    if (!otaAdminOk(cid)) {
      err = "kb_url personalizada restrita ao administrador do dispositivo";
      return false;
    }
  }
  String path = doc["path"] | "/search";
  path.trim();
  if (!kbPathAllowed(path)) {
    err = "rota da base de manuais nao permitida";
    return false;
  }
  String method = doc["method"] | "";
  method.trim();
  method.toUpperCase();
  if (method != "GET") method = "POST";
  String payload = "{}";
  if (doc["body"].is<JsonObject>()) {
    payload = "";
    serializeJson(doc["body"], payload);
  }
  int code = 0;
  if (!kbForward(base, path, method, payload, out, code, err)) return false;
  if (code != 200) {
    err = String("base de manuais respondeu HTTP ") + code;
    if (out.length() && out.length() < 300) err += " (" + out + ")";
    return false;
  }
  if (!out.length()) {
    err = "resposta vazia da base de manuais";
    return false;
  }
  return true;
}

esp_err_t httpsKnowledgeHandler(httpd_req_t* req) {
  static char kbuf[4096];
  if (!readHttpsBody(req, kbuf, sizeof(kbuf))) {
    return sendHttpsJson(req, kbErrJson("corpo invalido ou grande demais"));
  }
  String out, err;
  if (!kbHandleRequestJson(String(kbuf), out, err)) {
    return sendHttpsJson(req, kbErrJson(err));
  }
  return sendHttpsJson(req, out);
}

esp_err_t httpsKnowledgeImageHandler(httpd_req_t* req) {
  String file, kb = "";
  char q[512];
  if (httpd_req_get_url_query_str(req, q, sizeof(q)) == ESP_OK) {
    char v[256];
    if (httpd_query_key_value(q, "file", v, sizeof(v)) == ESP_OK) file = kbUrlDecode(String(v));
    if (httpd_query_key_value(q, "kb_url", v, sizeof(v)) == ESP_OK) kb = kbUrlDecode(String(v));
  }
  if (!file.length() || file.length() > 128 || file.indexOf("..") >= 0) {
    return sendHttpsJson(req, kbErrJson("arquivo de imagem invalido"));
  }
  for (int i = 0; i < (int)file.length(); i++) {
    char c = file[i];
    bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
              (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
    if (!ok) return sendHttpsJson(req, kbErrJson("arquivo de imagem invalido"));
  }
  String base = kb;
  base.trim();
  while (base.endsWith("/")) base.remove(base.length() - 1);
  if (!base.length()) base = KB_DEFAULT_BASE;
  if (!kbHostAllowed(base)) {
    return sendHttpsJson(req, kbErrJson("kb_url deve apontar para um IP privado HTTP"));
  }

  WiFiClient plain;
  HTTPClient http;
  http.setTimeout(5000);
  if (!http.begin(plain, base + "/images/" + file)) {
    return sendHttpsJson(req, kbErrJson("nao foi possivel conectar a base de manuais"));
  }
  int code = http.GET();
  if (code != 200) {
    http.end();
    return sendHttpsJson(req, kbErrJson("imagem nao encontrada na base de manuais"));
  }

  String ct = "application/octet-stream";
  String fl = file;
  fl.toLowerCase();
  if (fl.endsWith(".png")) ct = "image/png";
  else if (fl.endsWith(".jpg") || fl.endsWith(".jpeg")) ct = "image/jpeg";
  else if (fl.endsWith(".gif")) ct = "image/gif";
  else if (fl.endsWith(".webp")) ct = "image/webp";
  httpd_resp_set_type(req, ct.c_str());
  httpd_resp_set_hdr(req, "Cache-Control", "public, max-age=3600");
  httpd_resp_set_hdr(req, "Connection", "close");

  WiFiClient* stream = http.getStreamPtr();
  static char ibuf[2048];
  int remaining = http.getSize();
  uint32_t last = millis();
  bool sentAny = false;
  while (stream) {
    int avail = stream->available();
    if (avail > 0) {
      int want = avail;
      if (want > (int)sizeof(ibuf)) want = (int)sizeof(ibuf);
      if (remaining > 0 && want > remaining) want = remaining;
      int n = stream->read((uint8_t*)ibuf, want);
      if (n <= 0) break;
      if (httpd_resp_send_chunk(req, ibuf, n) != ESP_OK) {
        http.end();
        return ESP_FAIL;
      }
      sentAny = true;
      last = millis();
      if (remaining > 0) {
        remaining -= n;
        if (remaining == 0) break;
      }
    } else {
      if (remaining == 0) break;
      if (!stream->connected()) break;
      if (millis() - last > 8000) break;
      delay(5);
    }
  }
  http.end();
  if (!sentAny) {
    httpd_resp_set_status(req, "502 Bad Gateway");
    httpd_resp_set_type(req, "application/json; charset=utf-8");
    return httpd_resp_sendstr(req, kbErrJson("imagem vazia na base de manuais").c_str());
  }
  httpd_resp_send_chunk(req, NULL, 0);
  return ESP_OK;
}

void handleKnowledge() {
  if (portalActive) {
    sendJson(400, kbErrJson("base de manuais indisponivel no modo de configuracao"));
    return;
  }
  if (!server.hasArg("plain")) {
    sendJson(400, kbErrJson("corpo vazio"));
    return;
  }
  String out, err;
  if (!kbHandleRequestJson(server.arg("plain"), out, err)) {
    sendJson(200, kbErrJson(err));
    return;
  }
  sendJson(200, out);
}

void startStationWeb() {
  if (stationWebStarted) return;
  // Modo estacao: somente HTTPS na porta 443 (sem HTTP na porta 80)
  httpd_ssl_config_t conf = HTTPD_SSL_CONFIG_DEFAULT();
  conf.servercert = (const uint8_t*)DEVICE_CERT_PEM;
  conf.servercert_len = strlen(DEVICE_CERT_PEM) + 1;
  conf.prvtkey_pem = (const uint8_t*)DEVICE_KEY_PEM;
  conf.prvtkey_len = strlen(DEVICE_KEY_PEM) + 1;
  conf.httpd.max_uri_handlers = 64;
  conf.httpd.uri_match_fn = httpd_uri_match_wildcard;
  conf.httpd.max_open_sockets = 3;
  conf.httpd.stack_size = 20480;
  // Cloudflare/cloudflared injeta muitos cabecalhos (Cf-*, Cdn-Loop,
  // X-Forwarded-*, Cookie...). O padrao de 1024 bytes estoura e o servidor
  // responde "Header fields are too long", por isso o buffer maior aqui.
  conf.httpd.max_req_hdr_len = 6144;
  // Descarta sockets antigos (polls de /api/status) em vez de enfileirar
  // atras de uma resposta longa do agente.
  conf.httpd.lru_purge_enable = true;
  esp_err_t err = httpd_ssl_start(&httpsServer, &conf);
  if (err == ESP_OK) {
    httpd_uri_t root = {};
    root.uri = "/";
    root.method = HTTP_GET;
    root.handler = httpsRootHandler;
    httpd_register_uri_handler(httpsServer, &root);
    httpd_uri_t st = {};
    st.uri = "/api/status";
    st.method = HTTP_GET;
    st.handler = httpsStatusHandler;
    httpd_register_uri_handler(httpsServer, &st);
    httpd_uri_t hst = {};
    hst.uri = "/api/heap";
    hst.method = HTTP_GET;
    hst.handler = httpsHeapGetHandler;
    httpd_register_uri_handler(httpsServer, &hst);
    httpd_uri_t cfg = {};
    cfg.uri = "/config";
    cfg.method = HTTP_GET;
    cfg.handler = httpsConfigHandler;
    httpd_register_uri_handler(httpsServer, &cfg);
    httpd_uri_t chat = {};
    chat.uri = "/api/chat";
    chat.method = HTTP_POST;
    chat.handler = httpsChatHandler;
    httpd_register_uri_handler(httpsServer, &chat);
    httpd_uri_t rst = {};
    rst.uri = "/api/reset";
    rst.method = HTTP_POST;
    rst.handler = httpsResetHandler;
    httpd_register_uri_handler(httpsServer, &rst);
    httpd_uri_t clr = {};
    clr.uri = "/api/clear";
    clr.method = HTTP_POST;
    clr.handler = httpsClearHandler;
    httpd_register_uri_handler(httpsServer, &clr);
    httpd_uri_t mdl = {};
    mdl.uri = "/api/model";
    mdl.method = HTTP_POST;
    mdl.handler = httpsModelHandler;
    httpd_register_uri_handler(httpsServer, &mdl);
    httpd_uri_t pget = {}; pget.uri = "/api/prefs"; pget.method = HTTP_GET; pget.handler = httpsPrefsGetHandler;
    httpd_register_uri_handler(httpsServer, &pget);
    httpd_uri_t ppost = {}; ppost.uri = "/api/prefs"; ppost.method = HTTP_POST; ppost.handler = httpsPrefsPostHandler;
    httpd_register_uri_handler(httpsServer, &ppost);
    httpd_uri_t dget = {}; dget.uri = "/api/drive"; dget.method = HTTP_GET; dget.handler = httpsDriveGetHandler;
    httpd_register_uri_handler(httpsServer, &dget);
    httpd_uri_t dpost = {}; dpost.uri = "/api/drive"; dpost.method = HTTP_POST; dpost.handler = httpsDrivePostHandler;
    httpd_register_uri_handler(httpsServer, &dpost);
    httpd_uri_t tpost = {}; tpost.uri = "/api/token"; tpost.method = HTTP_POST; tpost.handler = httpsTokenPostHandler;
    httpd_register_uri_handler(httpsServer, &tpost);
    httpd_uri_t odone = {}; odone.uri = "/oauth-done"; odone.method = HTTP_GET; odone.handler = httpsOAuthDoneHandler;
    httpd_register_uri_handler(httpsServer, &odone);
    httpd_uri_t kget = {}; kget.uri = "/api/keys"; kget.method = HTTP_GET; kget.handler = httpsKeysGetHandler;
    httpd_register_uri_handler(httpsServer, &kget);
    httpd_uri_t kpost = {}; kpost.uri = "/api/keys"; kpost.method = HTTP_POST; kpost.handler = httpsKeysPostHandler;
    httpd_register_uri_handler(httpsServer, &kpost);
    httpd_uri_t spost = {}; spost.uri = "/api/sessions"; spost.method = HTTP_POST; spost.handler = httpsSessionsPostHandler;
    httpd_register_uri_handler(httpsServer, &spost);
    httpd_uri_t portpost = {}; portpost.uri = "/api/portals"; portpost.method = HTTP_POST; portpost.handler = httpsPortalsPostHandler;
    httpd_register_uri_handler(httpsServer, &portpost);
    httpd_uri_t streamget = {}; streamget.uri = "/api/stream"; streamget.method = HTTP_GET; streamget.handler = httpsStreamGetHandler;
    httpd_register_uri_handler(httpsServer, &streamget);
    httpd_uri_t streampost = {}; streampost.uri = "/api/stream"; streampost.method = HTTP_POST; streampost.handler = httpsStreamPostHandler;
    httpd_register_uri_handler(httpsServer, &streampost);
    httpd_uri_t wapost = {}; wapost.uri = "/api/whatsapp"; wapost.method = HTTP_POST; wapost.handler = httpsWhatsappPostHandler;
    httpd_register_uri_handler(httpsServer, &wapost);
    httpd_uri_t socpost = {}; socpost.uri = "/api/meta-social"; socpost.method = HTTP_POST; socpost.handler = httpsMetaSocialPostHandler;
    httpd_register_uri_handler(httpsServer, &socpost);
    httpd_uri_t mcppost = {}; mcppost.uri = "/api/mcp"; mcppost.method = HTTP_POST; mcppost.handler = httpsMcpPostHandler;
    httpd_register_uri_handler(httpsServer, &mcppost);
    httpd_uri_t imgpost = {}; imgpost.uri = "/api/images"; imgpost.method = HTTP_POST; imgpost.handler = httpsImagesPostHandler;
    httpd_register_uri_handler(httpsServer, &imgpost);
    httpd_uri_t voicepost = {}; voicepost.uri = "/api/voice"; voicepost.method = HTTP_POST; voicepost.handler = httpsVoicePostHandler;
    httpd_register_uri_handler(httpsServer, &voicepost);
    httpd_uri_t mapspost = {}; mapspost.uri = "/api/maps"; mapspost.method = HTTP_POST; mapspost.handler = httpsMapsPostHandler;
    httpd_register_uri_handler(httpsServer, &mapspost);
    httpd_uri_t docjobpost = {}; docjobpost.uri = "/api/doc-job"; docjobpost.method = HTTP_POST; docjobpost.handler = httpsDocJobPostHandler;
    httpd_register_uri_handler(httpsServer, &docjobpost);
    httpd_uri_t adstxt = {}; adstxt.uri = "/ads.txt"; adstxt.method = HTTP_GET; adstxt.handler = httpsAdsTxtHandler;
    httpd_register_uri_handler(httpsServer, &adstxt);
    httpd_uri_t ndisc = {}; ndisc.uri = "/api/net/discover"; ndisc.method = HTTP_POST; ndisc.handler = httpsNetDiscoverHandler;
    httpd_register_uri_handler(httpsServer, &ndisc);
    httpd_uri_t ndlna = {}; ndlna.uri = "/api/net/dlna"; ndlna.method = HTTP_POST; ndlna.handler = httpsNetDlnaHandler;
    httpd_register_uri_handler(httpsServer, &ndlna);
    httpd_uri_t ninsp = {}; ninsp.uri = "/api/net/inspect"; ninsp.method = HTTP_POST; ninsp.handler = httpsNetInspectHandler;
    httpd_register_uri_handler(httpsServer, &ninsp);
    httpd_uri_t wdiag = {}; wdiag.uri = "/api/wifi/diag"; wdiag.method = HTTP_GET; wdiag.handler = httpsWifiDiagHandler;
    httpd_register_uri_handler(httpsServer, &wdiag);
    httpd_uri_t wprofg = {}; wprofg.uri = "/api/wifi/profiles"; wprofg.method = HTTP_GET; wprofg.handler = httpsWifiProfilesGetHandler;
    httpd_register_uri_handler(httpsServer, &wprofg);
    httpd_uri_t wprofp = {}; wprofp.uri = "/api/wifi/profiles"; wprofp.method = HTTP_POST; wprofp.handler = httpsWifiProfilesPostHandler;
    httpd_register_uri_handler(httpsServer, &wprofp);
    httpd_uri_t wroam = {}; wroam.uri = "/api/wifi/roaming/scan"; wroam.method = HTTP_POST; wroam.handler = httpsWifiRoamingScanHandler;
    httpd_register_uri_handler(httpsServer, &wroam);
    httpd_uri_t wroamres = {}; wroamres.uri = "/api/wifi/roaming/results"; wroamres.method = HTTP_GET; wroamres.handler = httpsWifiRoamingResultsHandler;
    httpd_register_uri_handler(httpsServer, &wroamres);
    httpd_uri_t nctx = {}; nctx.uri = "/api/net/context"; nctx.method = HTTP_GET; nctx.handler = httpsNetContextHandler;
    httpd_register_uri_handler(httpsServer, &nctx);
    httpd_uri_t ota = {}; ota.uri = "/api/ota"; ota.method = HTTP_POST; ota.handler = httpsOtaHandler;
    httpd_register_uri_handler(httpsServer, &ota);
    httpd_uri_t kb = {}; kb.uri = "/api/knowledge"; kb.method = HTTP_POST; kb.handler = httpsKnowledgeHandler;
    httpd_register_uri_handler(httpsServer, &kb);
    httpd_uri_t kbimg = {}; kbimg.uri = "/api/knowledge/image"; kbimg.method = HTTP_GET; kbimg.handler = httpsKnowledgeImageHandler;
    httpd_register_uri_handler(httpsServer, &kbimg);
    httpd_uri_t idx = {}; idx.uri = "/index.html"; idx.method = HTTP_GET; idx.handler = httpsRootHandler;
    httpd_register_uri_handler(httpsServer, &idx);
    static const char* LEGAL_ROUTES_HTTPS[] = {
      "/sobre", "/sobre.html", "/contato", "/contato.html",
      "/privacidade", "/privacidade.html", "/cookies", "/cookies.html",
      "/termos", "/termos.html", "/disclaimer", "/disclaimer.html"
    };
    for (size_t i = 0; i < sizeof(LEGAL_ROUTES_HTTPS) / sizeof(LEGAL_ROUTES_HTTPS[0]); i++) {
      httpd_uri_t lg = {};
      lg.uri = LEGAL_ROUTES_HTTPS[i];
      lg.method = HTTP_GET;
      lg.handler = httpsLegalHandler;
      httpd_register_uri_handler(httpsServer, &lg);
    }
    static const char* STATIC_ROUTES_HTTPS[] = {"/robots.txt", "/sitemap.xml", "/favicon.svg"};
    for (size_t i = 0; i < sizeof(STATIC_ROUTES_HTTPS) / sizeof(STATIC_ROUTES_HTTPS[0]); i++) {
      httpd_uri_t stc = {};
      stc.uri = STATIC_ROUTES_HTTPS[i];
      stc.method = HTTP_GET;
      stc.handler = httpsStaticHandler;
      httpd_register_uri_handler(httpsServer, &stc);
    }
    httpd_uri_t ocb = {}; ocb.uri = "/oauth-callback"; ocb.method = HTTP_GET; ocb.handler = httpsOAuthCallbackHandler;
    httpd_register_uri_handler(httpsServer, &ocb);
    httpd_uri_t mocb = {}; mocb.uri = "/mcp/oauth/callback"; mocb.method = HTTP_GET; mocb.handler = httpsMcpOAuthCallbackHandler;
    httpd_register_uri_handler(httpsServer, &mocb);
    httpd_uri_t mocb2 = {}; mocb2.uri = "/oauth/mcp/callback"; mocb2.method = HTTP_GET; mocb2.handler = httpsMcpOAuthCallbackHandler;
    httpd_register_uri_handler(httpsServer, &mocb2);
    httpd_uri_t sessdeep = {}; sessdeep.uri = "/*"; sessdeep.method = HTTP_GET; sessdeep.handler = httpsSessionDeepLinkHandler;
    httpd_register_uri_handler(httpsServer, &sessdeep);
    Serial.printf("[WEB] HTTPS ativo na porta 443 (https://%s/)\n", WiFi.localIP().toString().c_str());
    stationWebStarted = true;
  } else {
    httpsServer = NULL;
    stationWebStarted = false;  // permite nova tentativa no loop
    Serial.printf("[WEB] Falha ao iniciar HTTPS: %d (vou tentar de novo)\n", (int)err);
  }
}

void stopStationWeb() {
  if (!stationWebStarted) return;
  if (httpsServer) {
    httpd_ssl_stop(httpsServer);
    httpsServer = NULL;
  }
  stationWebStarted = false;
}

void registerRoutes() {
  server.on("/", HTTP_GET, handleRoot);
  server.on("/config", HTTP_GET, handleConfig);
  server.on("/api/chat", HTTP_POST, handleChat);
  server.on("/api/knowledge", HTTP_POST, handleKnowledge);
  server.on("/api/scan", HTTP_GET, handleScan);
  server.on("/api/status", HTTP_GET, handleStatus);
  server.on("/api/connect", HTTP_POST, handleConnect);
  server.on("/api/reset", HTTP_POST, handleReset);
  server.on("/index.html", HTTP_GET, handleRoot);
  static const char* LEGAL_ROUTES_LAN[] = {
    "/sobre", "/sobre.html", "/contato", "/contato.html",
    "/privacidade", "/privacidade.html", "/cookies", "/cookies.html",
    "/termos", "/termos.html", "/disclaimer", "/disclaimer.html"
  };
  for (size_t i = 0; i < sizeof(LEGAL_ROUTES_LAN) / sizeof(LEGAL_ROUTES_LAN[0]); i++) {
    server.on(LEGAL_ROUTES_LAN[i], HTTP_GET, handleLegal);
  }
  server.on("/robots.txt", HTTP_GET, handleStatic);
  server.on("/sitemap.xml", HTTP_GET, handleStatic);
  server.on("/favicon.svg", HTTP_GET, handleStatic);
  server.onNotFound(handleNotFound);
}

// ---------------------------------------------------------------------------
// Modos de operacao
// ---------------------------------------------------------------------------
void startPortal() {
  stopStationWeb();
  Serial.println("[WIFI] Entrando em modo de configuracao (AP)");
  portalActive = true;
  switchToSta = false;
  portalOpenedAt = millis();
  portalTouched = false;
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1), IPAddress(255, 255, 255, 0));
  bool ok = WiFi.softAP(AP_SSID, AP_PASS, 1, 0, 4);
  Serial.printf("[WIFI] AP '%s' %s - IP %s\n", AP_SSID, ok ? "ativo" : "FALHOU", WiFi.softAPIP().toString().c_str());
  delay(150);
  dns.start(53, "*", WiFi.softAPIP());
  server.begin();
  Serial.println("[WIFI] Portal HTTP ativo na porta 80");
}

void stopPortal() {
  dns.stop();
  server.stop();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
  portalActive = false;
  switchToSta = false;
  Serial.println("[WIFI] Portal encerrado; operando como estacao (STA)");
}

static void beginWifiCandidate(int idx) {
  if (idx < 0 || idx >= wifiTryCount) return;
  wifiTryIdx = idx;
  wifiTryAt = millis();
  lastWifiReason = 0;
  wifiStaL2Up = false;
  wifiStaL2At = 0;
  wifiDhcpRetried = false;
  const SavedWifi& c = wifiTryList[idx];
  WiFi.mode(WIFI_STA);
  WiFi.disconnect(false, true);
  delay(150);
  applyWifiStaCompat();
  Serial.printf("[WIFI] Tentando rede [%d/%d] '%s'...\n", idx + 1, wifiTryCount, c.ssid.c_str());
  bool isPrimaryEnt = (c.ssid == profile.ssid && profile.security == "enterprise");
  if (c.ssid == profile.ssid && profile.staticIp) {
    IPAddress ip, gw, mask, d1, d2;
    if (ip.fromString(profile.ip) && gw.fromString(profile.gateway) && mask.fromString(profile.netmask)) {
      if (!profile.dns1.length() || !d1.fromString(profile.dns1)) d1 = gw;
      if (!profile.dns2.length() || !d2.fromString(profile.dns2)) d2 = IPAddress(0, 0, 0, 0);
      WiFi.config(ip, gw, mask, d1, d2);
    }
  } else {
    WiFi.config(IPAddress(0, 0, 0, 0), IPAddress(0, 0, 0, 0), IPAddress(0, 0, 0, 0));
  }
  if (isPrimaryEnt) {
    wpa2_auth_method_t method = WPA2_AUTH_PEAP;
    if (profile.eapMethod == "ttls") method = WPA2_AUTH_TTLS;
    else if (profile.eapMethod == "tls") method = WPA2_AUTH_TLS;
    const char* ca = profile.caCert.length() ? profile.caCert.c_str() : NULL;
    const char* cc = profile.clientCert.length() ? profile.clientCert.c_str() : NULL;
    const char* ck = profile.clientKey.length() ? profile.clientKey.c_str() : NULL;
    WiFi.begin(c.ssid.c_str(), method, profile.identity.c_str(), profile.username.c_str(), profile.eapPass.c_str(), ca, cc, ck, true);
  } else {
    WiFi.begin(c.ssid.c_str(), c.pass.length() ? c.pass.c_str() : NULL);
  }
}

void startStation(const String& preferredSsid = "") {
  portalActive = false;
  stationWebStarted = false;
  backendTried = false;
  WiFi.mode(WIFI_STA);
  applyWifiStaCompat();
  // IPv6 fica DESLIGADO de proposito: com SLAAC ativo o DNS passa a devolver
  // AAAA e as conexoes de saida (Supabase/Cloudflare) caem em "connection
  // refused" no IPv6 da operadora, derrubando o backend.
  wifiTryCount = store.loadAll(wifiTryList, WifiStore::MAX_EXTRA + 1);
  if (wifiTryCount == 0 && profile.ssid.length()) {
    wifiTryList[0].ssid = profile.ssid;
    wifiTryList[0].pass = profile.pass;
    wifiTryList[0].primary = true;
    wifiTryCount = 1;
  }
  if (wifiTryCount > 1) {
    if (preferredSsid.length()) {
      for (int i = 1; i < wifiTryCount; i++) {
        if (wifiTryList[i].ssid == preferredSsid) {
          SavedWifi tmp = wifiTryList[i];
          for (int j = i; j > 0; j--) wifiTryList[j] = wifiTryList[j - 1];
          wifiTryList[0] = tmp;
          break;
        }
      }
    } else {
      // Scan rapido 2.4GHz para priorizar a rede salva com melhor sinal (RSSI).
      int found = WiFi.scanNetworks(false, true, false, 160);
      if (found > 0) {
        int bestRssi[WifiStore::MAX_EXTRA + 1];
        for (int i = 0; i < wifiTryCount; i++) bestRssi[i] = -127;
        for (int s = 0; s < found; s++) {
          String ss = WiFi.SSID(s);
          int rs = WiFi.RSSI(s);
          for (int i = 0; i < wifiTryCount; i++) {
            if (wifiTryList[i].ssid == ss && rs > bestRssi[i]) bestRssi[i] = rs;
          }
        }
        WiFi.scanDelete();
        for (int i = 0; i < wifiTryCount - 1; i++) {
          for (int j = i + 1; j < wifiTryCount; j++) {
            if (bestRssi[j] > bestRssi[i]) {
              int tr = bestRssi[i]; bestRssi[i] = bestRssi[j]; bestRssi[j] = tr;
              SavedWifi tw = wifiTryList[i]; wifiTryList[i] = wifiTryList[j]; wifiTryList[j] = tw;
            }
          }
        }
        int vis = 0;
        for (int i = 0; i < wifiTryCount; i++) {
          if (bestRssi[i] > -127) vis++;
        }
        wifiVisibleCount = vis;
        Serial.printf("[WIFI] Scan local: %d/%d rede(s) salva(s) visivel(is); melhor: '%s' (%d dBm)\n",
                      vis, wifiTryCount, wifiTryList[0].ssid.c_str(), bestRssi[0]);
      }
    }
  } else {
    wifiVisibleCount = wifiTryCount;
  }
  beginWifiCandidate(0);
}

// ---------------------------------------------------------------------------
// Botao de reset de fabrica (GPIO0 / BOOT)
// ---------------------------------------------------------------------------
bool factoryResetHeld() {
  if (digitalRead(RESET_PIN) == LOW) {
    if (resetPressedAt == 0) {
      resetPressedAt = millis();
      Serial.println("[RESET] Botao pressionado...");
    } else if (!resetHandled && millis() - resetPressedAt >= RESET_HOLD_MS) {
      resetHandled = true;
      Serial.println("[RESET] Segure 3s confirmado. Apagando credenciais e reiniciando...");
      store.clear();
      delay(150);
      ESP.restart();
    }
    return true;
  }
  resetPressedAt = 0;
  resetHandled = false;
  return false;
}

// ---------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  sbTlsMutex = xSemaphoreCreateRecursiveMutex();
  delay(300);
  printBanner();
  WiFi.onEvent([](WiFiEvent_t event, WiFiEventInfo_t info) {
    if (event == ARDUINO_EVENT_WIFI_STA_CONNECTED) {
      wifiStaL2Up = true;
      wifiStaL2At = millis();
      wifiDhcpRetried = false;
      Serial.printf("[WIFI] Associado L2! Ch=%u BSSID=%02X:%02X:%02X:%02X:%02X:%02X (aguardando DHCP...)\n",
                    (unsigned)info.wifi_sta_connected.channel,
                    info.wifi_sta_connected.bssid[0], info.wifi_sta_connected.bssid[1],
                    info.wifi_sta_connected.bssid[2], info.wifi_sta_connected.bssid[3],
                    info.wifi_sta_connected.bssid[4], info.wifi_sta_connected.bssid[5]);
    } else if (event == ARDUINO_EVENT_WIFI_STA_GOT_IP) {
      Serial.printf("[WIFI] DHCP OK! IP=%s GW=%s\n", WiFi.localIP().toString().c_str(), WiFi.gatewayIP().toString().c_str());
    } else if (event == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
      wifiStaL2Up = false;
      lastWifiReason = info.wifi_sta_disconnected.reason;
      Serial.printf("[WIFI] Desconectado reason=%u\n", (unsigned)lastWifiReason);
    }
  });
  pinMode(RESET_PIN, INPUT_PULLUP);
  registerRoutes();
  bootMillis = millis();
  loadUserPrefs();

  bool hasProfile = loadProfile(profile);
  if (hasProfile) {
    Serial.printf("[WIFI] Perfil salvo encontrado: '%s'\n", profile.ssid.c_str());
    startStation();
  } else {
    Serial.println("[WIFI] Nenhuma rede salva (primeiro boot ou apos reset).");
    startPortal();
  }
}

void loop() {
  factoryResetHeld();

  if (portalActive) {
    dns.processNextRequest();
    server.handleClient();
    // Se a rede salva voltou e o usuario nao esta reconfigurando, fecha o portal
    // (evita ficar preso no AP depois de uma queda breve de Wi-Fi).
    if (!portalTouched && profile.ssid.length() && WiFi.status() == WL_CONNECTED &&
        (int32_t)(millis() - portalOpenedAt) >= 30000) {
      Serial.println("[WIFI] Estacao reconectou; encerrando o portal de configuracao.");
      stopPortal();
      backendTried = false;
      lastHeartbeat = millis();
      return;
    }
    if (switchToSta && (int32_t)(millis() - switchAt) >= 0) {
      Serial.println("[WIFI] Reiniciando para operar como estacao...");
      stopPortal();
      delay(100);
      ESP.restart();
    }
    return;
  }

  // Troca de rede solicitada pelo admin via /api/wifi/profiles (com auto-failover)
  if (wifiSwitchPending && (int32_t)(millis() - wifiSwitchAt) >= 0) {
    wifiSwitchPending = false;
    String tgt = wifiSwitchTarget;
    wifiSwitchTarget = "";
    Serial.printf("[WIFI] Alternando para rede '%s' (com failover para redes salvas)...\n", tgt.c_str());
    stopStationWeb();
    backendReady = false;
    disconnectedAt = millis();
    startStation(tgt);
    return;
  }

  // Modo estacao (somente HTTPS na porta 443)
  static wl_status_t last = WL_IDLE_STATUS;
  wl_status_t now = WiFi.status();
  if (now != last) {
    last = now;
    if (now == WL_CONNECTED) {
      everConnected = true;
      disconnectedAt = 0;
      Serial.printf("[WIFI] Conectado a '%s' Ch=%d IP=%s RSSI=%d dBm\n", WiFi.SSID().c_str(), (int)WiFi.channel(), WiFi.localIP().toString().c_str(), (int)WiFi.RSSI());
      startStationWeb();
      if (!backendTried) {
        backendTried = true;
        bgTlsBusy = true;
        loadDeviceToken();
        if (!fetchDeviceConfig()) Serial.println("[API] backend indisponivel no momento; o agente tentara de novo ao receber mensagem");
        bgTlsBusy = false;
      }
    } else {
      if (everConnected && disconnectedAt == 0) disconnectedAt = millis();
      Serial.printf("[WIFI] Status: %d\n", (int)now);
      stopStationWeb();
      backendReady = false;
    }
  }

  // Se associou em L2 mas nao recebeu IP em 4.5s (comum em repetidores/bridges TP-Link),
  // reinicia o cliente DHCP para forcar um novo DHCP DISCOVER com a bridge ja estabilizada.
  if (now != WL_CONNECTED && wifiStaL2Up && !wifiDhcpRetried &&
      wifiStaL2At > 0 && (int32_t)(millis() - wifiStaL2At) >= 4500) {
    wifiDhcpRetried = true;
    esp_netif_t* netif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
    if (netif) {
      Serial.println("[WIFI] L2 ativo sem IP em 4.5s; reenviando DHCP DISCOVER...");
      esp_netif_dhcpc_stop(netif);
      delay(60);
      esp_netif_dhcpc_start(netif);
    }
  }

  // Failover automatico entre redes salvas: prioriza apenas as redes salvas visiveis na localidade atual
  uint32_t tryLimitMs = wifiStaL2Up ? 16000UL : 12000UL;
  int poolSize = (wifiVisibleCount > 0 && wifiVisibleCount <= wifiTryCount) ? wifiVisibleCount : wifiTryCount;
  if (now != WL_CONNECTED && poolSize > 1 && (int32_t)(millis() - wifiTryAt) >= (int32_t)tryLimitMs) {
    int nextIdx = (wifiTryIdx + 1) % poolSize;
    Serial.printf("[WIFI] Rede '%s' %s (reason=%u); tentando failover para '%s'...\n",
                  wifiTryList[wifiTryIdx].ssid.c_str(),
                  wifiStaL2Up ? "associou L2 mas nao recebeu IP via DHCP em 16s" : "indisponivel/sem handshake",
                  (unsigned)lastWifiReason,
                  wifiTryList[nextIdx].ssid.c_str());
    beginWifiCandidate(nextIdx);
  }

  // Atualiza o catalogo a cada SB_SYNC_INTERVAL_H horas de operacao: o backend
  // sincroniza os "Free Endpoint" da NVIDIA quando a ultima sync esta vencida.
  if (now == WL_CONNECTED && backendReady && !agentBusy && !bgTlsBusy && !sbTlsActive &&
      (millis() - lastConfigRefresh) >= (uint32_t)SB_SYNC_INTERVAL_H * 3600000UL) {
    Serial.println("[API] atualizando catalogo de modelos (intervalo de sync)");
    bgTlsBusy = true;
    fetchDeviceConfig();
    bgTlsBusy = false;
  }

  // Garante o servidor HTTPS ativo enquanto houver conexao
  if (now == WL_CONNECTED && !stationWebStarted && (int32_t)(millis() - lastWebTry) >= 5000) {
    lastWebTry = millis();
    startStationWeb();
  }

  // Reabre o portal apenas se nunca conectou no boot (apos tentar todas as redes salvas), ou apos 60 s sem rede
  uint32_t bootGrace = wifiTryCount > 1 ? (uint32_t)wifiTryCount * 14000UL + 6000UL : STA_CONNECT_TIMEOUT_MS;
  bool semRede = !everConnected
      ? (millis() - bootMillis > bootGrace)
      : (disconnectedAt > 0 && (int32_t)(millis() - disconnectedAt) >= 60000);
  if (now != WL_CONNECTED && semRede) {
    Serial.println("[WIFI] Sem conexao persistente. Reabrindo portal de configuracao.");
    WiFi.disconnect(false, false);
    queueLog("warn", "sem rede por 60s; portal reaberto");
    startPortal();
    return;
  }

  if (now == WL_CONNECTED) {
    wifiRoamingPollUdp();
  }

  if (now == WL_CONNECTED && !agentBusy && !bgTlsBusy && !sbTlsActive && deviceToken.length() &&
      millis() - lastHeartbeat > 300000) {
    sendHeartbeat();
  }
}
