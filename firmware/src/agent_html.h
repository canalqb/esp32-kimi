#pragma once
#include <Arduino.h>

// Pagina do AGENTE (servida em / no modo estacao, via HTTPS).
// Menu lateral: Chat, Sessoes, Projetos, Biblioteca e Configuracoes.
static const char AGENT_HTML[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAQAQAAAAAAAAAAAAAAAAAAAAAAAD/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8/r0//L59P/y+fP/8Pjx//L58//y+fT/8vn0//L59P/y+fT/8/r0////////////////////////////yOfP/2bGff9sx4P/csqH/77lxv+Fz5b/bsiD/2zIg/9tyIT/bciE/2TFfP/H6M3//////////////////////67duP+h2Kz/4PPk/9/y5P/v+fL/kdKf/6PZr//m9en/2e/e/9vw4P/K6dD/rt24//////////////////////+y37z/3vLj/3TKiP9mxXv/h9CX/9Pt2f+137//s+C8/3TKiP9+zZH/3/Lj/7LevP//////////////////////tuG//9bu3P9jxHr/bceB/3LJhv/O7NX/tN69/8rp0P/V7dv/7Pfu/7riw/+t3Lb//////////////////////63duP/Y7t3/q9y2/47Rnf+64sP/yejQ/7Tevv/I6M//ktOg/7jhwf/D5sv/q9u1///////////////////////H587/dcuK/8joz//P69X/w+bK/3HJhf+P053/yunR/8jpz//I6M7/gs6T/8bnzf////////////////////////////L59P/u9/D/7vfw/+/38f/x+fP/8Pjy/+738P/u9/D/7vfw//H58///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==">
<title>Inteligencia CanalQb - Agente</title>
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

.chat{flex:1;overflow-y:auto;padding:18px 14px 10px}
.msgs{max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:10px}
.msg{max-width:82%;padding:11px 14px;border-radius:16px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-wrap:break-word}
.msg.user{align-self:flex-end;background:var(--ac);color:#fff;border-bottom-right-radius:5px}
.msg.bot{align-self:flex-start;background:#fff;border:1px solid var(--line);border-bottom-left-radius:5px;box-shadow:0 2px 8px rgba(22,34,61,.05)}
.msg.err{align-self:flex-start;background:#fdecee;border:1px solid #f5b5bd;color:#9b1c2c}
.msg.typing{color:var(--mut);font-style:italic}
.msg.hit{outline:2px solid #f59e0b;outline-offset:2px}
footer{padding:10px 14px 14px;border-top:1px solid var(--line);background:rgba(255,255,255,.92)}
.form{max-width:760px;margin:0 auto;display:flex;gap:8px;align-items:flex-end}
input#q{flex:1;padding:13px 14px;border-radius:12px;border:1px solid var(--line);background:#fff;color:var(--txt);font-size:15px;outline:none}
input#q:focus{border-color:var(--ac);box-shadow:0 0 0 3px rgba(37,99,235,.12)}
button.send{cursor:pointer;border:0;border-radius:12px;padding:13px 18px;font-size:14px;font-weight:700;color:#fff;background:var(--ac)}
button.send:hover{filter:brightness(1.07)}
button.send:disabled{opacity:.55;cursor:not-allowed}
.info{max-width:760px;margin:8px auto 0;font-size:11px;color:var(--mut);display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.pill{display:inline-flex;align-items:center;gap:6px;font-weight:600;color:#0b6b52}
.dot{width:7px;height:7px;border-radius:50%;background:var(--ac2);display:inline-block}
.mask{position:fixed;inset:0;background:rgba(12,22,40,.45);display:none;align-items:center;justify-content:center;padding:16px;z-index:50}
.mask.on{display:flex}
.panel{background:#fff;border-radius:16px;width:100%;max-width:560px;max-height:82vh;display:none;flex-direction:column;box-shadow:0 18px 50px rgba(10,20,40,.28)}
.panel.on{display:flex}
.ph{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line)}
.ph b{font-size:14px}
.ph .x{margin-left:auto;border:0;background:#eef3fb;color:#1d2c4e;border-radius:9px;padding:6px 10px;cursor:pointer;font-size:13px}
.pb{padding:12px 14px;overflow-y:auto}
</style>
</head>
<body>
<aside class="side" id="side">
  <div class="brand">
    <div class="logo">Qb</div>
    <div><b>Inteligencia CanalQb</b><span>Agente no ESP32-S3</span></div>
  </div>
  <button class="new" onclick="newChat()"><span>+</span> Nova conversa</button>
  <input class="srch" id="search" placeholder="Pesquisar na conversa" oninput="filterMsgs()">
  <nav>
    <button class="it on" data-p="chat" onclick="closePanel()"><span class="ic">&#128172;</span> Chat</button>
    <button class="it" data-p="pSessoes" onclick="openSessoes()"><span class="ic">&#128220;</span> Sess&otilde;es</button>
    <button class="it" data-p="pProjetos" onclick="openProjetos()"><span class="ic">&#128193;</span> Projetos</button>
    <button class="it" data-p="pBiblioteca" onclick="openBiblioteca()"><span class="ic">&#128218;</span> Biblioteca</button>
    <div class="sep"></div>
    <a class="it" href="/config"><span class="ic">&#9776;</span> Configura&ccedil;&otilde;es</a>
  </nav>
  <div class="sfoot">Modelos e catalogo vem do backend.<br><span id="sfw">fw -</span></div>
</aside>

<main>
  <header>
    <button class="burger" onclick="sideToggle()" title="Mostrar/ocultar menu">&#9776;</button>
    <div><h1>Agente</h1><div class="sub">conversa com a IA configurada no servidor</div></div>
    <div class="spacer"></div>
    <a class="tool" href="/config">Configura&ccedil;&otilde;es</a>
  </header>

  <div class="chat" id="chat">
    <div class="msgs" id="msgs">
      <div class="msg bot">Ola! Sou o agente da Inteligencia CanalQb. Envie uma mensagem que eu respondo usando a IA configurada no servidor.</div>
    </div>
  </div>

  <footer>
    <form class="form" onsubmit="send(event)">
      <button class="tool" type="button" onclick="panel('pAdd')" title="Adicionar anexo" style="max-width:46px;padding:12px">+</button>
      <button class="tool" type="button" id="mBtn" onclick="openModels()" title="Modelo ativo">Modelo: ...</button>
      <input id="q" placeholder="Digite sua mensagem..." autocomplete="off" maxlength="2000">
      <button class="send" id="btn" type="submit">Enviar</button>
    </form>
    <div class="info">
      <span class="pill"><span class="dot"></span><span id="st">Verificando...</span></span>
      <span id="meta"></span>
    </div>
  </footer>
</main>

<div class="mask" id="mask" onclick="if(event.target===this)closePanel()">
  <div class="panel" id="pModels">
    <div class="ph"><b>Modelos ativos</b><button class="x" onclick="closePanel()">fechar</button></div>
    <div class="pb">
      <div id="mList"></div>
      <p class="hint">A lista vem do catalogo do backend e mostra apenas modelos operacionais. A escolha fica salva no ESP32 e vale para as proximas conversas.</p>
    </div>
  </div>

  <div class="panel" id="pDiag">
    <div class="ph"><b>Diagnostico</b><button class="x" onclick="closePanel()">fechar</button></div>
    <div class="pb">
      <div id="dList"></div>
      <p class="hint">Resposta bruta de /api/status:</p>
      <pre id="dRaw"></pre>
    </div>
  </div>

  <div class="panel" id="pSessoes">
    <div class="ph"><b>Sess&otilde;es</b><button class="x" onclick="closePanel()">fechar</button></div>
    <div class="pb">
      <div class="st" id="sesSt"><span class="dot"></span>Google Drive nao conectado</div>
      <div class="pcard"><b>Onde ficam</b><span><code>CanalQb_AI/sessoes/</code> na pasta do Drive que voc&ecirc; conectar.</span></div>
      <div class="pcard"><b>Formato</b><span>uma conversa por arquivo <code>AAAA-MM-DD_HHMM.jsonl</code>, uma mensagem JSON por linha (papel, texto, modelo, data).</span></div>
      <div class="pcard"><b>Nesta vers&atilde;o</b><span>o ESP32 guarda s&oacute; a conversa atual em mem&oacute;ria (6 turnos). Gravar e listar o hist&oacute;rico no Drive depende do backend, que ainda n&atilde;o tem esse endpoint.</span></div>
      <div class="btnrow"><a class="tool" href="/config" style="flex:1;text-align:center">Conectar Google Drive</a></div>
      <p class="hint">Sem Drive conectado n&atilde;o existe hist&oacute;rico: nada &eacute; simulado aqui.</p>
    </div>
  </div>

  <div class="panel" id="pProjetos">
    <div class="ph"><b>Projetos</b><button class="x" onclick="closePanel()">fechar</button></div>
    <div class="pb">
      <div class="st" id="prjSt"><span class="dot"></span>Google Drive nao conectado</div>
      <p class="hint" style="margin:0 0 10px">Um projeto &eacute; uma pasta com instru&ccedil;&otilde;es fixas, base de conhecimento e hist&oacute;rico pr&oacute;prio. O agente responde usando s&oacute; o que est&aacute; naquele projeto.</p>
      <div class="pcard"><b>project.json</b><span>provedor, modelo, contexto_tokens, trechos_por_pergunta, mensagens_de_historico</span></div>
      <div class="pcard"><b>instrucoes.md</b><span>regras fixas do projeto, enviadas antes de cada pergunta</span></div>
      <div class="pcard"><b>conhecimento/</b><span>arquivos .md .txt .py .html .csv .json usados na busca por trechos</span></div>
      <div class="pcard"><b>historico.jsonl</b><span>mensagens do projeto, uma por linha</span></div>
      <div class="pcard"><b>Pasta no Drive</b><span><code>CanalQb_AI/projetos/&lt;id&gt;/</code></span></div>
      <button class="row dis" onclick="soon('Criar projeto')"><span class="nm">Novo projeto</span><span class="ck">em breve</span></button>
      <button class="row dis" onclick="soon('Abrir projeto')"><span class="nm">Abrir projeto existente</span><span class="ck">em breve</span></button>
      <p class="hint">A estrutura acima j&aacute; &eacute; a definitiva; criar e carregar projetos depende do backend + Drive.</p>
    </div>
  </div>

  <div class="panel" id="pBiblioteca">
    <div class="ph"><b>Biblioteca</b><button class="x" onclick="closePanel()">fechar</button></div>
    <div class="pb">
      <div class="st" id="bibSt"><span class="dot"></span>Google Drive nao conectado</div>
      <div class="pcard"><b>Onde ficam</b><span>todos os arquivos enviados ficam em <code>CanalQb_AI/biblioteca/</code></span></div>
      <div class="pcard"><b>Uso</b><span>o mesmo arquivo pode ser anexado a uma conversa ou a um projeto, sem reenviar</span></div>
      <button class="row dis" onclick="soon('Enviar arquivo')"><span class="nm">Enviar arquivo</span><span class="ck">em breve</span></button>
      <button class="row dis" onclick="soon('Listar biblioteca')"><span class="nm">Listar arquivos do Drive</span><span class="ck">em breve</span></button>
      <p class="hint">O ESP32 n&atilde;o recebe nem lista arquivos nesta vers&atilde;o: upload e listagem ficam no backend.</p>
    </div>
  </div>

  <div class="panel" id="pAdd">
    <div class="ph"><b>Adicionar</b><button class="x" onclick="closePanel()">fechar</button></div>
    <div class="pb">
      <button class="row dis" onclick="soon('Envio de arquivos')"><span class="nm">Enviar arquivo, imagem ou PDF</span><span class="ck">em breve</span></button>
      <button class="row dis" onclick="soon('Google Drive')"><span class="nm">Adicionar do Google Drive</span><span class="ck">em breve</span></button>
      <button class="row dis" onclick="soon('Biblioteca')"><span class="nm">Selecionar da Biblioteca</span><span class="ck">em breve</span></button>
      <p class="hint">O ESP32 nao recebe arquivos nesta versao: upload e processamento de anexos ficam no backend (front.txt, secao 7.3).</p>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>
<script>
function $(id){return document.getElementById(id)}
let st={},busy=false,modelDirty=false;
function toast(t){const e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove('on'),2800)}
function sideToggle(){const s=$('side');if(window.innerWidth<=820)s.classList.toggle('open');else s.classList.toggle('hide')}
function navOn(p){
  let hit=false;
  document.querySelectorAll('nav .it').forEach(b=>{const m=b.getAttribute('data-p')===p;if(m)hit=true;b.classList.toggle('on',m)});
  if(!hit)document.querySelectorAll('nav .it').forEach(b=>b.classList.toggle('on',b.getAttribute('data-p')==='chat'));
}
function panel(id){
  document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'));
  $(id).classList.add('on');$('mask').classList.add('on');navOn(id);
}
function closePanel(){$('mask').classList.remove('on');navOn('chat')}
function soon(n){toast(n+' depende do backend/Drive e ainda nao esta no firmware')}
function add(cls,text){const d=document.createElement('div');d.className='msg '+cls;d.textContent=text;$('msgs').appendChild(d);$('chat').scrollTop=$('chat').scrollHeight;return d}
function filterMsgs(){
  const q=$('search').value.trim().toLowerCase();let n=0;
  document.querySelectorAll('#msgs .msg').forEach(m=>{
    const hit=!!q&&m.textContent.toLowerCase().includes(q);
    m.classList.toggle('hit',hit);if(hit){n++;m.scrollIntoView({block:'center'})}
  });
  if(q)toast(n?n+' mensagem(ns) com "'+q+'"':'nada encontrado na conversa atual');
}
function driveState(){
  const d=st.drive||{};
  if(d.connected)return{ok:true,txt:'Google Drive conectado'+(d.folder?' - '+d.folder:'')};
  return{ok:false,txt:'Google Drive nao conectado'};
}
function setDrive(id){
  const el=$(id);if(!el)return;const d=driveState();
  el.className='st'+(d.ok?' ok':'');
  el.innerHTML='<span class="dot"></span>'+d.txt;
}
function openSessoes(){setDrive('sesSt');panel('pSessoes')}
function openProjetos(){setDrive('prjSt');panel('pProjetos')}
function openBiblioteca(){setDrive('bibSt');panel('pBiblioteca')}
function renderModels(){
  const el=$('mList');const ms=st.models||[];
  if(!ms.length){el.innerHTML='<p class="hint">Nenhum modelo recebido do backend ainda. Abra esta tela quando o dispositivo estiver conectado.</p>';return}
  el.innerHTML='';
  ms.forEach(m=>{
    const b=document.createElement('button');b.className='row'+(m===st.selected_model?' on':'');
    b.innerHTML='<span class="nm">'+m.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</span>'+(m===st.selected_model?'<span class="ck">ativo</span>':'');
    b.onclick=()=>pickModel(m);el.appendChild(b);
  });
}
async function pickModel(m){
  modelDirty=true;
  try{
    const r=await fetch('/api/model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:m})});
    const j=await r.json();
    if(j.ok){st.selected_model=j.model;$('mBtn').textContent='Modelo: '+j.model;toast('Modelo ativo: '+j.model);renderModels();closePanel()}
    else toast('Modelo indisponivel: '+(j.error||m));
  }catch(e){toast('Falha ao trocar de modelo')}
  modelDirty=false;
}
function openModels(){renderModels();panel('pModels')}
function openDiag(){
  const k=[['Firmware',st.fw],['Hardware',st.model],['IP',st.ip],['Rede',st.ssid],['Sinal',(st.rssi||0)+' dBm'],['Backend',st.backend],['Modelo ativo',st.selected_model],['Padrao do backend',st.agent_model],['Ultimo modelo',st.last_model],['Contexto',(st.turns||0)+'/6'],['Uptime',Math.floor((st.uptime||0)/60)+' min'],['Catalogo',st.cfg_debug]];
  $('dList').innerHTML=k.map(x=>'<div class="kv"><span>'+x[0]+'</span><b>'+(x[1]||'-')+'</b></div>').join('');
  $('dRaw').textContent=JSON.stringify(st,null,1);
  panel('pDiag');
}
async function loadStatus(){
  try{
    const r=await fetch('/api/status');const j=await r.json();st=j;
    if(j.selected_model&&!modelDirty)$('mBtn').textContent='Modelo: '+j.selected_model;
    if(j.state==='connected'){
      $('st').textContent='Online - '+(j.ssid||'');
      $('meta').textContent='IP '+j.ip+' | '+(j.rssi||0)+' dBm | fw '+(j.fw||'?')+' | contexto: '+(j.turns||0)+'/6';
    }else{$('st').textContent=j.state||'offline'}
    $('sfw').textContent='fw '+(j.fw||'?')+' | '+(j.backend||'-');
  }catch(e){$('st').textContent='Sem conexao'}
}
async function newChat(){
  try{await fetch('/api/clear',{method:'POST'})}catch(e){}
  $('msgs').innerHTML='<div class="msg bot">Nova conversa. Envie uma mensagem que eu respondo usando a IA configurada no servidor.</div>';
  $('search').value='';toast('Conversa limpa');loadStatus();
}
async function send(ev){
  ev.preventDefault();
  const q=$('q');const text=q.value.trim();if(!text||busy)return;
  q.value='';$('btn').disabled=true;busy=true;
  add('user',text);
  const t=add('bot typing','digitando...');
  try{
    const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:text})});
    const j=await r.json();
    t.remove();
    if(j.ok){add('bot',j.reply||'(resposta vazia)');if(j.model)$('meta').textContent='ultimo modelo: '+j.model}
    else add('err','Erro: '+(j.error||'falha desconhecida'));
  }catch(e){t.remove();add('err','Falha ao falar com o ESP32: '+e)}
  busy=false;$('btn').disabled=false;q.focus();loadStatus();
}
$('q').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send(e)}});
loadStatus();setInterval(()=>{if(!busy)loadStatus()},6000);
</script>
</body>
</html>)HTML";
