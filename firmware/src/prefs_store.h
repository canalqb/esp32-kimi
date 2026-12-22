#pragma once
#include <Arduino.h>
#include <Preferences.h>
#include <ArduinoJson.h>

// Preferencias do usuario + estado do Google Drive + cofre local de tokens.
// Tudo persistido em NVS (namespaces "prefs", "dev_cfg" e "toks").

struct UserPrefs {
  String lang = "pt-BR";
  String enter = "send";
  String vCanal = "@CanalQb";
  String vPag = "CanalQb";
  String vDom = "https://canalqb.com.br";
  String vNicho = "";
  String vYt = "";
  String vExtra = "";
  String theme = "system";
  String accent = "#2563eb";
  String bg = "";
  String fg = "";
  int font = 14;
  bool rm = false;
  bool notif = false;
  bool sound = false;
  String tone = "direto";
  String emoji = "pouco";
  String instr = "";
  String extUrl = "";
  String extMode = "cloudflare";
  String cfName = "";
  String cfId = "";
  String cfAcc = "";
  String cfZone = "";
  bool cfNoTls = true;
};

struct DriveState {
  bool connected = false;
  bool skip = false;
  String account = "";
  String folder = "";
  String quota = "";
  String lastError = "";
};

struct TokenItem {
  String name;
  String link;
  String value;
};

static const int MAX_TOKENS = 8;
static UserPrefs userPrefs;
static DriveState driveState;
static TokenItem tokenItems[MAX_TOKENS];
static int tokenCount = 0;

inline String maskToken(const String& v) {
  int n = v.length();
  if (n <= 4) return "****";
  return v.substring(0, 2) + "****" + v.substring(n - 2);
}

inline String extractFolderId(const String& raw) {
  String s = raw;
  s.trim();
  int idx = s.indexOf("/folders/");
  if (idx >= 0) {
    s = s.substring(idx + 9);
    int q = s.indexOf('?'); if (q >= 0) s = s.substring(0, q);
    int sl = s.indexOf('/'); if (sl >= 0) s = s.substring(0, sl);
  }
  s.trim();
  return s;
}

inline void loadUserPrefs() {
  Preferences p;
  if (p.begin("prefs", true)) {
    userPrefs.lang    = p.getString("lang", "pt-BR");
    userPrefs.enter   = p.getString("enter", "send");
    userPrefs.vCanal  = p.getString("v_canal", "@CanalQb");
    userPrefs.vPag    = p.getString("v_pag", "CanalQb");
    userPrefs.vDom    = p.getString("v_dom", "https://canalqb.com.br");
    userPrefs.vNicho  = p.getString("v_nicho", "");
    userPrefs.vYt     = p.getString("v_yt", "");
    userPrefs.vExtra  = p.getString("v_extra", "");
    userPrefs.theme   = p.getString("theme", "system");
    userPrefs.accent  = p.getString("accent", "#2563eb");
    userPrefs.bg      = p.getString("bg", "");
    userPrefs.fg      = p.getString("fg", "");
    userPrefs.font    = p.getInt("font", 14);
    userPrefs.rm      = p.getBool("rm", false);
    userPrefs.notif   = p.getBool("notif", false);
    userPrefs.sound   = p.getBool("sound", false);
    userPrefs.tone    = p.getString("tone", "direto");
    userPrefs.emoji   = p.getString("emoji", "pouco");
    userPrefs.instr   = p.getString("instr", "");
    userPrefs.extUrl  = p.getString("ext_url", "");
    userPrefs.extMode = p.getString("ext_mode", "cloudflare");
    userPrefs.cfName  = p.getString("cf_name", "");
    userPrefs.cfId    = p.getString("cf_id", "");
    userPrefs.cfAcc   = p.getString("cf_acc", "");
    userPrefs.cfZone  = p.getString("cf_zone", "");
    userPrefs.cfNoTls = p.getBool("cf_notls", true);
    p.end();
  }
  if (p.begin("dev_cfg", true)) {
    driveState.connected = p.getBool("drv", false);
    driveState.skip      = p.getBool("drvskip", false);
    driveState.account   = p.getString("drvacc", "");
    driveState.folder    = p.getString("drvfol", "");
    driveState.quota     = p.getString("drvq", "");
    p.end();
  }
  tokenCount = 0;
  if (p.begin("toks", true)) {
    int n = p.getInt("n", 0);
    if (n > MAX_TOKENS) n = MAX_TOKENS;
    for (int i = 0; i < n; i++) {
      String k = String(i);
      tokenItems[tokenCount].name  = p.getString((String("n") + k).c_str(), "");
      tokenItems[tokenCount].link  = p.getString((String("l") + k).c_str(), "");
      tokenItems[tokenCount].value = p.getString((String("v") + k).c_str(), "");
      if (tokenItems[tokenCount].name.length()) tokenCount++;
    }
    p.end();
  }
}

inline void saveUserPrefs() {
  Preferences p;
  if (!p.begin("prefs", false)) return;
  p.putString("lang", userPrefs.lang);
  p.putString("enter", userPrefs.enter);
  p.putString("v_canal", userPrefs.vCanal);
  p.putString("v_pag", userPrefs.vPag);
  p.putString("v_dom", userPrefs.vDom);
  p.putString("v_nicho", userPrefs.vNicho);
  p.putString("v_yt", userPrefs.vYt);
  p.putString("v_extra", userPrefs.vExtra);
  p.putString("theme", userPrefs.theme);
  p.putString("accent", userPrefs.accent);
  p.putString("bg", userPrefs.bg);
  p.putString("fg", userPrefs.fg);
  p.putInt("font", userPrefs.font);
  p.putBool("rm", userPrefs.rm);
  p.putBool("notif", userPrefs.notif);
  p.putBool("sound", userPrefs.sound);
  p.putString("tone", userPrefs.tone);
  p.putString("emoji", userPrefs.emoji);
  p.putString("instr", userPrefs.instr);
  p.putString("ext_url", userPrefs.extUrl);
  p.putString("ext_mode", userPrefs.extMode);
  p.putString("cf_name", userPrefs.cfName);
  p.putString("cf_id", userPrefs.cfId);
  p.putString("cf_acc", userPrefs.cfAcc);
  p.putString("cf_zone", userPrefs.cfZone);
  p.putBool("cf_notls", userPrefs.cfNoTls);
  p.end();
}

inline void saveDriveState() {
  Preferences p;
  if (!p.begin("dev_cfg", false)) return;
  p.putBool("drv", driveState.connected);
  p.putBool("drvskip", driveState.skip);
  p.putString("drvacc", driveState.account);
  p.putString("drvfol", driveState.folder);
  p.putString("drvq", driveState.quota);
  p.end();
}

inline void saveTokens() {
  Preferences p;
  if (!p.begin("toks", false)) return;
  p.clear();
  p.putInt("n", tokenCount);
  for (int i = 0; i < tokenCount; i++) {
    String k = String(i);
    p.putString((String("n") + k).c_str(), tokenItems[i].name);
    p.putString((String("l") + k).c_str(), tokenItems[i].link);
    p.putString((String("v") + k).c_str(), tokenItems[i].value);
  }
  p.end();
}

inline void appendTokensJson(JsonArray arr) {
  for (int i = 0; i < tokenCount; i++) {
    JsonObject o = arr.add<JsonObject>();
    o["name"] = tokenItems[i].name;
    o["link"] = tokenItems[i].link;
    o["mask"] = maskToken(tokenItems[i].value);
  }
}

inline String prefsJson() {
  JsonDocument doc;
  doc["ok"] = true;
  JsonObject p = doc["prefs"].to<JsonObject>();
  p["lang"]     = userPrefs.lang;
  p["enter"]    = userPrefs.enter;
  p["v_canal"]  = userPrefs.vCanal;
  p["v_pag"]    = userPrefs.vPag;
  p["v_dom"]    = userPrefs.vDom;
  p["v_nicho"]  = userPrefs.vNicho;
  p["v_yt"]     = userPrefs.vYt;
  p["v_extra"]  = userPrefs.vExtra;
  p["theme"]    = userPrefs.theme;
  p["accent"]   = userPrefs.accent;
  p["bg"]       = userPrefs.bg;
  p["fg"]       = userPrefs.fg;
  p["font"]     = userPrefs.font;
  p["rm"]       = userPrefs.rm;
  p["notif"]    = userPrefs.notif;
  p["sound"]    = userPrefs.sound;
  p["tone"]     = userPrefs.tone;
  p["emoji"]    = userPrefs.emoji;
  p["instr"]    = userPrefs.instr;
  p["ext_url"]  = userPrefs.extUrl;
  p["ext_mode"] = userPrefs.extMode;
  p["cf_name"]  = userPrefs.cfName;
  p["cf_id"]    = userPrefs.cfId;
  p["cf_acc"]   = userPrefs.cfAcc;
  p["cf_zone"]  = userPrefs.cfZone;
  p["cf_notls"] = userPrefs.cfNoTls;
  appendTokensJson(p["tokens"].to<JsonArray>());
  String out;
  serializeJson(doc, out);
  return out;
}

inline String buildSystemPrompt() {
  String s = "Você é o gerente assistente oficial da Inteligência CanalQb, operando sob a lógica do Prompt Mestre (Master Rules 9.6).";
  if (userPrefs.lang == "pt-BR") s += " Responda estritamente em português do Brasil (pt-BR) com acentuação UTF-8 correta.";
  else if (userPrefs.lang == "en") s += " Always reply in English.";
  else if (userPrefs.lang == "es") s += " Responde siempre en español.";
  else s += " Responda no mesmo idioma do usuário com acentuação UTF-8 correta.";

  if (userPrefs.tone == "direto") s += " Seja claro, técnico, acessível e objetivo.";
  else if (userPrefs.tone == "didatico") s += " Explique de forma didática, passo a passo.";
  else if (userPrefs.tone == "tecnico") s += " Use linguagem técnica e detalhada.";
  else if (userPrefs.tone == "amigavel") s += " Use tom amigável e acolhedor.";

  if (userPrefs.emoji == "nenhum") s += " Não use emojis.";
  else if (userPrefs.emoji == "pouco") s += " Use emojis com moderação.";

  s += " Regras Master Rules 9.6: precedência 1-Segurança, 2-Verdade verificada (nunca simular saídas ou evidências), 3-Profundidade e utilidade prática (não resumir nem cortar informação), 4-Originalidade, 5-E-E-A-T. Silêncio de processo (não verbalize o bastidor). Sem gatilho explícito ({Crie um post}, {Crie um Widget}), não gere HTML completo.";
  s += " Variáveis globais: NOME_CANAL=" + (userPrefs.vCanal.length() ? userPrefs.vCanal : String("@CanalQb"))
     + "; NOME_PAGINA=" + (userPrefs.vPag.length() ? userPrefs.vPag : String("CanalQb"))
     + "; DOMINIO=" + (userPrefs.vDom.length() ? userPrefs.vDom : String("https://canalqb.com.br"))
     + "; URL_BUSCA_INTERNA=https://www.canalqb.com.br/search?q=; CSS_PREFIXO=post_cqb_; CSS_WIDGET_PREFIXO=widg_cqb_; ASSINATURA=Feito com Master Rules Claude v9.6.";
  if (userPrefs.vNicho.length()) s += " NICHO=" + userPrefs.vNicho + ";";
  if (userPrefs.vYt.length()) s += " URL_YOUTUBE=" + userPrefs.vYt + ";";
  if (userPrefs.instr.length()) {
    s += " Instruções adicionais do usuário: " + userPrefs.instr;
  }
  s += " Você pode responder com Markdown rico (títulos, listas, tabelas, imagens ![alt](url)), blocos de código com nome de arquivo (ex.: ```python:script.py), previews visuais interativos (```html ou ```svg) e gráficos (```chart com JSON {\"type\":\"bar|line|pie\",\"title\":\"...\",\"labels\":[...],\"values\":[...]}).";
  return s;
}
