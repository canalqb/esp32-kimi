#pragma once
#include <Arduino.h>

// Pagina do portal de configuracao Wi-Fi (embutida no firmware).
static const char PORTAL_HTML[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAQAQAAAAAAAAAAAAAAAAAAAAAAAD/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8/r0//L59P/y+fP/8Pjx//L58//y+fT/8vn0//L59P/y+fT/8/r0////////////////////////////yOfP/2bGff9sx4P/csqH/77lxv+Fz5b/bsiD/2zIg/9tyIT/bciE/2TFfP/H6M3//////////////////////67duP+h2Kz/4PPk/9/y5P/v+fL/kdKf/6PZr//m9en/2e/e/9vw4P/K6dD/rt24//////////////////////+y37z/3vLj/3TKiP9mxXv/h9CX/9Pt2f+137//s+C8/3TKiP9+zZH/3/Lj/7LevP//////////////////////tuG//9bu3P9jxHr/bceB/3LJhv/O7NX/tN69/8rp0P/V7dv/7Pfu/7riw/+t3Lb//////////////////////63duP/Y7t3/q9y2/47Rnf+64sP/yejQ/7Tevv/I6M//ktOg/7jhwf/D5sv/q9u1///////////////////////H587/dcuK/8joz//P69X/w+bK/3HJhf+P053/yunR/8jpz//I6M7/gs6T/8bnzf////////////////////////////L59P/u9/D/7vfw/+/38f/x+fP/8Pjy/+738P/u9/D/7vfw//H58///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==">
<title>Inteligencia CanalQb - Configuracao Wi-Fi</title>
<style>
:root{--bg:#f2f6fc;--card:#ffffff;--card2:#f7f9fe;--line:#dde5f1;--txt:#16223d;--mut:#5d6e8e;--ac:#2563eb;--ac2:#0f9d76;--err:#dc2626;--warn:#c2740a}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:radial-gradient(1100px 520px at 15% -10%,#d9e7ff 0,var(--bg) 62%);color:var(--txt);min-height:100vh}
.wrap{max-width:760px;margin:0 auto;padding:20px 14px 60px}
header{display:flex;align-items:center;gap:12px;margin-bottom:18px}
.logo{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;color:#fff;box-shadow:0 6px 16px rgba(37,99,235,.25)}
h1{font-size:19px;margin:0;color:#10203f}
.sub{color:var(--mut);font-size:12px;margin-top:2px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:14px;box-shadow:0 4px 18px rgba(22,34,61,.05)}
.card h2{font-size:14px;margin:0 0 10px;letter-spacing:.3px;color:#34466b;text-transform:uppercase}
.row{display:flex;gap:10px;align-items:center}
.grow{flex:1}
button{cursor:pointer;border:0;border-radius:10px;padding:11px 14px;font-size:14px;font-weight:600;color:#fff;background:var(--ac);transition:.15s}
button:hover{filter:brightness(1.07)}
button.ghost{background:#eef3fb;border:1px solid var(--line);color:#1d2c4e}
button.danger{background:#dc2626;border:1px solid #b91c1c}
button:disabled{opacity:.55;cursor:not-allowed}
input,select{width:100%;padding:11px 12px;border-radius:10px;border:1px solid var(--line);background:#ffffff;color:var(--txt);font-size:14px;outline:none}
input.secret{-webkit-text-security:disc;-moz-text-security:disc;text-security:disc}
input.secret.reveal{-webkit-text-security:none!important;-moz-text-security:none!important;text-security:none!important}
.sec-wrap{position:relative;display:flex;align-items:center;width:100%}
.sec-wrap input{width:100%;padding-right:40px}
.sec-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--mut);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.sec-eye:hover,.sec-eye.on{color:var(--ac);background:rgba(37,99,235,.12);border-color:rgba(37,99,235,.28)}
.sec-eye svg{width:16px;height:16px;display:block}
input:focus,select:focus{border-color:var(--ac);box-shadow:0 0 0 3px rgba(37,99,235,.12)}
textarea{width:100%;padding:10px;border-radius:10px;border:1px solid var(--line);background:#fbfcff;color:var(--txt);font-family:monospace;font-size:11px}
label{display:block;font-size:12px;color:var(--mut);margin:10px 0 5px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media(max-width:560px){.grid{grid-template-columns:1fr}}
.net{display:flex;align-items:center;gap:10px;padding:11px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card2);margin-bottom:8px;cursor:pointer}
#nets{max-height:204px;overflow-y:auto;padding-right:4px;scrollbar-width:thin;scrollbar-color:#c3d2ea transparent}
#nets::-webkit-scrollbar{width:7px}
#nets::-webkit-scrollbar-track{background:transparent}
#nets::-webkit-scrollbar-thumb{background:#c3d2ea;border-radius:999px}
#nets::-webkit-scrollbar-thumb:hover{background:#9fb4d6}
#nets .net:last-child{margin-bottom:2px}
.net:hover{border-color:var(--ac);background:#f2f7ff}
.net.sel{border-color:var(--ac2);box-shadow:0 0 0 1px var(--ac2) inset;background:#effaf6}
.net .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;color:var(--txt)}
.net .meta{font-size:11px;color:var(--mut);white-space:nowrap}
.bars{display:inline-flex;gap:2px;align-items:flex-end;height:14px}
.bars i{width:3px;background:#cbd7ea;border-radius:1px}
.bars i.on{background:var(--ac2)}
.bars i:nth-child(1){height:4px}.bars i:nth-child(2){height:7px}.bars i:nth-child(3){height:10px}.bars i:nth-child(4){height:14px}
.badge{font-size:11px;padding:2px 7px;border-radius:999px;background:#e8eefb;color:#3d5586}
.badge.ent{background:#efe7ff;color:#6d3fc0}
details{margin-top:12px;border-top:1px dashed var(--line);padding-top:10px}
summary{cursor:pointer;color:#33456b;font-size:13px;font-weight:600}
.hint{font-size:12px;color:var(--mut);margin:6px 0 0;line-height:1.45}
.hide{display:none!important}
#msg{padding:12px 14px;border-radius:12px;font-size:13px;margin-bottom:14px;display:none;line-height:1.45}
#msg.info{display:block;background:#e8f1ff;border:1px solid #b9d3ff;color:#123c7a}
#msg.ok{display:block;background:#e6f8f1;border:1px solid #9fe0c8;color:#0b6b52}
#msg.err{display:block;background:#fdecee;border:1px solid #f5b5bd;color:#9b1c2c}
.qdlg{position:fixed;inset:0;background:rgba(12,22,40,.58);z-index:99;display:none;align-items:center;justify-content:center;padding:16px}
.qdlg.on{display:flex}
.qdlg-box{background:var(--card);color:var(--txt);border:1px solid var(--line);border-radius:14px;padding:16px 18px;max-width:380px;width:100%;box-shadow:0 18px 46px rgba(0,0,0,.35)}
.qdlg-msg{font-size:13px;line-height:1.5;margin-bottom:14px}
.qdlg-acts{display:flex;gap:8px;justify-content:flex-end}
.kv{display:flex;justify-content:space-between;font-size:12px;color:var(--mut);padding:4px 0}
.kv b{color:var(--txt);font-weight:600}
.chk{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;color:var(--txt)}
.chk input{width:16px;height:16px;accent-color:var(--ac)}
#done{position:fixed;inset:0;background:rgba(242,246,252,.98);display:none;align-items:center;justify-content:center;padding:18px;z-index:50}
#done .box{max-width:460px;width:100%;background:#ffffff;border:1px solid #bfe8d8;border-radius:20px;padding:26px 20px;text-align:center;box-shadow:0 18px 50px rgba(22,34,61,.12)}
#done .ic{width:64px;height:64px;border-radius:50%;background:#e6f8f1;border:2px solid var(--ac2);color:var(--ac2);display:flex;align-items:center;justify-content:center;margin:0 auto 14px;font-size:30px}
#done h2{font-size:20px;margin:0 0 6px;color:#10203f;text-transform:none;letter-spacing:0}
#done .ip{font-size:26px;font-weight:800;color:var(--ac2);margin:6px 0 2px;letter-spacing:.5px}
#done .lbl{font-size:12px;color:var(--mut);text-transform:uppercase;letter-spacing:1px}
#done .cd{font-size:64px;font-weight:800;color:var(--ac);line-height:1;margin:14px 0 6px}
#done .txt{font-size:14px;color:#33456b;line-height:1.5}
.foot{text-align:center;color:var(--mut);font-size:11px;margin-top:8px}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div class="logo">Qb</div>
  <div>
    <h1>Inteligencia CanalQb</h1>
    <div class="sub">Portal de configuracao Wi-Fi do ESP32-S3</div>
  </div>
</header>

<div id="msg"></div>

<div class="card" id="stepConn" style="display:none">
  <h2>Conectando...</h2>
  <div class="hint" id="connTxt">Testando a rede, aguarde.</div>
</div>

<div class="card">
  <h2>Redes disponiveis</h2>
  <div class="row" style="margin-bottom:10px">
    <div class="grow hint" id="scanInfo">Clique em buscar para listar as redes.</div>
    <button class="ghost" id="btnScan" onclick="scan()">Buscar</button>
  </div>
  <div id="nets"></div>
  <label>Outra rede (digite o nome, inclusive oculta)</label>
  <div class="row">
    <input id="ssid" class="grow" placeholder="Nome da rede (SSID)" autocomplete="off">
  </div>
</div>

<div class="card">
  <h2>Configuracao da rede</h2>
  <div class="grid">
    <div>
      <label>Seguranca</label>
      <select id="security" onchange="refresh()">
        <option value="auto">Automatico (detectar)</option>
        <option value="open">Aberta (sem senha)</option>
        <option value="wpa">WPA/WPA2/WPA3 Pessoal</option>
        <option value="enterprise">WPA2/WPA3 Enterprise (802.1X)</option>
      </select>
    </div>
    <div>
      <label>Senha</label>
      <input id="pass" class="secret" type="text" placeholder="Senha do Wi-Fi" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other">
    </div>
  </div>
  <label class="chk"><input type="checkbox" id="hidden"> Rede oculta (nao transmite o SSID)</label>

  <div id="entBox" class="hide">
    <details open>
      <summary>Configuracoes corporativas (802.1X)</summary>
      <div class="grid">
        <div>
          <label>Metodo EAP</label>
          <select id="eapMethod">
            <option value="peap">PEAP</option>
            <option value="ttls">TTLS</option>
            <option value="tls">TLS (certificado)</option>
          </select>
        </div>
        <div>
          <label>Identidade (ex.: usuario@empresa.com)</label>
          <input id="identity" autocomplete="off">
        </div>
        <div>
          <label>Usuario</label>
          <input id="username" autocomplete="off">
        </div>
        <div>
          <label>Senha corporativa</label>
          <input id="eapPass" class="secret" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other">
        </div>
      </div>
      <label>Certificado da CA (PEM, opcional)</label>
      <textarea id="caCert" rows="2" placeholder="-----BEGIN CERTIFICATE-----" ></textarea>
      <div class="grid">
        <div>
          <label>Certificado do cliente (PEM, EAP-TLS)</label>
          <textarea id="clientCert" rows="2" ></textarea>
        </div>
        <div>
          <label>Chave do cliente (PEM, EAP-TLS)</label>
          <textarea id="clientKey" rows="2" ></textarea>
        </div>
      </div>
      <p class="hint">Redes corporativas podem exigir tambem o certificado da CA. Sem CA, o ESP32 aceita o certificado do servidor sem validar a cadeia.</p>
    </details>
  </div>

  <details>
    <summary>Configuracoes avancadas (IP estatico, proxy, portal cativo)</summary>
    <label class="chk"><input type="checkbox" id="staticIp" onchange="refresh()"> Usar IP estatico (sem DHCP)</label>
    <div id="ipBox" class="hide grid">
      <div><label>Endereco IP</label><input id="ip" placeholder="192.168.1.50"></div>
      <div><label>Gateway</label><input id="gateway" placeholder="192.168.1.1"></div>
      <div><label>Mascara</label><input id="netmask" placeholder="255.255.255.0"></div>
      <div><label>DNS 1</label><input id="dns1" placeholder="8.8.8.8"></div>
      <div><label>DNS 2 (opcional)</label><input id="dns2" placeholder="1.1.1.1"></div>
    </div>
    <label class="chk"><input type="checkbox" id="useProxy" onchange="refresh()"> Usar proxy</label>
    <div id="proxyBox" class="hide grid">
      <div><label>Servidor proxy</label><input id="proxyHost" placeholder="proxy.empresa.com"></div>
      <div><label>Porta</label><input id="proxyPort" placeholder="8080"></div>
      <div><label>Usuario do proxy</label><input id="proxyUser"></div>
      <div><label>Senha do proxy</label><input id="proxyPass" class="secret" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other"></div>
    </div>
    <label class="chk"><input type="checkbox" id="captive"> A rede usa portal cativo (login em pagina web)</label>
    <p class="hint">O proxy e o portal cativo ficam salvos no dispositivo para uso pelos proximos modulos do firmware.</p>
  </details>

  <div class="row" style="margin-top:16px">
    <button class="grow" id="btnConn" onclick="connect()">Conectar e salvar</button>
    <button class="ghost" onclick="resetCfg()" title="Apaga a rede salva e reinicia o ESP32">Apagar e reiniciar</button>
  </div>
</div>

<div class="card">
  <h2>Dispositivo</h2>
  <div class="kv"><span>Modelo</span><b id="dModel">-</b></div>
  <div class="kv"><span>MAC</span><b id="dMac">-</b></div>
  <div class="kv"><span>Firmware</span><b id="dFw">-</b></div>
  <div class="kv"><span>Status atual</span><b id="dSt">-</b></div>
  <div class="kv"><span>IP conectado</span><b id="dIp">-</b></div>
  <div class="kv"><span>Uptime</span><b id="dUp">-</b></div>
</div>
<div class="foot">Inteligencia CanalQb &middot; AP padrao: Inteligencia CanalQb</div>
</div>

<div id="done"><div class="box">
  <div class="ic">&#10003;</div>
  <h2>Conectado com sucesso!</h2>
  <div class="txt" id="doneSsid"></div>
  <div class="lbl" style="margin-top:16px">IP do dispositivo</div>
  <div class="ip" id="doneIp">-</div>
  <div class="cd" id="doneCd">5</div>
  <div class="txt" id="doneMsg">O dispositivo vai reiniciar em <b>5 segundos</b>.</div>
</div></div>
<div class="qdlg" id="qDlg" role="dialog" aria-modal="true" onclick="if(event.target===this)qDlgClose(false)">
  <div class="qdlg-box">
    <div class="qdlg-msg" id="qDlgMsg"></div>
    <div class="qdlg-acts">
      <button class="ghost" type="button" onclick="qDlgClose(false)">Cancelar</button>
      <button type="button" id="qDlgOk" style="background:#dc2626;color:#fff" onclick="qDlgClose(true)">Apagar e reiniciar</button>
    </div>
  </div>
</div>

<script>
let nets=[];
function $(id){return document.getElementById(id)}
function msg(t,c){const m=$('msg');m.className=c||'info';m.textContent=t;m.style.display=t?'block':'none'}
function refresh(){
  const s=$('security').value;
  $('entBox').classList.toggle('hide',s!=='enterprise');
  $('ipBox').classList.toggle('hide',!$('staticIp').checked);
  $('proxyBox').classList.toggle('hide',!$('useProxy').checked);
  if(s==='open'){$('pass').placeholder='(rede aberta, sem senha)';$('pass').disabled=true}else{$('pass').disabled=false;$('pass').placeholder='Senha do Wi-Fi'}
}
function bars(r){let n=r>=-55?4:r>=-65?3:r>=-75?2:1;let h='<span class="bars">';for(let i=1;i<=4;i++)h+='<i class="'+(i<=n?'on':'')+'"></i>';return h+'</span>'}
function encLabel(e){return {open:'Aberta',wep:'WEP',wpa:'WPA',wpa2:'WPA2',wpa3:'WPA3',enterprise:'802.1X'}[e]||e}
async function scan(){
  const b=$('btnScan');b.disabled=true;b.textContent='Buscando...';$('scanInfo').textContent='Varredura em andamento...';
  try{
    const r=await fetch('/api/scan');const j=await r.json();nets=j.networks||[];
    $('scanInfo').textContent=nets.length?nets.length+' rede(s) encontrada(s). Toque em uma para selecionar.':'Nenhuma rede encontrada.';
    let h='';nets.forEach((n,i)=>{h+='<div class="net" id="net'+i+'" onclick="pick('+i+')">'+bars(n.rssi)+'<span class="nm">'+esc(n.ssid)+'</span>'+(n.enc==='enterprise'?'<span class="badge ent">802.1X</span>':'')+'<span class="badge">'+encLabel(n.enc)+'</span><span class="meta">'+n.rssi+' dBm</span></div>'});
    $('nets').innerHTML=h;
  }catch(e){$('scanInfo').textContent='Falha ao buscar redes.';msg('Falha ao buscar redes: '+e,'err')}
  b.disabled=false;b.textContent='Buscar';
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function pick(i){
  const n=nets[i];document.querySelectorAll('.net').forEach(el=>el.classList.remove('sel'));$('net'+i).classList.add('sel');
  $('ssid').value=n.ssid;
  if(n.enc==='open'){$('security').value='open'}
  else if(n.enc==='enterprise'){$('security').value='enterprise'}
  else {$('security').value='wpa'}
  refresh();
}
async function connect(){
  const body={ssid:$('ssid').value.trim(),pass:$('pass').value,security:$('security').value,hidden:$('hidden').checked,
    eapMethod:$('eapMethod').value,identity:$('identity').value,username:$('username').value,eapPass:$('eapPass').value,
    caCert:$('caCert').value,clientCert:$('clientCert').value,clientKey:$('clientKey').value,
    staticIp:$('staticIp').checked,ip:$('ip').value,gateway:$('gateway').value,netmask:$('netmask').value,dns1:$('dns1').value,dns2:$('dns2').value,
    useProxy:$('useProxy').checked,proxyHost:$('proxyHost').value,proxyPort:$('proxyPort').value,proxyUser:$('proxyUser').value,proxyPass:$('proxyPass').value,
    captive:$('captive').checked};
  if(!body.ssid){msg('Informe o nome da rede (SSID).','err');return}
  if(body.security!=='open'&&!body.pass&&body.security!=='enterprise'){msg('Informe a senha da rede.','err');return}
  $('btnConn').disabled=true;$('btnScan').disabled=true;$('stepConn').style.display='block';$('connTxt').textContent='Tentando conectar a '+body.ssid+'. Isso pode levar ate 20 segundos...';msg('')
  try{
    const r=await fetch('/api/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json();
    if(j.ok){
      $('stepConn').style.display='none';
      showSuccess(j.ip, body.ssid);
      return;
    }else{
      $('stepConn').style.display='none';
      msg('Nao foi possivel conectar: '+(j.error||'erro desconhecido')+'. Verifique a senha e tente novamente.','err');
      $('btnConn').disabled=false;$('btnScan').disabled=false;
    }
  }catch(e){$('stepConn').style.display='none';msg('Falha de comunicacao com o ESP32: '+e,'err');$('btnConn').disabled=false;$('btnScan').disabled=false}
}
let doneTimer=null;
function showSuccess(ip,ssid){
  $('done').style.display='flex';
  $('doneSsid').textContent='Rede: '+ssid;
  $('doneIp').textContent=ip;
  let n=5;$('doneCd').textContent=n;
  $('doneMsg').innerHTML='O dispositivo vai reiniciar em <b>5 segundos</b>.';
  clearInterval(doneTimer);
  doneTimer=setInterval(()=>{
    n--;
    if(n>0){
      $('doneCd').textContent=n;
      $('doneMsg').innerHTML='O dispositivo vai reiniciar em <b>'+n+' segundo'+(n>1?'s':'')+'</b>.';
    }else{
      clearInterval(doneTimer);
      $('doneCd').textContent='0';
      $('doneMsg').innerHTML='Reiniciando o ESP32... aguarde o ponto de acesso <b>Inteligencia CanalQb</b> sumir.';
    }
  },1000);
}
let _qDlgRes=null;
function qDlgClose(v){$('qDlg').classList.remove('on');const r=_qDlgRes;_qDlgRes=null;if(r)r(!!v);}
function qConfirm(m){return new Promise(r=>{_qDlgRes=r;$('qDlgMsg').textContent=m;$('qDlg').classList.add('on');});}
async function resetCfg(){
  if(!await qConfirm('Apagar a rede salva e reiniciar o ESP32? O ponto de acesso Inteligencia CanalQb voltara a ficar disponivel.'))return;
  try{await fetch('/api/reset',{method:'POST'});msg('Rede apagada. O ESP32 esta reiniciando...','info')}catch(e){msg('Reiniciando...','info')}
}
async function loadStatus(){
  try{
    const r=await fetch('/api/status');const j=await r.json();
    $('dModel').textContent=j.model||'-';$('dMac').textContent=j.mac||'-';$('dFw').textContent=j.fw||'-';
    $('dSt').textContent=j.state||'-';$('dIp').textContent=j.ip||'-';$('dUp').textContent=Math.floor((j.uptime||0)/60)+' min';
    if(j.state==='connected'){msg('ESP32 conectado a rede "'+j.ssid+'" com IP '+j.ip+'.','ok')}
  }catch(e){}
}
refresh();loadStatus();scan();setInterval(loadStatus,5000);
(function(){
  var cssSec=false;
  try{cssSec=!!(window.CSS&&CSS.supports&&(CSS.supports('-webkit-text-security','disc')||CSS.supports('text-security','disc')));}catch(e){}
  var EYE_ON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.77 21.77 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-3.17 4.35"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  document.querySelectorAll('input.secret').forEach(function(el){
    if(el.dataset.eye==='1')return;
    el.dataset.eye='1';
    var nat=(el.type==='password');
    if(!cssSec&&!nat){el.type='password';nat=true;}
    var w=document.createElement('span');w.className='sec-wrap';
    el.parentNode.insertBefore(w,el);w.appendChild(el);
    var b=document.createElement('button');b.type='button';b.className='sec-eye';b.title='Visualizar senha';b.setAttribute('aria-label','Visualizar senha');b.innerHTML=EYE_ON;
    b.onclick=function(ev){
      ev.preventDefault();
      var on=el.classList.toggle('reveal');
      b.classList.toggle('on',on);
      if(nat||!cssSec)el.type=on?'text':'password';
      b.innerHTML=on?EYE_OFF:EYE_ON;
      b.title=on?'Ocultar senha':'Visualizar senha';
      b.setAttribute('aria-label',b.title);
    };
    w.appendChild(b);
  });
})();
</script>
</body>
</html>)HTML";
