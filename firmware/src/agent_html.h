#pragma once
#include <Arduino.h>

// Pagina do AGENTE (servida em / no modo estacao, via http e https).
static const char AGENT_HTML[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAQAQAAAAAAAAAAAAAAAAAAAAAAAD/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8/r0//L59P/y+fP/8Pjx//L58//y+fT/8vn0//L59P/y+fT/8/r0////////////////////////////yOfP/2bGff9sx4P/csqH/77lxv+Fz5b/bsiD/2zIg/9tyIT/bciE/2TFfP/H6M3//////////////////////67duP+h2Kz/4PPk/9/y5P/v+fL/kdKf/6PZr//m9en/2e/e/9vw4P/K6dD/rt24//////////////////////+y37z/3vLj/3TKiP9mxXv/h9CX/9Pt2f+137//s+C8/3TKiP9+zZH/3/Lj/7LevP//////////////////////tuG//9bu3P9jxHr/bceB/3LJhv/O7NX/tN69/8rp0P/V7dv/7Pfu/7riw/+t3Lb//////////////////////63duP/Y7t3/q9y2/47Rnf+64sP/yejQ/7Tevv/I6M//ktOg/7jhwf/D5sv/q9u1///////////////////////H587/dcuK/8joz//P69X/w+bK/3HJhf+P053/yunR/8jpz//I6M7/gs6T/8bnzf////////////////////////////L59P/u9/D/7vfw/+/38f/x+fP/8Pjy/+738P/u9/D/7vfw//H58///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==">
<title>Inteligencia CanalQb - Agente</title>
<style>
:root{--bg:#f2f6fc;--card:#ffffff;--line:#dde5f1;--txt:#16223d;--mut:#5d6e8e;--ac:#2563eb;--ac2:#0f9d76}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:radial-gradient(1100px 520px at 15% -10%,#d9e7ff 0,var(--bg) 62%);color:var(--txt);display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line);background:rgba(255,255,255,.85);backdrop-filter:blur(6px)}
.logo{width:40px;height:40px;border-radius:11px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-weight:800;font-size:17px;color:#fff;box-shadow:0 6px 16px rgba(37,99,235,.25)}
h1{font-size:17px;margin:0;color:#10203f}
.sub{color:var(--mut);font-size:12px;margin-top:1px}
.spacer{flex:1}
a.btn{text-decoration:none;background:#eef3fb;border:1px solid var(--line);color:#1d2c4e;border-radius:10px;padding:9px 13px;font-size:13px;font-weight:600}
a.btn:hover{filter:brightness(.97)}
.chat{flex:1;overflow-y:auto;padding:18px 14px 10px}
.msgs{max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:10px}
.msg{max-width:82%;padding:11px 14px;border-radius:16px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-wrap:break-word}
.msg.user{align-self:flex-end;background:var(--ac);color:#fff;border-bottom-right-radius:5px}
.msg.bot{align-self:flex-start;background:#fff;border:1px solid var(--line);color:var(--txt);border-bottom-left-radius:5px;box-shadow:0 2px 8px rgba(22,34,61,.05)}
.msg.err{align-self:flex-start;background:#fdecee;border:1px solid #f5b5bd;color:#9b1c2c}
.msg.typing{color:var(--mut);font-style:italic}
footer{padding:12px 14px 16px;border-top:1px solid var(--line);background:rgba(255,255,255,.9)}
.form{max-width:760px;margin:0 auto;display:flex;gap:10px}
input#q{flex:1;padding:13px 14px;border-radius:12px;border:1px solid var(--line);background:#fff;color:var(--txt);font-size:15px;outline:none}
input#q:focus{border-color:var(--ac);box-shadow:0 0 0 3px rgba(37,99,235,.12)}
select#model{max-width:230px;padding:13px 10px;border-radius:12px;border:1px solid var(--line);background:#fff;color:var(--txt);font-size:13px;outline:none}
button.small{padding:8px 12px;font-size:12px;background:#eef3fb;color:#1d2c4e;border:1px solid var(--line)}
button{cursor:pointer;border:0;border-radius:12px;padding:13px 18px;font-size:14px;font-weight:700;color:#fff;background:var(--ac)}
button:hover{filter:brightness(1.07)}
button:disabled{opacity:.55;cursor:not-allowed}
.info{max-width:760px;margin:8px auto 0;font-size:11px;color:var(--mut);display:flex;gap:12px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:6px;font-weight:600;color:#0b6b52}
.dot{width:7px;height:7px;border-radius:50%;background:var(--ac2);display:inline-block}
</style>
</head>
<body>
<header>
  <div class="logo">Qb</div>
  <div>
    <h1>Inteligencia CanalQb</h1>
    <div class="sub">Agente no ESP32-S3</div>
  </div>
  <div class="spacer"></div>
  <a class="btn" href="/config">Configuracoes</a>
</header>

<div class="chat" id="chat">
  <div class="msgs" id="msgs">
    <div class="msg bot">Ola! Sou o agente da Inteligencia CanalQb. Envie uma mensagem que eu respondo usando a IA configurada no servidor.</div>
  </div>
</div>

<footer>
  <form class="form" onsubmit="send(event)">
    <select id="model" title="Modelo ativo" onchange="pickModel(this.value)"></select>
    <input id="q" placeholder="Digite sua mensagem..." autocomplete="off" maxlength="2000">
    <button id="btn" type="submit">Enviar</button>
  </form>
  <div class="info">
    <span class="pill"><span class="dot"></span><span id="st">Verificando...</span></span>
    <span id="meta"></span>
    <button class="small" id="clear" type="button" onclick="clearChat()">Limpar conversa</button>
  </div>
</footer>

<script>
function $(id){return document.getElementById(id)}
function add(cls,text){
  const d=document.createElement('div');d.className='msg '+cls;d.textContent=text;
  $('msgs').appendChild(d);$('chat').scrollTop=$('chat').scrollHeight;return d;
}
let modelDirty=false;
async function pickModel(m){
  if(!m)return;
  modelDirty=true;
  try{
    const r=await fetch('/api/model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:m})});
    const j=await r.json();
    if(j.ok){$('meta').textContent='modelo ativo: '+j.model}
    else{add('err','Modelo indisponivel: '+(j.error||m))}
  }catch(e){add('err','Falha ao trocar de modelo: '+e)}
  modelDirty=false;
}
async function loadStatus(){
  try{
    const r=await fetch('/api/status');const j=await r.json();
    const sel=$('model');const models=j.models||[];
    if(models.length && sel.options.length!==models.length){
      sel.innerHTML='';
      for(const m of models){const o=document.createElement('option');o.value=m;o.textContent=m;sel.appendChild(o)}
    }
    if(j.selected_model && !modelDirty) sel.value=j.selected_model;
    if(j.state==='connected'){
      $('st').textContent='Online - '+(j.ssid||'');
      $('meta').textContent='IP '+j.ip+' | '+(j.rssi||0)+' dBm | fw '+(j.fw||'?')+' | modelo: '+(j.selected_model||j.agent_model||'...')+' | contexto: '+(j.turns||0)+'/6';
    }else{$('st').textContent=j.state||'offline'}
  }catch(e){$('st').textContent='Sem conexao'}
}
async function clearChat(){
  try{
    await fetch('/api/clear',{method:'POST'});
    $('msgs').innerHTML='<div class="msg bot">Conversa limpa. Envie uma nova mensagem.</div>';
    loadStatus();
  }catch(e){add('err','Falha ao limpar: '+e)}
}
async function send(ev){
  ev.preventDefault();
  const q=$('q');const text=q.value.trim();if(!text)return;
  q.value='';$('btn').disabled=true;
  add('user',text);
  const t=add('bot typing','digitando...');
  try{
    const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:text,model:$('model').value})});
    const j=await r.json();
    t.remove();
    if(j.ok){add('bot',j.reply||'(resposta vazia)');if(j.model)$('meta').textContent='ultimo modelo: '+j.model}
    else{add('err','Erro: '+(j.error||'falha desconhecida'))}
  }catch(e){t.remove();add('err','Falha ao falar com o ESP32: '+e)}
  $('btn').disabled=false;q.focus();
}
$('q').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send(e)}});
loadStatus();setInterval(loadStatus,6000);
</script>
</body>
</html>)HTML";
