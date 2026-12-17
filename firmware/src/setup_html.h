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
.omask{position:fixed;inset:0;background:rgba(12,22,40,.55);display:none;align-items:center;justify-content:center;padding:16px;z-index:50}
.omask.on{display:flex}
.obox{background:#fff;border:1px solid var(--line);border-radius:16px;max-width:420px;width:100%;padding:20px;box-shadow:0 20px 55px rgba(10,20,40,.35)}
.obox b{font-size:15px;display:block;margin-bottom:6px}
.obox p{font-size:12.5px;color:var(--mut);line-height:1.55;margin:0 0 14px}
.spin{width:18px;height:18px;border:2.5px solid #dbe5f4;border-top-color:var(--ac);border-radius:50%;animation:sp .8s linear infinite;display:inline-block;vertical-align:middle;margin-right:8px}
@keyframes sp{to{transform:rotate(360deg)}}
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
        <button class="btn ghost" id="bCheck" onclick="checkNow()">Verificar conex&atilde;o</button>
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

<div class="omask" id="omask" role="dialog" aria-modal="true" aria-label="Autorizacao Google">
  <div class="obox">
    <b><span class="spin"></span>Autorizando no Google Drive...</b>
    <p>Conclua o acesso na janela do Google. Assim que voc&ecirc; aprovar, ela fecha sozinha e esta tela atualiza automaticamente.</p>
    <div class="row">
      <button class="btn" onclick="focusPopup()">Trazer janela para frente</button>
      <button class="btn ghost" onclick="cancelOAuth()">Cancelar</button>
    </div>
  </div>
</div>

<script>
function $(id){return document.getElementById(id)}
let st={},busy=false,oauthWin=null,oauthWatch=null;
function hide(id){$(id).classList.add('hide')}
function show(id,txt,ok){const e=$(id);e.textContent=txt;e.className='msg'+(ok?' ok':'');e.classList.remove('hide')}
function render(){
  const d=st.drive||{},s=st.status||{};
  $('raw').textContent=JSON.stringify(st,null,2);
  const ok=!!d.connected;
  $('pill').className='pill'+(ok?' ok':'');
  $('pillTxt').textContent=ok?('Drive conectado'+(d.account?' ('+d.account+')':'')):'Drive n\u00e3o conectado';
  $('s1').className='step'+(ok?' done':'');
  $('s2').className='step'+(d.folder?' done':'');
  $('s3').className='step'+(ok&&d.folder?' done':'');
  if(d.folder&&!$('folder').value)$('folder').value=d.folder;
  $('bOpen').disabled=!(ok&&d.folder);
  if(ok&&d.folder)$('s3txt').textContent='Conta '+(d.account||'autorizada')+' e pasta '+d.folder+' conectadas.';
  else if(ok)$('s3txt').textContent='Conta '+(d.account||'autorizada')+' conectada. Falta informar a pasta do Drive (passo 2).';
  else $('s3txt').textContent='Dispon\u00edvel depois que a conta e a pasta estiverem conectadas.';
  if(d.error)show('authErr',d.error,false);
  else if(ok)show('authErr','Conta autorizada: '+(d.account||'Google Drive')+(d.quota?' ('+d.quota+')':''),true);
  else hide('authErr');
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
function closeOverlay(){
  $('omask').classList.remove('on');
  if(oauthWatch){clearInterval(oauthWatch);oauthWatch=null}
}
function focusPopup(){
  if(oauthWin&&!oauthWin.closed){try{oauthWin.focus()}catch(e){}}
}
function cancelOAuth(){
  if(oauthWin&&!oauthWin.closed){try{oauthWin.close()}catch(e){}}
  oauthWin=null;closeOverlay();
}
function openCenteredPopup(){
  const w=520,h=660;
  const left=Math.max(0,Math.round((window.screenX||0)+(window.outerWidth-w)/2));
  const top=Math.max(0,Math.round((window.screenY||0)+(window.outerHeight-h)/2));
  return window.open('about:blank','canalqb_oauth','popup=yes,width='+w+',height='+h+',left='+left+',top='+top+',resizable=yes,scrollbars=yes');
}
async function startAuth(){
  if(busy)return;
  busy=true;$('bAuth').disabled=true;hide('authErr');
  oauthWin=openCenteredPopup();
  try{
    const j=await post({action:'start'});
    if(j.ok&&j.auth_url){
      if(oauthWin&&!oauthWin.closed){
        oauthWin.location.href=j.auth_url;
        oauthWin.focus();
        $('omask').classList.add('on');
        if(oauthWatch)clearInterval(oauthWatch);
        oauthWatch=setInterval(function(){
          if(!oauthWin||oauthWin.closed){
            oauthWin=null;closeOverlay();checkNow();
          }
        },800);
      }else{
        location.href=j.auth_url;
      }
    }else{
      if(oauthWin&&!oauthWin.closed)oauthWin.close();
      oauthWin=null;closeOverlay();
      show('authErr','N\u00e3o foi poss\u00edvel iniciar o login: '+(j.error||'erro desconhecido'),false);
    }
  }catch(e){
    if(oauthWin&&!oauthWin.closed)oauthWin.close();
    oauthWin=null;closeOverlay();
    show('authErr','Falha ao falar com o ESP32: '+e,false);
  }
  $('bAuth').disabled=false;busy=false;
}
async function checkNow(){
  if(busy)return;busy=true;
  try{
    const j=await post({action:'check'});
    if(!j.ok)show('authErr','Verifica\u00e7\u00e3o falhou: '+(j.error||'erro desconhecido'),false);
    else if(!j.connected)show('authErr','Conta ainda n\u00e3o autorizada.',false);
  }catch(e){show('authErr','Falha ao falar com o ESP32: '+e,false)}
  busy=false;await load();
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
window.addEventListener('message',function(ev){
  if(ev.origin!==location.origin)return;
  const d=ev.data||{};
  if(d.type!=='drive-oauth')return;
  if(oauthWin&&!oauthWin.closed){try{oauthWin.close()}catch(e){}}
  oauthWin=null;closeOverlay();
  if(d.ok)checkNow();
  else show('authErr','Autoriza\u00e7\u00e3o n\u00e3o conclu\u00edda: '+(d.err||'cancelado'),false);
});
load();
setInterval(function(){if(!busy&&!oauthWin)load()},5000);
</script>
</body>
</html>
)HTML";
