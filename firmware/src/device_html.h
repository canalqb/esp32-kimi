#pragma once
#include <Arduino.h>

// Pagina de CONFIGURACOES (servida em /config no modo estacao).
// Menu: Dispositivo, Modelos, Diagnostico e Sobre, Plugins, MCP, Skills, Rede, Acesso externo, Google Drive, Provedores.
static const char DEVICE_HTML[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAQAQAAAAAAAAAAAAAAAAAAAAAAAD/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8/r0//L59P/y+fP/8Pjx//L58//y+fT/8vn0//L59P/y+fT/8/r0////////////////////////////yOfP/2bGff9sx4P/csqH/77lxv+Fz5b/bsiD/2zIg/9tyIT/bciE/2TFfP/H6M3//////////////////////67duP+h2Kz/4PPk/9/y5P/v+fL/kdKf/6PZr//m9en/2e/e/9vw4P/K6dD/rt24//////////////////////+y37z/3vLj/3TKiP9mxXv/h9CX/9Pt2f+137//s+C8/3TKiP9+zZH/3/Lj/7LevP//////////////////////tuG//9bu3P9jxHr/bceB/3LJhv/O7NX/tN69/8rp0P/V7dv/7Pfu/7riw/+t3Lb//////////////////////63duP/Y7t3/q9y2/47Rnf+64sP/yejQ/7Tevv/I6M//ktOg/7jhwf/D5sv/q9u1///////////////////////H587/dcuK/8joz//P69X/w+bK/3HJhf+P053/yunR/8jpz//I6M7/gs6T/8bnzf////////////////////////////L59P/u9/D/7vfw/+/38f/x+fP/8Pjy/+738P/u9/D/7vfw//H58///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==">
<title>Inteligencia CanalQb - Configuracoes</title>
<style>
:root{--bg:#f2f6fc;--card:#fff;--line:#dde5f1;--txt:#16223d;--mut:#5d6e8e;--ac:#2563eb;--ac2:#0f9d76;--side:#101c34;--side2:#1b2947}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--txt);display:flex;overflow:hidden}
.side{width:250px;flex:0 0 250px;background:var(--side);color:#e6edf9;display:flex;flex-direction:column;padding:12px 10px;gap:8px;transition:margin-left .18s;z-index:20}
.side.hide{margin-left:-250px}
.brand{display:flex;align-items:center;gap:9px;padding:2px 4px 8px}
.logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;color:#fff;flex:0 0 34px}
.brand b{font-size:14px;display:block;line-height:1.2}
.brand span{font-size:10px;color:#9fb0cc}
nav{display:flex;flex-direction:column;gap:2px;overflow-y:auto;flex:1;padding-top:2px}
.it{display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:9px;font-size:13px;color:#c9d6ea;cursor:pointer;text-decoration:none;border:0;background:none;text-align:left;width:100%;font-family:inherit}
.it:hover{background:var(--side2);color:#fff}
.it.on{background:#24365c;color:#fff;font-weight:600}
.it.off{opacity:.42;cursor:not-allowed}
.it .ic{width:17px;text-align:center;font-size:12px;opacity:.9}
.sep{height:1px;background:#22314f;margin:6px 4px}
.sfoot{font-size:10px;color:#7f92b2;padding:6px 4px 0;border-top:1px solid #22314f;line-height:1.5}
main{flex:1;display:flex;flex-direction:column;min-width:0}
header{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line);background:rgba(255,255,255,.9)}
.burger{border:1px solid var(--line);background:#eef3fb;color:#1d2c4e;border-radius:9px;padding:8px 10px;cursor:pointer;font-size:14px;line-height:1}
h1{font-size:15px;margin:0;color:#10203f}
.sub{color:var(--mut);font-size:11px;margin-top:1px}
.spacer{flex:1}
.tool{border:1px solid var(--line);background:#eef3fb;color:#1d2c4e;border-radius:11px;padding:11px 12px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tool:hover{filter:brightness(.97)}
a.tool{text-decoration:none;display:inline-block}
.row{display:flex;align-items:center;gap:10px;padding:11px 12px;border:1px solid var(--line);border-radius:11px;margin-bottom:8px;cursor:pointer;font-size:13px;background:#fff;font-family:inherit;text-align:left;width:100%}
.row:hover{border-color:#b9cdf0;background:#f7faff}
.row.on{border-color:var(--ac);background:#eef4ff}
.row .nm{flex:1;word-break:break-all}
.row .ck{color:var(--ac);font-weight:800;font-size:11px}
.row.dis{cursor:not-allowed;opacity:.6}
.kv{display:flex;justify-content:space-between;gap:10px;font-size:12px;color:var(--mut);padding:7px 0;border-bottom:1px dashed var(--line)}
.kv:last-child{border-bottom:0}
.kv b{color:var(--txt);font-weight:600;text-align:right;word-break:break-all}
.hint{font-size:11px;color:var(--mut);line-height:1.5;margin:10px 0 0}
pre{background:#0f1a30;color:#cfe0ff;font-size:10px;border-radius:10px;padding:10px;overflow:auto;max-height:200px;margin:0}
code{background:#eef3fb;border:1px solid var(--line);border-radius:5px;padding:1px 5px;font-size:11px;font-family:ui-monospace,Consolas,monospace;word-break:break-all}
.pcard{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:#fbfdff}
.pcard b{font-size:12px;display:block;margin-bottom:3px;color:#1d2c4e}
.pcard span{font-size:11px;color:var(--mut);line-height:1.5}
.st{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;padding:8px 11px;border-radius:10px;background:#fdf3e3;border:1px solid #f2d9a8;color:#8a5a00;margin-bottom:11px}
.st.ok{background:#e6f8f1;border-color:#9fe0c8;color:#0b6b52}
.st .dot{background:#d97706}
.st.ok .dot{background:var(--ac2)}
.btnrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#16223d;color:#fff;font-size:12px;padding:10px 16px;border-radius:999px;opacity:0;pointer-events:none;transition:opacity .2s;z-index:80;max-width:90vw;text-align:center}
.toast.on{opacity:1}
@media(max-width:820px){
 .side{position:fixed;top:0;bottom:0;left:0;margin-left:-250px;box-shadow:0 0 30px rgba(0,0,0,.3)}
 .side.open{margin-left:0}
}

main{overflow-y:auto}
header{position:sticky;top:0;z-index:5}
.wrap{max-width:660px;width:100%;margin:0 auto;padding:16px 14px 60px}
.sec{display:none}
.sec.on{display:block}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:14px;box-shadow:0 4px 18px rgba(22,34,61,.05)}
.card h2{font-size:13px;margin:0 0 10px;letter-spacing:.3px;color:#34466b;text-transform:uppercase}
.pill{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;padding:5px 11px;border-radius:999px;background:#e6f8f1;color:#0b6b52;border:1px solid #9fe0c8;margin-bottom:12px}
.pill.warn{background:#fdf3e3;border-color:#f2d9a8;color:#8a5a00}
.pill.warn .dot{background:#d97706}
.big{font-size:22px;font-weight:800;color:var(--ac2);letter-spacing:.3px}
.kv{font-size:13px}
button.act{cursor:pointer;border:0;border-radius:10px;padding:11px 14px;font-size:13px;font-weight:600;color:#fff;background:var(--ac);font-family:inherit;flex:1;min-width:150px}
button.act.ghost{background:#eef3fb;border:1px solid var(--line);color:#1d2c4e}
button.act.danger{background:#dc2626}
button.act:hover{filter:brightness(1.06)}
.hint{font-size:12px}
pre{max-height:240px}
</style>
</head>
<body>
<aside class="side" id="side">
  <div class="brand">
    <div class="logo">Qb</div>
    <div><b>Inteligencia CanalQb</b><span>configuracoes do dispositivo</span></div>
  </div>
  <nav>
    <button class="it on" onclick="show('s-dev',this)"><span class="ic">&#128241;</span> Dispositivo</button>
    <button class="it" onclick="show('s-mod',this)"><span class="ic">&#9881;</span> Modelos</button>
    <button class="it" onclick="show('s-diag',this)"><span class="ic">&#128200;</span> Diagn&oacute;stico e Sobre</button>
    <button class="it off" onclick="soon('Plugins')"><span class="ic">&#129513;</span> Plugins</button>
    <button class="it off" onclick="soon('MCP')"><span class="ic">&#128268;</span> MCP</button>
    <button class="it off" onclick="soon('Skills')"><span class="ic">&#9889;</span> Skills</button>
    <div class="sep"></div>
    <button class="it" onclick="show('s-net',this)"><span class="ic">&#128246;</span> Rede Wi-Fi</button>
    <button class="it" onclick="show('s-ext',this)"><span class="ic">&#127760;</span> Acesso externo</button>
    <button class="it" onclick="show('s-drive',this)"><span class="ic">&#128193;</span> Google Drive</button>
    <button class="it" onclick="show('s-prov',this)"><span class="ic">&#128273;</span> Provedores</button>
    <div class="sep"></div>
    <a class="it" href="/"><span class="ic">&#128172;</span> Agente</a>
  </nav>
  <div class="sfoot">ESP32-S3 &middot; <span id="sfw">fw -</span></div>
</aside>

<main>
  <header>
    <button class="burger" onclick="sideToggle()" title="Mostrar/ocultar menu">&#9776;</button>
    <div><h1>Configura&ccedil;&otilde;es</h1><div class="sub">dispositivo, modelos, rede e diagn&oacute;stico</div></div>
    <div class="spacer"></div>
    <a class="tool" href="/">Agente</a>
  </header>

  <div class="wrap">
    <section class="sec on" id="s-dev">
      <div class="card">
        <h2>Dispositivo</h2>
        <div class="pill"><span class="dot"></span><span id="st">Conectado</span></div>
        <div class="kv"><span>Endereco IP</span><b class="big" id="ip">-</b></div>
        <div class="kv"><span>Rede Wi-Fi</span><b id="ssid">-</b></div>
        <div class="kv"><span>Sinal (RSSI)</span><b id="rssi">-</b></div>
        <div class="kv"><span>Modelo de IA</span><b id="model">-</b></div>
        <div class="kv"><span>Ultimo modelo usado</span><b id="last">-</b></div>
        <div class="kv"><span>Contexto da conversa</span><b id="turns">-</b></div>
        <div class="kv"><span>Backend</span><b id="backend">-</b></div>
        <div class="kv"><span>Hardware</span><b id="hw">-</b></div>
        <div class="kv"><span>MAC</span><b id="mac">-</b></div>
        <div class="kv"><span>Firmware</span><b id="fw">-</b></div>
        <div class="kv"><span>Ligado ha</span><b id="up">-</b></div>
        <div class="btnrow"><button class="act ghost" onclick="load()">Atualizar</button><a class="act ghost" href="/" style="text-decoration:none;text-align:center">Abrir agente</a></div>
      </div>
    </section>

    <section class="sec" id="s-mod">
      <div class="card">
        <h2>Modelos ativos</h2>
        <div id="mList"></div>
        <p class="hint">A lista vem de <b>device-config</b> no backend e mostra apenas modelos operacionais. A escolha e gravada na NVS do ESP32 e continua valendo depois de reiniciar.</p>
      </div>
    </section>

    <section class="sec" id="s-diag">
      <div class="card">
        <h2>Diagn&oacute;stico</h2>
        <div class="kv"><span>Firmware</span><b id="fw3">-</b></div>
        <div class="kv"><span>IP</span><b id="ip3">-</b></div>
        <div class="kv"><span>Modelo ativo</span><b id="model3">-</b></div>
        <div class="kv"><span>Catalogo</span><b id="cfgdbg">-</b></div>
        <div class="kv"><span>Contexto</span><b id="turns2">-</b></div>
        <div class="kv"><span>Backend</span><b id="backend2">-</b></div>
        <div class="btnrow"><button class="act ghost" onclick="load()">Atualizar</button></div>
        <p class="hint">Resposta bruta de /api/status:</p>
        <pre id="raw"></pre>
      </div>
      <div class="card">
        <h2>Sobre</h2>
        <div class="kv"><span>Projeto</span><b>Intelig&ecirc;ncia CanalQb</b></div>
        <div class="kv"><span>Hardware</span><b>ESP32-S3 (4 MB flash / 2 MB PSRAM)</b></div>
        <div class="kv"><span>Firmware</span><b id="fw2">-</b></div>
        <div class="kv"><span>Site</span><b><a href="https://canalqb.com.br" target="_blank" rel="noopener noreferrer">canalqb.com.br</a></b></div>
        <div class="kv"><span>Privacidade</span><b><a href="https://canalqb.com.br/privacidade.html" target="_blank" rel="noopener noreferrer">politica de privacidade</a></b></div>
        <div class="kv"><span>Termos</span><b><a href="https://canalqb.com.br/termos.html" target="_blank" rel="noopener noreferrer">termos de uso</a></b></div>
        <div class="kv"><span>Contato</span><b><a href="https://canalqb.com.br/contato.html" target="_blank" rel="noopener noreferrer">canalqb.com.br/contato</a></b></div>
        <p class="hint">Acesso somente por HTTPS. O certificado e assinado pela CA local <b>CanalQb Local CA</b>; instale <b>certs/ca.crt</b> nos aparelhos para nao ver aviso de seguranca.</p>
      </div>
    </section>

    <section class="sec" id="s-net">
      <div class="card">
        <h2>Rede Wi-Fi</h2>
        <div class="kv"><span>Rede atual</span><b id="ssid2">-</b></div>
        <div class="kv"><span>IP</span><b id="ip2">-</b></div>
        <div class="kv"><span>Sinal</span><b id="rssi2">-</b></div>
        <div class="btnrow"><button class="act danger" onclick="resetCfg()">Reconfigurar Wi-Fi</button></div>
        <p class="hint">"Reconfigurar Wi-Fi" apaga a rede salva e reinicia no modo de configuracao: AP <b>Inteligencia CanalQb</b> (senha <b>1234567890Qb</b>) em http://192.168.4.1. O portal sobe automaticamente quando o dispositivo nunca conectou ou fica 60 s sem rede.</p>
      </div>
    </section>

    <section class="sec" id="s-ext">
      <div class="card">
        <h2>Acesso externo</h2>
        <div class="kv"><span>Cloudflare Tunnel</span><b>nao configurado neste firmware</b></div>
        <div class="kv"><span>Acesso atual</span><b>HTTPS na rede local</b></div>
        <p class="hint">O tunel roda no computador (cloudflared) apontando para o backend; o ESP32 apenas consome o endpoint HTTPS. Hostname, token e DNS ficam no backend, como pede o plano mestre (secao 6). Nada de token de tunel vai para o firmware.</p>
      </div>
    </section>

    <section class="sec" id="s-drive">
      <div class="card">
        <h2>Google Drive</h2>
        <div class="pill warn" id="drvPill"><span class="dot"></span><span id="drvSt">nao conectado</span></div>
        <div class="kv"><span>Conta</span><b id="drvAcc">-</b></div>
        <div class="kv"><span>Pasta conectada</span><b id="drvFolder">-</b></div>
        <div class="kv"><span>Escopo OAuth</span><b id="drvScope">drive.file</b></div>
        <div class="btnrow"><button class="act" onclick="connectDrive()">Conectar Google Drive</button><button class="act ghost" onclick="load()">Atualizar</button></div>
        <p class="hint">Fluxo: o botao abre a tela de autorizacao do Google no seu navegador; voce escolhe a pasta; o backend guarda o refresh token e o ESP32 passa a ler as configuracoes de la. O token nunca vai para o firmware.</p>
        <p class="hint">Estrutura criada na pasta escolhida: <b>CanalQb_AI/</b> com <b>config/</b>, <b>sessoes/</b>, <b>projetos/</b> e <b>biblioteca/</b>.</p>
      </div>
    </section>

    <section class="sec" id="s-prov">
      <div class="card">
        <h2>Provedores e tokens</h2>
        <div class="kv"><span>Chaves de IA no ESP32</span><b>nenhuma</b></div>
        <div class="kv"><span>Onde ficam</span><b>secrets das Edge Functions</b></div>
        <div class="kv"><span>Autenticacao do dispositivo</span><b>token proprio (30 dias)</b></div>
        <p class="hint">NVIDIA, TokenRouter, DeepSeek, Gemini e Ollama Cloud ficam no servidor. O ESP32 guarda apenas o token do dispositivo e configuracoes nao sigilosas. Para trocar uma chave, atualize o secret no Supabase.</p>
      </div>
    </section>
  </div>
</main>
<div class="toast" id="toast"></div>
<script>
function $(id){return document.getElementById(id)}
let st={};
function toast(t){const e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(e._t);e._t=setTimeout(()=>{e.classList.remove('on');e._c=setTimeout(()=>{e.textContent=''},300)},2800)}
function sideToggle(){const s=$('side');if(window.innerWidth<=820)s.classList.toggle('open');else s.classList.toggle('hide')}
function soon(n){toast(n+' depende do backend/Drive e ainda nao esta no firmware')}
function show(id,btn){
  document.querySelectorAll('.sec').forEach(s=>s.classList.remove('on'));$(id).classList.add('on');
  document.querySelectorAll('nav .it').forEach(b=>b.classList.remove('on'));if(btn)btn.classList.add('on');
  if(window.innerWidth<=820)$('side').classList.remove('open');
  if(id==='s-mod')renderModels();
  if(id==='s-drive')renderDrive();
}
function renderModels(){
  const el=$('mList');const ms=st.models||[];
  if(!ms.length){el.innerHTML='<p class="hint">Nenhum modelo recebido do backend ainda.</p>';return}
  el.innerHTML='';
  ms.forEach(m=>{
    const b=document.createElement('button');b.className='row'+(m===st.selected_model?' on':'');
    b.innerHTML='<span class="nm">'+m.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</span>'+(m===st.selected_model?'<span class="ck">ATIVO</span>':'');
    b.onclick=()=>pickModel(m);el.appendChild(b);
  });
}
async function pickModel(m){
  try{
    const r=await fetch('/api/model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:m})});
    const j=await r.json();
    if(j.ok){st.selected_model=j.model;toast('Modelo ativo: '+j.model);renderModels();load()}
    else toast('Modelo indisponivel: '+(j.error||m));
  }catch(e){toast('Falha ao trocar de modelo')}
}
function renderDrive(){
  const d=st.drive||{};
  const on=!!d.connected;
  $('drvPill').className='pill'+(on?'':' warn');
  $('drvSt').textContent=on?'conectado':'nao conectado';
  $('drvAcc').textContent=d.account||'-';
  $('drvFolder').textContent=d.folder||'-';
  $('drvScope').textContent=d.scope||'drive.file';
}
function connectDrive(){
  const d=st.drive||{};
  if(d.auth_url){window.open(d.auth_url,'_blank');toast('Autorize no navegador e volte para esta tela');return}
  toast('OAuth do Drive ainda nao publicado no backend (drive-oauth-start)');
}
async function load(){
  try{
    const r=await fetch('/api/status');const j=await r.json();st=j;
    $('st').textContent=j.state==='connected'?'Conectado':(j.state||'-');
    $('ip').textContent=j.ip||'-';$('ssid').textContent=j.ssid||'-';
    $('rssi').textContent=(j.rssi!==undefined&&j.rssi!==null)?j.rssi+' dBm':'-';
    $('model').textContent=j.selected_model||j.agent_model||'-';
    $('hw').textContent=j.model||'-';$('mac').textContent=j.mac||'-';$('fw').textContent=j.fw||'-';
    $('turns').textContent=(j.turns||0)+'/6';$('backend').textContent=j.backend||'-';
    const s=j.uptime||0;$('up').textContent=s<60?s+' s':Math.floor(s/60)+' min '+(s%60)+' s';
    $('cfgdbg').textContent=j.cfg_debug||'-';$('last').textContent=j.last_model||'-';
    $('raw').textContent=JSON.stringify(j,null,1);
    $('sfw').textContent='fw '+(j.fw||'?');
    $('ssid2').textContent=j.ssid||'-';$('ip2').textContent=j.ip||'-';
    $('rssi2').textContent=(j.rssi!==undefined&&j.rssi!==null)?j.rssi+' dBm':'-';
    $('turns2').textContent=(j.turns||0)+'/6';$('backend2').textContent=j.backend||'-';
    $('fw2').textContent=j.fw||'-';$('fw3').textContent=j.fw||'-';
    $('ip3').textContent=j.ip||'-';$('model3').textContent=j.selected_model||j.agent_model||'-';
    renderDrive();
  }catch(e){$('st').textContent='sem conexao'}
}
async function resetCfg(){
  if(!confirm('Apagar a rede salva e reiniciar o ESP32 no modo de configuracao (AP Inteligencia CanalQb)?'))return;
  try{await fetch('/api/reset',{method:'POST'});$('st').textContent='Reiniciando...'}catch(e){}
}
load();setInterval(load,5000);
</script>
</body>
</html>)HTML";
