#pragma once
#include <Arduino.h>

// Pagina de GATE do Google Drive (servida em / antes do Drive conectado).
// Gerado por firmware/scripts/build_web.py a partir de firmware/web/setup.html.
static const char SETUP_HTML[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAQAQAAAAAAAAAAAAAAAAAAAAAAAD/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8/r0//L59P/y+fP/8Pjx//L58//y+fT/8vn0//L59P/y+fT/8/r0////////////////////////////yOfP/2bGff9sx4P/csqH/77lxv+Fz5b/bsiD/2zIg/9tyIT/bciE/2TFfP/H6M3//////////////////////67duP+h2Kz/4PPk/9/y5P/v+fL/kdKf/6PZr//m9en/2e/e/9vw4P/K6dD/rt24//////////////////////+y37z/3vLj/3TKiP9mxXv/h9CX/9Pt2f+137//s+C8/3TKiP9+zZH/3/Lj/7LevP//////////////////////tuG//9bu3P9jxHr/bceB/3LJhv/O7NX/tN69/8rp0P/V7dv/7Pfu/7riw/+t3Lb//////////////////////63duP/Y7t3/q9y2/47Rnf+64sP/yejQ/7Tevv/I6M//ktOg/7jhwf/D5sv/q9u1///////////////////////H587/dcuK/8joz//P69X/w+bK/3HJhf+P053/yunR/8jpz//I6M7/gs6T/8bnzf////////////////////////////L59P/u9/D/7vfw/+/38f/x+fP/8Pjy/+738P/u9/D/7vfw//H58///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==">
<title>Conectar Google Drive - Inteligencia CanalQb</title>
<style>
:root{--bg:#f2f6fc;--card:#fff;--line:#dde5f1;--txt:#16223d;--mut:#5d6e8e;--ac:#2563eb;--ac2:#0f9d76;--warn:#8a5a00}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--txt);padding:18px}
.wrap{max-width:780px;margin:0 auto}
.top{display:flex;align-items:center;gap:10px;margin-bottom:20px}
.logo{width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;flex:0 0 38px}
.top b{font-size:14px;display:block;line-height:1.2}
.top span{font-size:11px;color:var(--mut)}
.grow{flex:1}
.pill{display:inline-flex;align-items:center;gap:7px;font-size:11px;font-weight:600;padding:7px 11px;border-radius:999px;background:#fdf3e3;border:1px solid #f2d9a8;color:var(--warn);white-space:nowrap}
.pill.ok{background:#e6f8f1;border-color:#9fe0c8;color:#0b6b52}
.dot{width:7px;height:7px;border-radius:50%;background:#d97706;display:inline-block;flex:0 0 7px}
.pill.ok .dot{background:var(--ac2)}
h1{font-size:22px;margin:0 0 6px}
.lead{font-size:13px;color:var(--mut);line-height:1.65;margin:0 0 18px}
.step{display:flex;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:10px}
.step.done{border-color:#9fe0c8;background:#f4fdf9}
.n{width:26px;height:26px;flex:0 0 26px;border-radius:50%;background:#eef3fb;color:#1d2c4e;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center}
.step.done .n{background:var(--ac2);color:#fff}
.body{flex:1;min-width:0}
.body b{font-size:13px}
.body p{font-size:12px;color:var(--mut);line-height:1.6;margin:6px 0}
code{background:#eef3fb;border:1px solid var(--line);border-radius:5px;padding:1px 5px;font-size:11px;font-family:ui-monospace,Consolas,monospace;word-break:break-all}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center}
.btn{border:0;border-radius:11px;padding:11px 16px;font-size:13px;font-weight:700;color:#fff;background:var(--ac);cursor:pointer;font-family:inherit;text-decoration:none;display:inline-block;text-align:center}
.btn:hover{filter:brightness(1.06)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn.ghost{background:#eef3fb;color:#1d2c4e;border:1px solid var(--line)}
input[type=text]{flex:1;min-width:220px;padding:11px 13px;border-radius:11px;border:1px solid var(--line);font-size:13px;font-family:inherit;outline:none;background:#fff;color:var(--txt)}
input[type=text]:focus{border-color:var(--ac);box-shadow:0 0 0 3px rgba(37,99,235,.12)}
.msg{font-size:12px;line-height:1.6;margin:10px 0 0;padding:9px 11px;border-radius:9px;background:#fdecee;border:1px solid #f5b5bd;color:#9b1c2c}
.msg.ok{background:#e6f8f1;border-color:#9fe0c8;color:#0b6b52}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-top:16px}
.card.warn{border-color:#f2d9a8;background:#fffdf7}
.card b{font-size:13px}
.card p{font-size:12px;color:var(--mut);line-height:1.6;margin:6px 0 0}
details{margin-top:16px;font-size:12px;color:var(--mut)}
summary{cursor:pointer;font-weight:600;color:#1d2c4e}
pre{background:#0f1a30;color:#cfe0ff;font-size:10px;border-radius:10px;padding:10px;overflow:auto;max-height:220px;margin:10px 0 0}
.hide{display:none!important}
</style>
</head>
<body>
<div class="wrap">
  <div class="top">
    <div class="logo">Qb</div>
    <div><b>Intelig&ecirc;ncia CanalQb</b><span id="netInfo">verificando a rede...</span></div>
    <div class="grow"></div>
    <span class="pill" id="pill"><span class="dot"></span><span id="pillTxt">Drive n&atilde;o conectado</span></span>
  </div>

  <h1>Conectar o Google Drive</h1>
  <p class="lead">O Wi-Fi j&aacute; est&aacute; configurado. Antes de abrir o agente, autorize o acesso ao Drive: &eacute; l&aacute; que ficam as sess&otilde;es, os projetos, a biblioteca e as suas configura&ccedil;&otilde;es.</p>

  <div class="step" id="s1">
    <div class="n">1</div>
    <div class="body">
      <b>Autorizar a conta Google</b>
      <p>O Google vai pedir permiss&atilde;o para <b>ver, criar e excluir os arquivos que este aplicativo criar</b> (escopo <code>drive.file</code>). O ESP32 n&atilde;o recebe nem guarda esse token: ele fica no servidor.</p>
      <div class="row">
        <button class="btn" id="bAuth" onclick="startAuth()">Conectar Google Drive</button>
        <button class="btn ghost" id="bCheck" onclick="checkNow()">J&aacute; autorizei, verificar</button>
      </div>
      <p class="msg hide" id="authErr"></p>
    </div>
  </div>

  <div class="step" id="s2">
    <div class="n">2</div>
    <div class="body">
      <b>Informar a pasta do Drive</b>
      <p>Cole o link da pasta (ou s&oacute; o ID). Dentro dela o sistema cria <code>CanalQb_AI/</code> com <code>config/</code>, <code>sessoes/</code>, <code>projetos/</code> e <code>biblioteca/</code>.</p>
      <div class="row">
        <input type="text" id="folder" placeholder="https://drive.google.com/drive/folders/..." autocomplete="off" spellcheck="false">
        <button class="btn" onclick="saveFolder()">Salvar pasta</button>
      </div>
      <p class="msg hide" id="folderMsg"></p>
    </div>
  </div>

  <div class="step" id="s3">
    <div class="n">3</div>
    <div class="body">
      <b>Abrir o agente</b>
      <p id="s3txt">Dispon&iacute;vel depois que a conta e a pasta estiverem conectadas.</p>
      <div class="row"><button class="btn" id="bOpen" onclick="location.href='/'" disabled>Abrir o agente</button></div>
    </div>
  </div>

  <div class="card warn">
    <b>N&atilde;o quer conectar agora?</b>
    <p>Sem o Drive o agente conversa normalmente, mas sess&otilde;es, projetos, biblioteca e configura&ccedil;&otilde;es n&atilde;o s&atilde;o salvos: s&oacute; o que est&aacute; dentro do ESP32 funciona, e a p&aacute;gina mostra um aviso permanente.</p>
    <div class="row"><button class="btn ghost" onclick="skipDrive()">Continuar sem Drive (modo limitado)</button></div>
  </div>

  <details>
    <summary>Diagn&oacute;stico da conex&atilde;o</summary>
    <pre id="raw">carregando...</pre>
  </details>
</div>
<script>
function $(id){return document.getElementById(id)}
let st={},busy=false;
function hide(id){$(id).classList.add('hide')}
function show(id,txt,ok){const e=$(id);e.textContent=txt;e.className='msg'+(ok?' ok':'');e.classList.remove('hide')}
function render(){
  const d=st.drive||{},s=st.status||{};
  $('raw').textContent=JSON.stringify(st,null,2);
  const ok=!!d.connected;
  $('pill').className='pill'+(ok?' ok':'');
  $('pillTxt').textContent=ok?'Drive conectado':'Drive n\u00e3o conectado';
  $('s1').className='step'+(ok?' done':'');
  $('s2').className='step'+(d.folder?' done':'');
  $('s3').className='step'+(ok&&d.folder?' done':'');
  if(d.folder)$('folder').value=d.folder;
  $('bOpen').disabled=!(ok&&d.folder);
  if(ok&&d.folder)$('s3txt').textContent='Conta '+(d.account||'autorizada')+' e pasta '+d.folder+' conectadas.';
  else if(ok)$('s3txt').textContent='Falta informar a pasta do Drive (passo 2).';
  else $('s3txt').textContent='Dispon\u00edvel depois que a conta e a pasta estiverem conectadas.';
  if(d.error)show('authErr',d.error,false);else hide('authErr');
  $('netInfo').textContent=(s.ssid?s.ssid+' - ':'')+(s.ip||'')+(s.fw?' - fw '+s.fw:'');
}
async function load(){
  try{const r=await fetch('/api/drive',{cache:'no-store'});st=await r.json()}
  catch(e){st={drive:{error:'falha ao falar com o ESP32: '+e}}}
  render();
}
async function post(body){
  const r=await fetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  return await r.json();
}
let pending=null;
async function startAuth(){
  if(busy)return;
  busy=true;$('bAuth').disabled=true;
  pending=window.open('','_blank');
  try{
    const j=await post({action:'start'});
    if(j.ok&&j.auth_url){
      if(pending)pending.location.href=j.auth_url;else location.href=j.auth_url;
      show('authErr','Tela do Google aberta. Autorize e volte para c\u00e1: a verifica\u00e7\u00e3o \u00e9 autom\u00e1tica a cada 5 segundos.',true);
    }else{
      if(pending)pending.close();
      show('authErr','N\u00e3o foi poss\u00edvel iniciar o login: '+(j.error||'erro desconhecido'),false);
    }
  }catch(e){
    if(pending)pending.close();
    show('authErr','Falha ao falar com o ESP32: '+e,false);
  }
  pending=null;$('bAuth').disabled=false;busy=false;load();
}
async function checkNow(){
  if(busy)return;busy=true;
  try{
    const j=await post({action:'check'});
    if(!j.ok)show('authErr','Verifica\u00e7\u00e3o falhou: '+(j.error||'erro desconhecido'),false);
    else if(!j.connected)show('authErr','O servidor respondeu, mas a conta ainda n\u00e3o est\u00e1 autorizada.',false);
    else hide('authErr');
  }catch(e){show('authErr','Falha ao falar com o ESP32: '+e,false)}
  busy=false;load();
}
async function saveFolder(){
  const v=$('folder').value.trim();
  if(!v){show('folderMsg','Informe o link ou o ID da pasta.',false);return}
  try{
    const j=await post({folder:v});
    if(j.ok){show('folderMsg','Pasta salva: '+(j.folder||v),true);load()}
    else show('folderMsg','N\u00e3o salvou: '+(j.error||'erro desconhecido'),false);
  }catch(e){show('folderMsg','Falha ao falar com o ESP32: '+e,false)}
}
async function skipDrive(){
  try{
    const j=await post({skip:true});
    if(j.ok)location.href='/';else alert('N\u00e3o foi poss\u00edvel continuar: '+(j.error||'erro'));
  }catch(e){alert('Falha ao falar com o ESP32: '+e)}
}
load();
setInterval(function(){if(!busy)load()},5000);
</script>
</body>
</html>
)HTML";
