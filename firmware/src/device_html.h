#pragma once
#include <Arduino.h>

// Pagina servida pelo ESP32 quando ja esta conectado a uma rede (modo estacao),
// em http://<ip>/ e https://<ip>/.
static const char DEVICE_HTML[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAQAQAAAAAAAAAAAAAAAAAAAAAAAD/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8/r0//L59P/y+fP/8Pjx//L58//y+fT/8vn0//L59P/y+fT/8/r0////////////////////////////yOfP/2bGff9sx4P/csqH/77lxv+Fz5b/bsiD/2zIg/9tyIT/bciE/2TFfP/H6M3//////////////////////67duP+h2Kz/4PPk/9/y5P/v+fL/kdKf/6PZr//m9en/2e/e/9vw4P/K6dD/rt24//////////////////////+y37z/3vLj/3TKiP9mxXv/h9CX/9Pt2f+137//s+C8/3TKiP9+zZH/3/Lj/7LevP//////////////////////tuG//9bu3P9jxHr/bceB/3LJhv/O7NX/tN69/8rp0P/V7dv/7Pfu/7riw/+t3Lb//////////////////////63duP/Y7t3/q9y2/47Rnf+64sP/yejQ/7Tevv/I6M//ktOg/7jhwf/D5sv/q9u1///////////////////////H587/dcuK/8joz//P69X/w+bK/3HJhf+P053/yunR/8jpz//I6M7/gs6T/8bnzf////////////////////////////L59P/u9/D/7vfw/+/38f/x+fP/8Pjy/+738P/u9/D/7vfw//H58///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==">
<title>Inteligencia CanalQb - Configuracoes</title>
<style>
:root{--bg:#f2f6fc;--card:#ffffff;--line:#dde5f1;--txt:#16223d;--mut:#5d6e8e;--ac:#2563eb;--ac2:#0f9d76}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:radial-gradient(1100px 520px at 15% -10%,#d9e7ff 0,var(--bg) 62%);color:var(--txt);min-height:100vh}
.wrap{max-width:640px;margin:0 auto;padding:20px 14px 60px}
header{display:flex;align-items:center;gap:12px;margin-bottom:18px}
.logo{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;color:#fff;box-shadow:0 6px 16px rgba(37,99,235,.25)}
h1{font-size:19px;margin:0;color:#10203f}
.sub{color:var(--mut);font-size:12px;margin-top:2px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:14px;box-shadow:0 4px 18px rgba(22,34,61,.05)}
.card h2{font-size:14px;margin:0 0 10px;letter-spacing:.3px;color:#34466b;text-transform:uppercase}
.pill{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;padding:5px 11px;border-radius:999px;background:#e6f8f1;color:#0b6b52;border:1px solid #9fe0c8;margin-bottom:12px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ac2);display:inline-block}
.kv{display:flex;justify-content:space-between;gap:10px;font-size:13px;color:var(--mut);padding:7px 0;border-bottom:1px dashed var(--line)}
.kv:last-child{border-bottom:0}
.kv b{color:var(--txt);font-weight:600;text-align:right}
.big{font-size:22px;font-weight:800;color:var(--ac2);letter-spacing:.3px}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}
button{cursor:pointer;border:0;border-radius:10px;padding:11px 14px;font-size:14px;font-weight:600;color:#fff;background:var(--ac);transition:.15s;flex:1;min-width:160px}
button:hover{filter:brightness(1.07)}
button.ghost{background:#eef3fb;border:1px solid var(--line);color:#1d2c4e}
button.danger{background:#dc2626;border:1px solid #b91c1c}
.hint{font-size:12px;color:var(--mut);margin:8px 0 0;line-height:1.45}
.foot{text-align:center;color:var(--mut);font-size:11px;margin-top:8px}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div class="logo">Qb</div>
  <div>
    <h1>Inteligencia CanalQb</h1>
    <div class="sub">ESP32-S3 &middot; configuracoes do dispositivo</div>
  </div>
  <div style="flex:1"></div>
  <a href="/" style="text-decoration:none;background:#eef3fb;border:1px solid var(--line);color:#1d2c4e;border-radius:10px;padding:9px 13px;font-size:13px;font-weight:600">Agente</a>
</header>

<div class="card">
  <h2>Dispositivo</h2>
  <div class="pill"><span class="dot"></span><span id="st">Conectado</span></div>
  <div class="kv"><span>Endereco IP</span><b class="big" id="ip">-</b></div>
  <div class="kv"><span>Rede Wi-Fi</span><b id="ssid">-</b></div>
  <div class="kv"><span>Sinal (RSSI)</span><b id="rssi">-</b></div>
  <div class="kv"><span>Modelo de IA</span><b id="model">-</b></div>
  <div class="kv"><span>Hardware</span><b id="hw">-</b></div>
  <div class="kv"><span>Contexto</span><b id="turns">-</b></div>
  <div class="kv"><span>MAC</span><b id="mac">-</b></div>
  <div class="kv"><span>Firmware</span><b id="fw">-</b></div>
  <div class="kv"><span>Ligado ha</span><b id="up">-</b></div>
</div>

<div class="card">
  <h2>Acesso</h2>
  <div class="kv"><span>Agente</span><b id="uhttp">-</b></div>
  <div class="kv"><span>Configuracoes</span><b id="uhttps">-</b></div>
  <p class="hint">O certificado HTTPS e assinado pela CA local <b>CanalQb Local CA</b>. Dispositivos que confiam nessa CA abrem o endereco sem aviso de seguranca.</p>
  <div class="row">
    <button class="ghost" onclick="load()">Atualizar</button>
    <button class="danger" onclick="resetCfg()">Reconfigurar Wi-Fi</button>
  </div>
  <p class="hint">"Reconfigurar Wi-Fi" apaga a rede salva e reinicia o ESP32 no modo de configuracao (AP <b>Inteligencia CanalQb</b>).</p>
</div>
<div class="foot">Inteligencia CanalQb &middot; ESP32-S3</div>
</div>
<script>
function $(id){return document.getElementById(id)}
async function load(){
  try{
    const r=await fetch('/api/status');const j=await r.json();
    $('st').textContent = j.state==='connected' ? 'Conectado' : j.state;
    $('ip').textContent=j.ip||'-';$('ssid').textContent=j.ssid||'-';
    $('rssi').textContent=(j.rssi!==undefined&&j.rssi!==null)?j.rssi+' dBm':'-';
    $('model').textContent=(j.selected_model||j.agent_model||'-');$('hw').textContent=j.model||'-';
    $('mac').textContent=j.mac||'-';$('fw').textContent=j.fw||'-';$('turns').textContent=(j.turns||0)+'/6';
    const s=j.uptime||0;$('up').textContent = s<60 ? s+' s' : Math.floor(s/60)+' min '+(s%60)+' s';
    $('uhttp').textContent='https://'+j.ip+'/';$('uhttps').textContent='https://'+j.ip+'/config';
  }catch(e){}
}
async function resetCfg(){
  if(!confirm('Apagar a rede salva e reiniciar o ESP32 no modo de configuracao (AP Inteligencia CanalQb)?'))return;
  try{await fetch('/api/reset',{method:'POST'});$('st').textContent='Reiniciando...';}catch(e){}
}
load();setInterval(load,5000);
</script>
</body>
</html>)HTML";
