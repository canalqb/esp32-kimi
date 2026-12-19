#pragma once
#include <Arduino.h>

// Pagina do AGENTE com modal de configuracoes (menu a direita).
// Gerado por firmware/scripts/build_web.py a partir de firmware/web/agent.html.
static const char AGENT_HTML[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAQAQAAAAAAAAAAAAAAAAAAAAAAAD/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8/r0//L59P/y+fP/8Pjx//L58//y+fT/8vn0//L59P/y+fT/8/r0////////////////////////////yOfP/2bGff9sx4P/csqH/77lxv+Fz5b/bsiD/2zIg/9tyIT/bciE/2TFfP/H6M3//////////////////////67duP+h2Kz/4PPk/9/y5P/v+fL/kdKf/6PZr//m9en/2e/e/9vw4P/K6dD/rt24//////////////////////+y37z/3vLj/3TKiP9mxXv/h9CX/9Pt2f+137//s+C8/3TKiP9+zZH/3/Lj/7LevP//////////////////////tuG//9bu3P9jxHr/bceB/3LJhv/O7NX/tN69/8rp0P/V7dv/7Pfu/7riw/+t3Lb//////////////////////63duP/Y7t3/q9y2/47Rnf+64sP/yejQ/7Tevv/I6M//ktOg/7jhwf/D5sv/q9u1///////////////////////H587/dcuK/8joz//P69X/w+bK/3HJhf+P053/yunR/8jpz//I6M7/gs6T/8bnzf////////////////////////////L59P/u9/D/7vfw/+/38f/x+fP/8Pjy/+738P/u9/D/7vfw//H58///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==">
<title>Intelig&ecirc;ncia CanalQb - Agente</title>
<style>
:root{--bg:#f2f6fc;--card:#fff;--line:#dde5f1;--txt:#16223d;--mut:#5d6e8e;--ac:#2563eb;--ac2:#0f9d76;--side:#101c34;--side2:#1b2947;--fs:14px}
:root.dark{--bg:#0f172a;--card:#1e293b;--line:#334155;--txt:#f1f5f9;--mut:#94a3b8}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:var(--fs);background:var(--bg);color:var(--txt);display:flex;overflow:hidden}
body.rm *{transition:none!important;animation:none!important}
.side{width:250px;flex:0 0 250px;background:var(--side);color:#e6edf9;display:flex;flex-direction:column;padding:12px 10px;gap:8px;transition:margin-left .18s;z-index:20}
.side.hide{margin-left:-250px}
.brand{display:flex;align-items:center;gap:9px;padding:2px 4px 6px}
.logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;color:#fff;flex:0 0 34px}
.brand b{font-size:14px;display:block;line-height:1.2}
.brand span{font-size:10px;color:#9fb0cc}
.new{border:1px solid #2b3f68;background:#1a2b4c;color:#fff;border-radius:10px;padding:9px 11px;font-size:12px;font-weight:600;cursor:pointer;text-align:left;display:flex;align-items:center;gap:8px;font-family:inherit}
.new:hover{background:#23375e}
.srch{border:1px solid #26385c;background:#16233f;color:#e6edf9;border-radius:9px;padding:8px 10px;font-size:12px;outline:none;width:100%}
.srch::placeholder{color:#7f92b2}
nav{display:flex;flex-direction:column;gap:2px;overflow-y:auto;flex:1;padding-top:2px}
.it{display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:9px;font-size:13px;color:#c9d6ea;cursor:pointer;text-decoration:none;border:0;background:none;text-align:left;width:100%;font-family:inherit}
.it:hover{background:var(--side2);color:#fff}
.it.on{background:#24365c;color:#fff;font-weight:600}
.it .ic{width:17px;text-align:center;font-size:12px;opacity:.9}
.it .cnt{margin-left:auto;font-size:10px;background:#223458;color:#b8c7e0;padding:1px 6px;border-radius:999px;font-weight:600}
.it .chev{font-size:10px;opacity:.8;transition:transform .16s;margin-left:2px}
.it.exp .chev{transform:rotate(90deg)}
.sbranch{display:none;margin:2px 0 6px 14px;padding:2px 2px 2px 8px;border-left:1px solid #26385c;max-height:132px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#304772 transparent}
.sbranch.open{display:block}
.sbranch::-webkit-scrollbar{width:5px}
.sbranch::-webkit-scrollbar-thumb{background:#304772;border-radius:4px}
.sit{display:flex;align-items:center;gap:6px;height:32px;padding:0 8px;border-radius:7px;font-size:12px;color:#b8c7e0;cursor:pointer;border:0;background:none;text-align:left;width:100%;font-family:inherit;overflow:hidden}
.sit:hover{background:var(--side2);color:#fff}
.sit.on{background:#24365c;color:#fff;font-weight:600}
.sit span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.sit .sdel{border:0;background:none;color:#7f92b2;font-size:13px;cursor:pointer;padding:0 3px;line-height:1;opacity:0}
.sit .sdel.danger{color:#dc2626}
.danger{color:#dc2626}
.act.ghost.danger{color:#dc2626;border-color:#dc2626}
.sit:hover .sdel{opacity:1}
.sit .sdel:hover{color:#fca5a5}
.sit .sdel.danger:hover{color:#ef4444}
.sadd{display:flex;align-items:center;gap:6px;height:28px;padding:0 8px;border-radius:7px;font-size:11.5px;color:#93c5fd;cursor:pointer;border:0;background:none;text-align:left;width:100%;font-family:inherit}
.sadd:hover{background:var(--side2);color:#fff}
.sfoot{padding:8px 2px 0;border-top:1px solid #22314f;display:flex;flex-direction:column;gap:6px}
.cfgbtn{display:flex;align-items:center;gap:9px;padding:10px 11px;border-radius:10px;border:1px solid #2b3f68;background:#1a2b4c;color:#fff;font-size:13px;font-weight:600;cursor:pointer;width:100%;text-align:left;font-family:inherit}
.cfgbtn:hover{background:#243860}
.smeta{font-size:10px;color:#7f92b2;padding:0 4px;line-height:1.45}
main{flex:1;display:flex;flex-direction:column;min-width:0}
header{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line);background:var(--card)}
.burger{border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:9px;padding:8px 10px;cursor:pointer;font-size:14px;line-height:1}
h1{font-size:15px;margin:0}
.sub{color:var(--mut);font-size:11px;margin-top:1px}
.spacer{flex:1}
.tool{border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:11px;padding:9px 12px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tool:hover{filter:brightness(.96)}
.tool.rec{background:#dc2626;color:#fff;border-color:#dc2626}
.tool.on{background:var(--ac);color:#fff;border-color:var(--ac)}
.tool.wake{background:var(--ac2);color:#fff;border-color:var(--ac2)}
.banner{display:none;align-items:center;gap:10px;padding:8px 14px;background:#fdf3e3;border-bottom:1px solid #f2d9a8;color:#7c4f00;font-size:12px;flex-wrap:wrap}
.banner.on{display:flex}
.banner.chk{background:#eef4ff;border-bottom-color:#c7dafc;color:#1e40af}
.banner .bacts{margin-left:auto;display:flex;gap:6px;align-items:center}
.banner button{border:1px solid #d9a441;background:#fff;color:#7c4f00;border-radius:8px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer}
.banner button.pri{background:var(--ac);border-color:var(--ac);color:#fff}
.work{flex:1;display:flex;min-height:0;overflow:hidden;position:relative}
.chat{flex:1;overflow-y:auto;padding:18px 14px 10px;min-width:0}
.msgs{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
.msg{max-width:88%;padding:11px 14px;border-radius:16px;font-size:var(--fs);line-height:1.55;word-wrap:break-word;overflow-wrap:anywhere}
.msg.user{align-self:flex-end;background:var(--ac);color:#fff;border-bottom-right-radius:5px;white-space:pre-wrap}
.msg.bot{align-self:flex-start;background:var(--card);border:1px solid var(--line);border-bottom-left-radius:5px;width:fit-content;max-width:94%}
.msg.bot.rich{width:100%;max-width:100%}
.msg.err{align-self:flex-start;background:#fdecee;border:1px solid #f5b5bd;color:#9b1c2c;white-space:pre-wrap}
.msg.typing{color:var(--mut);font-style:italic}
.msg.hit{outline:2px solid #f59e0b;outline-offset:2px}
/* Rich-text content inside bot replies */
.rt{line-height:1.6}
.rt p{margin:0 0 9px}
.rt p:last-child{margin-bottom:0}
.rt h1,.rt h2,.rt h3,.rt h4{margin:12px 0 6px;line-height:1.3;font-weight:700}
.rt h1{font-size:1.32em;border-bottom:1px solid var(--line);padding-bottom:4px}
.rt h2{font-size:1.18em}
.rt h3{font-size:1.06em}
.rt ul,.rt ol{margin:6px 0 10px;padding-left:20px}
.rt li{margin:3px 0}
.rt blockquote{margin:8px 0;padding:8px 12px;border-left:3px solid var(--ac);background:var(--bg);border-radius:0 9px 9px 0;color:var(--mut)}
.rt hr{border:0;border-top:1px solid var(--line);margin:12px 0}
.rt a{color:var(--ac);text-decoration:underline}
.rt table{border-collapse:collapse;width:100%;margin:8px 0;font-size:12.5px}
.rt .twrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;margin:8px 0;background:var(--card)}
.rt th,.rt td{border:1px solid var(--line);padding:6px 10px;text-align:left}
.rt th{background:var(--bg);font-weight:700}
.rt .rimg{margin:8px 0;border:1px solid var(--line);border-radius:11px;overflow:hidden;background:var(--bg);display:inline-block;max-width:100%}
.rt .rimg img{display:block;max-width:100%;max-height:360px;cursor:zoom-in}
.rt .rimg figcaption{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;font-size:11px;color:var(--mut);border-top:1px solid var(--line)}
.cblk{margin:10px 0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#0f172a;color:#e2e8f0}
.cblk .chd{display:flex;align-items:center;gap:6px;padding:6px 10px;background:#1e293b;border-bottom:1px solid #334155;font-size:11px;color:#cbd5e1;flex-wrap:wrap}
.cblk .chd .clng{font-weight:700;color:#93c5fd;text-transform:uppercase;font-size:10px;padding:2px 6px;border-radius:5px;background:rgba(59,130,246,.18)}
.cblk .chd .cfn{font-family:ui-monospace,Consolas,monospace;color:#f1f5f9;font-size:11.5px;margin-right:auto}
.cblk .chd button{border:1px solid #475569;background:#0f172a;color:#e2e8f0;border-radius:7px;padding:3px 8px;font-size:11px;cursor:pointer;font-family:inherit}
.cblk .chd button:hover{background:#334155}
.cblk .chd button.pri{background:var(--ac);border-color:var(--ac);color:#fff}
.cblk pre{margin:0;padding:11px 12px;background:#0f172a;color:#e2e8f0;font-size:12px;line-height:1.48;overflow:auto;max-height:360px;border-radius:0;font-family:ui-monospace,Consolas,monospace}
.cblk .rprev{background:#fff;border-top:1px solid #334155;padding:0}
.cblk .rframe{width:100%;height:300px;border:0;display:block;background:#fff}
.rchart{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px;margin:10px 0}
.rchart .ctit{font-weight:700;font-size:13px;margin:0 0 8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.rchart svg{width:100%;height:auto;display:block;max-height:320px}
.mbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px;padding-top:8px;border-top:1px dashed var(--line)}
.mbar button{border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:8px;padding:4px 9px;font-size:11px;font-weight:600;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;gap:4px}
.mbar button:hover{border-color:var(--ac);color:var(--ac)}
.mbar button.dl{background:rgba(15,157,118,.1);border-color:rgba(15,157,118,.35);color:#0b6b52}
:root.dark .mbar button.dl{color:#5eead4}
/* Split-screen Canvas (Tela Dividida) */
.canvas{display:none;flex-direction:column;width:50%;min-width:340px;border-left:1px solid var(--line);background:var(--card);min-height:0}
.work.split .canvas{display:flex}
.cvbar{display:flex;align-items:center;gap:6px;padding:8px 12px;border-bottom:1px solid var(--line);background:var(--bg);flex-wrap:wrap}
.cvbar b{font-size:13px;margin-right:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cvtabs{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card)}
.cvtabs button{border:0;background:none;color:var(--mut);padding:5px 9px;font-size:11px;font-weight:600;cursor:pointer;font-family:inherit}
.cvtabs button.on{background:var(--ac);color:#fff}
.cvbar .cb{border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:8px;padding:5px 9px;font-size:11px;font-weight:600;cursor:pointer;font-family:inherit}
.cvbar .cb:hover{border-color:var(--ac)}
.cvbody{flex:1;min-height:0;display:flex;overflow:hidden;background:var(--bg)}
.cvpane{flex:1;min-width:0;min-height:0;overflow:auto;display:none}
.cvpane.on{display:flex;flex-direction:column}
.cvpane iframe{width:100%;flex:1;border:0;background:#fff}
.cvpane pre{margin:0;padding:14px;flex:1;max-height:none;border-radius:0;font-size:12px;line-height:1.5}
.cvpane.pviz{padding:14px;background:var(--card)}
.cvbody.both .cvpane{display:flex;flex-direction:column;width:50%}
.cvbody.both .cvpane+.cvpane{border-left:1px solid var(--line)}
.lbox{position:fixed;inset:0;background:rgba(8,14,28,.86);display:none;align-items:center;justify-content:center;flex-direction:column;gap:12px;padding:20px;z-index:130}
.lbox.on{display:flex}
.lbox img{max-width:92vw;max-height:80vh;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.5)}
.adbar{display:none;border-top:1px solid var(--line);background:var(--bg);padding:6px 12px;text-align:center}
.adbar.on{display:block}
.adlbl{font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:var(--mut);margin-bottom:3px}
footer{padding:10px 14px 14px;border-top:1px solid var(--line);background:var(--card)}
.form{max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:7px;align-items:stretch;position:relative}
.qwrap{position:relative;width:100%;display:flex;align-items:flex-end}
.ftools{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ftools .tool{padding:7px 11px;border-radius:10px;font-size:13px;max-width:none}
.atmenu{position:absolute;left:0;right:0;bottom:calc(100% + 6px);background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(10,20,40,.22);max-height:190px;overflow-y:auto;display:none;z-index:40;padding:4px}
.atmenu.on{display:block}
.atitem{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;border:0;background:none;color:var(--txt);padding:7px 10px;border-radius:8px;font-size:12.5px;cursor:pointer;text-align:left;font-family:inherit}
.atitem:hover{background:rgba(37,99,235,.1)}
.atitem small{color:var(--mut);font-size:11px;font-family:ui-monospace,Consolas,monospace}
.ndot{width:7px;height:7px;border-radius:50%;background:var(--ac2);flex:0 0 7px}
.ndot.off{background:#64748b}
textarea#q{width:100%;padding:12px 86px 12px 14px;border-radius:14px;border:1px solid var(--line);background:var(--bg);color:var(--txt);font-size:var(--fs);font-family:inherit;outline:none;resize:none;min-height:46px;max-height:150px;line-height:1.45}
textarea#q:focus{border-color:var(--ac)}
button.send{position:absolute;right:7px;bottom:7px;cursor:pointer;border:0;border-radius:10px;padding:7px 14px;font-size:12.5px;font-weight:700;color:#fff;background:var(--ac);box-shadow:0 2px 8px rgba(37,99,235,.22);transition:filter .15s}
button.send:hover{filter:brightness(1.07)}
button.send:disabled{opacity:.55;cursor:not-allowed}
.info{max-width:760px;margin:8px auto 0;font-size:11px;color:var(--mut);display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.qmod{margin-left:auto;border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:8px;padding:4px 8px;font-size:11px;font-weight:600;max-width:240px;cursor:pointer}
.pill{display:inline-flex;align-items:center;gap:6px;font-weight:600;color:#0b6b52}
.dot{width:7px;height:7px;border-radius:50%;background:var(--ac2);display:inline-block}
.mask{position:fixed;inset:0;background:rgba(12,22,40,.52);display:none;align-items:center;justify-content:center;padding:16px;z-index:50}
.mask.on{display:flex}
.panel{background:var(--card);color:var(--txt);border-radius:16px;width:100%;max-width:560px;max-height:84vh;display:none;flex-direction:column;box-shadow:0 18px 50px rgba(10,20,40,.32);border:1px solid var(--line)}
.panel.on{display:flex}
.ph{display:flex;align-items:center;gap:10px;padding:13px 16px;border-bottom:1px solid var(--line)}
.ph b{font-size:14px}
.ph .x{margin-left:auto;border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:9px;padding:3px 9px;cursor:pointer;font-size:16px;line-height:1.2;font-weight:600}
.pb{padding:14px 16px;overflow-y:auto;flex:1}
/* Modal de configuracoes com menu a direita */
.cmodal{background:var(--card);color:var(--txt);border-radius:18px;width:100%;max-width:940px;height:86vh;display:none;flex-direction:column;box-shadow:0 22px 60px rgba(10,20,40,.38);border:1px solid var(--line);overflow:hidden}
.cmodal.on{display:flex}
.cbody{display:flex;flex:1;min-height:0}
.ccontent{flex:1;overflow-y:auto;padding:18px 20px;min-width:0}
.cmenu{width:215px;flex:0 0 215px;border-left:1px solid var(--line);background:var(--bg);padding:10px 8px;overflow-y:auto;display:flex;flex-direction:column;gap:2px}
.cmi{border:0;background:none;color:var(--txt);text-align:left;padding:9px 11px;border-radius:9px;font-size:12.5px;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%}
.cmi:hover{background:rgba(37,99,235,.09)}
.cmi.on{background:var(--ac);color:#fff;font-weight:600}
.csec{display:none}
.csec.on{display:block}
.csec h2{font-size:17px;margin:0 0 4px}
.csec .lead{font-size:12px;color:var(--mut);margin:0 0 14px;line-height:1.5}
.grp{border:1px solid var(--line);border-radius:13px;overflow:hidden;margin-bottom:14px;background:var(--card)}
.frow{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:11px 14px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.frow:last-child{border-bottom:0}
.frow .fl{flex:1;min-width:190px}
.frow .fl b{font-size:13px;display:block}
.frow .fl span{font-size:11px;color:var(--mut);display:block;margin-top:2px;line-height:1.4}
.frow .fc{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.frow.col{flex-direction:column;align-items:stretch}
.frow.col .fc{width:100%}
select,input.fi,textarea.fi{border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:9px;padding:8px 10px;font-size:12.5px;font-family:inherit;outline:none}
input.fi,textarea.fi{width:100%}
textarea.fi{min-height:84px;resize:vertical}
input[type=color]{width:34px;height:30px;padding:0;border:1px solid var(--line);border-radius:7px;background:none;cursor:pointer}
.sw{display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer}
.sw input{width:16px;height:16px;accent-color:var(--ac)}
.act{border:0;border-radius:10px;padding:9px 14px;font-size:12.5px;font-weight:700;color:#fff;background:var(--ac);cursor:pointer;font-family:inherit}
.act:hover{filter:brightness(1.06)}
.act:disabled{opacity:.45;cursor:not-allowed}
.act.ghost{background:var(--bg);color:var(--txt);border:1px solid var(--line)}
.act.danger{background:#dc2626}
.row{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:11px;margin-bottom:8px;cursor:pointer;font-size:13px;background:var(--card);color:var(--txt);font-family:inherit;text-align:left;width:100%}
.row:hover{border-color:var(--ac)}
.row.on{border-color:var(--ac);background:rgba(37,99,235,.08)}
.row .nm{flex:1;word-break:break-all}
.row .ck{color:var(--ac);font-weight:800;font-size:11px}
.row.dis{cursor:not-allowed;opacity:.55}
.kv{display:flex;justify-content:space-between;gap:10px;font-size:12px;color:var(--mut);padding:7px 0;border-bottom:1px dashed var(--line)}
.kv:last-child{border-bottom:0}
.kv b{color:var(--txt);font-weight:600;text-align:right;word-break:break-all}
.hint{font-size:11px;color:var(--mut);line-height:1.5;margin:8px 0 0}
.st{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;padding:8px 11px;border-radius:10px;background:#fdf3e3;border:1px solid #f2d9a8;color:#8a5a00;margin-bottom:11px}
.st.ok{background:#e6f8f1;border-color:#9fe0c8;color:#0b6b52}
.st .dot{background:#d97706}
.st.ok .dot{background:var(--ac2)}
.pcard{border:1px solid var(--line);border-radius:11px;padding:10px 12px;margin-bottom:8px;background:var(--bg)}
.pcard b{font-size:12px;display:block;margin-bottom:3px}
.pcard span{font-size:11px;color:var(--mut);line-height:1.45}
code{background:var(--bg);border:1px solid var(--line);border-radius:5px;padding:1px 5px;font-size:11px;font-family:ui-monospace,Consolas,monospace;word-break:break-all}
pre{background:#0f1a30;color:#cfe0ff;font-size:10px;border-radius:10px;padding:10px;overflow:auto;max-height:190px;margin:8px 0 0}
.btnrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.kbd{display:inline-block;padding:2px 7px;border:1px solid var(--line);border-radius:6px;background:var(--bg);font-family:ui-monospace,Consolas,monospace;font-size:11px}
.tok{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:6px;margin-bottom:8px;align-items:center}
.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#16223d;color:#fff;font-size:12px;padding:10px 16px;border-radius:999px;opacity:0;pointer-events:none;transition:opacity .2s;z-index:120;max-width:90vw;text-align:center}
.toast.on{opacity:1}
.qdlg{position:fixed;inset:0;background:rgba(12,22,40,.58);backdrop-filter:blur(2px);z-index:115;display:none;align-items:center;justify-content:center;padding:16px}
.qdlg.on{display:flex}
.qdlg-box{background:var(--card);color:var(--txt);border:1px solid var(--line);border-radius:14px;padding:16px 18px;max-width:400px;width:100%;box-shadow:0 20px 50px rgba(0,0,0,.45)}
.qdlg-msg{font-size:13px;line-height:1.5;white-space:pre-line;margin-bottom:12px}
.qdlg-in{display:none;width:100%;margin-bottom:12px}
.qdlg-acts{display:flex;gap:8px;justify-content:flex-end}
.qtip{position:fixed;z-index:200;background:#0d1729;color:#e8eefc;border:1px solid #2b3f68;border-radius:8px;padding:6px 9px;font-size:11.5px;font-weight:600;line-height:1.25;max-width:240px;opacity:0;pointer-events:none;transform:translateY(4px);transition:opacity .12s,transform .12s;box-shadow:0 8px 22px rgba(0,0,0,.45)}
.qtip.on{opacity:1;transform:translateY(0)}
.tool.ic{padding:8px 10px;font-size:15px;line-height:1;min-width:38px;text-align:center}
.gate{position:fixed;inset:0;background:rgba(12,22,40,.52);backdrop-filter:blur(2px);color:var(--txt);z-index:100;overflow-y:auto;padding:20px;display:flex;justify-content:center;align-items:flex-start}
.gate.hide,.hide{display:none!important}
body:not(.is-admin) .admin-only{display:none!important}
.gwrap{max-width:740px;width:100%;margin:16px auto;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px 20px;box-shadow:0 22px 60px rgba(10,20,40,.38)}
.gtop{display:flex;align-items:center;gap:10px;margin-bottom:18px}
.gstep{display:flex;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:10px}
.gstep.done{border-color:#9fe0c8;background:#f4fdf9}
.gn{width:26px;height:26px;flex:0 0 26px;border-radius:50%;background:#eef3fb;color:#1d2c4e;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center}
.gstep.done .gn{background:var(--ac2);color:#fff}
.gmsg{font-size:12px;line-height:1.5;margin:8px 0 0;padding:8px 10px;border-radius:9px;background:#fdecee;border:1px solid #f5b5bd;color:#9b1c2c;display:none}
.gmsg.on{display:block}
.gmsg.ok{background:#e6f8f1;border-color:#9fe0c8;color:#0b6b52}
.omask{position:fixed;inset:0;background:rgba(12,22,40,.55);display:none;align-items:center;justify-content:center;padding:16px;z-index:110}
.omask.on{display:flex}
.obox{background:var(--card);color:var(--txt);border:1px solid var(--line);border-radius:16px;max-width:420px;width:100%;padding:20px;box-shadow:0 20px 55px rgba(10,20,40,.35)}
.spin{width:16px;height:16px;border:2.5px solid #dbe5f4;border-top-color:var(--ac);border-radius:50%;animation:sp .8s linear infinite;display:inline-block;vertical-align:middle;margin-right:8px}
@keyframes sp{to{transform:rotate(360deg)}}
.sback{display:none;position:fixed;inset:0;background:rgba(12,22,40,.42);z-index:19}
@media(max-width:820px){
 .side{position:fixed;top:0;bottom:0;left:0;margin-left:-250px;box-shadow:0 0 30px rgba(0,0,0,.35)}
 .side.open{margin-left:0}
 .sback.on{display:block}
 .cbody{flex-direction:column-reverse}
 .cmenu{width:100%;flex:0 0 auto;border-left:0;border-bottom:1px solid var(--line);flex-direction:row;overflow-x:auto}
 .cmi{white-space:nowrap;width:auto}
 .tok{grid-template-columns:1fr}
 .work.split .canvas{position:fixed;inset:0;width:100%;min-width:0;z-index:45;border-left:0}
 .cvbody.both{flex-direction:column}
 .cvbody.both .cvpane{width:100%;height:50%}
 .cvbody.both .cvpane+.cvpane{border-left:0;border-top:1px solid var(--line)}
}
</style>
</head>
<body>
<!-- Painel opcional do Google Drive (nunca bloqueia o template do ESP32) -->
<div class="gate hide" id="gate" onclick="if(event.target===this)closeGate()">
  <div class="gwrap hide" id="gLoading" style="text-align:center;padding:36px 20px">
    <div class="logo" style="margin:0 auto 14px">Qb</div>
    <b><span class="spin"></span>Verificando conex&atilde;o com o Google Drive...</b>
    <p class="hint" style="margin-top:8px">O agente j&aacute; est&aacute; ativo em segundo plano.</p>
    <div class="btnrow" style="justify-content:center"><button class="act ghost" type="button" onclick="closeGate()">Voltar ao agente</button></div>
  </div>
  <div class="gwrap" id="gForm">
    <div class="gtop">
      <div class="logo">Qb</div>
      <div><b>Intelig&ecirc;ncia CanalQb</b><div class="sub" id="gNet">Verificando conex&atilde;o deste computador...</div></div>
      <div class="spacer"></div>
      <span class="pill" id="gPill"><span class="dot"></span><span id="gPillTxt">Verificando Drive...</span></span>
      <button class="act ghost" type="button" style="padding:6px 10px;font-size:12px" onclick="closeGate()">&times; Fechar</button>
    </div>
    <h2 style="margin:0 0 6px;font-size:21px">Conectar o seu Google Drive</h2>
    <p class="hint" style="margin:0 0 16px;font-size:13px">Cada computador que acessa este endere&ccedil;o conecta &agrave; pr&oacute;pria conta Google Drive. Suas configura&ccedil;&otilde;es completas (geral, apar&ecirc;ncia, modelos, chaves de API, Cloudflare, sess&otilde;es e projetos) ficam salvas em <code>CanalQb_AI/</code> no seu Drive.</p>

    <div class="gstep" id="gs1">
      <div class="gn">1</div>
      <div style="flex:1;min-width:0">
        <b>Autorizar a sua conta Google</b>
        <p class="hint" style="margin:5px 0 8px">Abre a janela modal de login Google (escopo <code>drive.file</code>). Ao aprovar, a janela fecha sozinha e atualiza automaticamente.</p>
        <div class="btnrow">
          <button class="act" id="gAuthBtn" onclick="startOAuth()">Conectar Google Drive</button>
          <button class="act ghost" onclick="checkGate()">Verificar conex&atilde;o</button>
        </div>
        <div class="gmsg" id="gAuthMsg"></div>
      </div>
    </div>

    <div class="gstep" id="gs2">
      <div class="gn">2</div>
      <div style="flex:1;min-width:0">
        <b>Pasta do Google Drive</b>
        <p class="hint" style="margin:5px 0 8px">Cole o link/ID da pasta ou deixe em branco para criar <code>CanalQb_AI/</code> automaticamente no seu Drive.</p>
        <div class="btnrow" style="align-items:center">
          <input class="fi" id="gFolder" style="flex:1;min-width:220px" placeholder="https://drive.google.com/drive/folders/... (ou deixe vazio)">
          <button class="act" onclick="saveGateFolder()">Salvar pasta</button>
        </div>
        <div class="gmsg" id="gFolMsg"></div>
      </div>
    </div>

    <div class="gstep" id="gs3">
      <div class="gn">3</div>
      <div style="flex:1;min-width:0">
        <b>Voltar ao Agente</b>
        <p class="hint" id="gs3txt" style="margin:5px 0 8px">O ESP32 funciona normalmente mesmo enquanto voc&ecirc; conecta ou verifica o Google Drive.</p>
        <div class="btnrow"><button class="act" id="gOpenBtn" type="button" onclick="closeGate()">Abrir o agente</button></div>
      </div>
    </div>
  </div>
</div>

<div class="omask" id="omask" role="dialog" aria-modal="true" aria-label="Autorizacao Google">
  <div class="obox">
    <b style="display:block;font-size:15px;margin-bottom:6px"><span class="spin"></span>Autorizando no Google Drive...</b>
    <p class="hint" style="margin:0 0 12px;font-size:12.5px">Conclua o login na janela do Google. Ao aprovar, ela fecha sozinha e esta tela atualiza automaticamente.</p>
    <div class="btnrow">
      <button class="act" onclick="focusPopup()">Trazer janela para frente</button>
      <button class="act ghost" onclick="cancelOAuth()">Cancelar</button>
    </div>
  </div>
</div>

<div class="sback" id="sideBack" onclick="closeSide()"></div>
<aside class="side" id="side">
  <div class="brand">
    <div class="logo">Qb</div>
    <div><b>Intelig&ecirc;ncia CanalQb</b><span>Agente no ESP32-S3</span></div>
  </div>
  <button class="new" onclick="newChat()"><span>+</span> Nova conversa</button>
  <input class="srch" id="search" placeholder="Pesquisar na conversa" oninput="filterMsgs()">
  <nav>
    <button class="it on" data-p="chat" onclick="closeModal()"><span class="ic">&#128172;</span> Chat</button>
    <button class="it" id="navSess" data-p="pSessoes" onclick="toggleBranch('Sess')"><span class="ic">&#128220;</span> Sess&otilde;es<span class="cnt" id="cntSess">0</span><span class="chev">&#9656;</span></button>
    <div class="sbranch" id="branchSess"></div>
    <button class="it" id="navProj" data-p="pProjetos" onclick="toggleBranch('Proj')"><span class="ic">&#128193;</span> Projetos<span class="cnt" id="cntProj">0</span><span class="chev">&#9656;</span></button>
    <div class="sbranch" id="branchProj"></div>
    <button class="it" id="navNet" data-p="pRede" onclick="toggleBranch('Net')"><span class="ic">&#127760;</span> Rede<span class="cnt" id="cntNet">0</span><span class="chev">&#9656;</span></button>
    <div class="sbranch" id="branchNet"></div>
    <button class="it" id="navBt" data-p="pBluetooth" onclick="toggleBranch('Bt')"><span class="ic">&#5842;</span> Bluetooth<span class="cnt" id="cntBt">0</span><span class="chev">&#9656;</span></button>
    <div class="sbranch" id="branchBt"></div>
    <button class="it" data-p="pBiblioteca" onclick="openPanel('pBiblioteca')"><span class="ic">&#128218;</span> Biblioteca</button>
  </nav>
  <div class="sfoot">
    <button class="cfgbtn" id="openCfgBtn" onclick="openCfg('geral')"><span>&#9881;</span> Configura&ccedil;&otilde;es</button>
    <div class="smeta" id="sfw">fw -</div>
  </div>
</aside>

<main>
  <header>
    <button class="burger" onclick="sideToggle()" data-tip="Mostrar ou ocultar menu">&#9776;</button>
    <div><h1>Agente</h1><div class="sub">conversa com a IA configurada no servidor</div></div>
    <div class="spacer"></div>
  </header>

  <div class="banner" id="drvBanner">
    <span id="drvBannerTxt"><b>Google Drive n&atilde;o conectado:</b> conecte sua conta para sincronizar sess&otilde;es, projetos, chaves e configura&ccedil;&otilde;es.</span>
    <div class="bacts" id="drvBannerActs">
      <button type="button" class="pri" onclick="startOAuth()">Conectar Google Drive</button>
      <button type="button" onclick="openGate()">Configurar pasta</button>
    </div>
  </div>

  <div class="work" id="work">
    <div class="chat" id="chat">
      <div class="banner hide" id="sharedProjBar" style="margin:8px 12px 0;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span id="sharedProjInfo"><b>Projeto compartilhado</b></span>
        <div class="bacts">
          <label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;cursor:pointer"><input type="checkbox" id="sharedAiOn" checked> Responder com IA</label>
          <button type="button" class="pri" onclick="inviteSharedProject()">+ Convidar e-mail</button>
          <button type="button" onclick="exitSharedProject()">Sair</button>
        </div>
      </div>
      <div class="msgs" id="msgs">
        <div class="msg bot"><div class="rt"><p>Ol&aacute;! Sou o agente da <b>Intelig&ecirc;ncia CanalQb</b>. Envie uma mensagem que eu respondo com texto rico, c&oacute;digo para download, tabelas, gr&aacute;ficos, imagens e previews interativos.</p></div></div>
      </div>
    </div>
    <section class="canvas" id="canvas" aria-label="Tela dividida de preview e codigo">
      <div class="cvbar">
        <b id="cvTitle">Preview visual</b>
        <div class="cvtabs">
          <button type="button" id="cvtPrev" class="on" onclick="setCanvasTab('prev')">Preview</button>
          <button type="button" id="cvtCode" onclick="setCanvasTab('code')">C&oacute;digo</button>
          <button type="button" id="cvtBoth" onclick="setCanvasTab('both')">Dividido</button>
        </div>
        <button class="cb" type="button" onclick="copyCanvas()" data-tip="Copiar conte&uacute;do">&#128203;</button>
        <button class="cb" type="button" onclick="downloadCanvas()" data-tip="Baixar arquivo">&#11015;</button>
        <button class="cb" type="button" onclick="closeCanvas()" data-tip="Fechar Tela dividida">&times;</button>
      </div>
      <div class="cvbody" id="cvBody">
        <div class="cvpane pviz on" id="cvPrev"></div>
        <div class="cvpane" id="cvCode"><pre id="cvPre"></pre></div>
      </div>
    </section>
  </div>

  <div class="adbar" id="adBar" aria-label="Publicidade">
    <div class="adlbl">Publicidade</div>
    <div id="adSlot"></div>
  </div>

  <footer>
    <form class="form" onsubmit="send(event)">
      <div class="atmenu" id="atMenu"></div>
      <div class="qwrap">
        <textarea id="q" rows="1" placeholder="Digite sua mensagem, @hostname ou diga CanalQb..." maxlength="2000"></textarea>
        <button class="send" id="btn" type="submit">Enviar</button>
      </div>
      <div class="ftools">
        <button class="tool ic" type="button" onclick="openPanel('pAdd')" data-tip="Adicionar anexo">+</button>
        <button class="tool ic" type="button" id="micBtn" onclick="toggleDictation()" data-tip="Falar e enviar automaticamente">&#127908;</button>
        <button class="tool ic" type="button" id="wakeBtn" onclick="toggleWake()" data-tip="Escuta por palavra-chave CanalQb">&#128066;</button>
        <button class="tool ic" type="button" id="spkBtn" onclick="toggleVoiceReply()" data-tip="Resposta por voz Humana HD">&#128266;</button>
      </div>
    </form>
    <div class="info">
      <span class="pill"><span class="dot"></span><span id="st">Verificando...</span></span>
      <span id="meta"></span>
      <select class="qmod" id="qMod" title="Troca rapida de modelo de IA" aria-label="Troca rapida de modelo de IA" onchange="if(this.value)pickModel(this.value)"><option value="">Modelo...</option></select>
    </div>
  </footer>
</main>

<div class="mask" id="mask" onclick="if(event.target===this)closeModal()">
  <!-- Modal de Configuracoes (menu a direita) -->
  <div class="cmodal" id="cfgModal" role="dialog" aria-modal="true" aria-label="Configuracoes">
    <div class="ph"><b>Configura&ccedil;&otilde;es</b><span class="sub" id="cfgDriveTag"></span><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="cbody">
      <div class="ccontent" id="cContent">

        <!-- 1. GERAL -->
        <section class="csec on" id="cs-geral">
          <h2>Geral</h2>
          <p class="lead">Idioma do agente, comportamento da tecla Enter e vari&aacute;veis globais do prompt mestre.</p>
          <div class="grp">
            <div class="frow">
              <div class="fl"><b>Idioma do agente</b><span>Em qual idioma o agente deve conversar com voc&ecirc;</span></div>
              <div class="fc">
                <select id="pLang">
                  <option value="pt-BR">Portugu&ecirc;s (Brasil)</option>
                  <option value="en">English</option>
                  <option value="es">Espa&ntilde;ol</option>
                  <option value="auto">Detectar automaticamente</option>
                </select>
              </div>
            </div>
            <div class="frow">
              <div class="fl"><b>Enviar mensagem</b><span>Escolha quando Enter envia um prompt ou insere uma nova linha</span></div>
              <div class="fc">
                <select id="pEnter">
                  <option value="send">Enter envia (Shift+Enter quebra linha)</option>
                  <option value="newline">Enter quebra linha (Ctrl+Enter envia)</option>
                </select>
              </div>
            </div>
          </div>
          <div class="grp">
            <div class="frow"><div class="fl"><b>NOME_CANAL</b><span>Persona, H1, author do schema e CTA</span></div><div class="fc" style="min-width:240px"><input class="fi" id="vNomeCanal" placeholder="@CanalQb"></div></div>
            <div class="frow"><div class="fl"><b>NOME_PAGINA</b><span>Nome curto sem @ (aria-labels, alt de logos)</span></div><div class="fc" style="min-width:240px"><input class="fi" id="vNomePag" placeholder="CanalQb"></div></div>
            <div class="frow"><div class="fl"><b>DOMINIO</b><span>Origem do canonical, schema e links absolutos</span></div><div class="fc" style="min-width:240px"><input class="fi" id="vDominio" placeholder="https://canalqb.com.br"></div></div>
            <div class="frow"><div class="fl"><b>NICHO</b><span>Assuntos principais do canal</span></div><div class="fc" style="min-width:240px"><input class="fi" id="vNicho" placeholder="tecnologia, automacao, scripting..."></div></div>
            <div class="frow"><div class="fl"><b>URL_YOUTUBE</b><span>Link oficial do canal no YouTube</span></div><div class="fc" style="min-width:240px"><input class="fi" id="vYoutube" placeholder="https://www.youtube.com/channel/..."></div></div>
            <div class="frow col"><div class="fl"><b>Outras vari&aacute;veis do prompt (chave = valor)</b><span>Uma por linha: URL_BUSCA_INTERNA, URL_BANNER, LOGO_SCHEMA, SOCIAL_*, etc.</span></div><div class="fc"><textarea class="fi" id="vExtra" placeholder="SOCIAL_INSTAGRAM = canalqb&#10;SOCIAL_TELEGRAM = canalqb"></textarea></div></div>
          </div>
          <div class="btnrow"><button class="act" onclick="savePrefs()">Salvar Geral</button></div>
          <p class="hint">Salvo na NVS do ESP32 e enviado como contexto do sistema no <code>/api/chat</code>. Quando o Google Drive estiver conectado, sincroniza com <code>CanalQb_AI/config/</code>.</p>
        </section>

        <!-- 2. APARENCIA -->
        <section class="csec" id="cs-aparencia">
          <h2>Apar&ecirc;ncia</h2>
          <p class="lead">Escolha o modo de cor, cores personalizadas, tamanho da fonte e movimento.</p>
          <div class="grp">
            <div class="frow">
              <div class="fl"><b>Modo de cor</b><span>Use cores claras ou escuras ou siga o sistema</span></div>
              <div class="fc">
                <select id="pTheme" onchange="applyTheme()">
                  <option value="system">Sistema</option>
                  <option value="light">Claro</option>
                  <option value="dark">Escuro</option>
                </select>
              </div>
            </div>
            <div class="frow">
              <div class="fl"><b>Destaque</b><span>Cor dos bot&otilde;es principais e controles selecionados</span></div>
              <div class="fc"><input type="color" id="pAccent" value="#2563eb" oninput="applyTheme()"></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Fundo</b><span>Cor de fundo do conte&uacute;do (deixe vazio para usar o tema)</span></div>
              <div class="fc"><input type="color" id="pBgC" value="#f2f6fc" oninput="$('pBg').value=this.value;applyTheme()"><input class="fi" id="pBg" style="width:96px" placeholder="padrao" oninput="applyTheme()"></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Primeiro plano</b><span>Cor principal do texto (vazio usa o tema)</span></div>
              <div class="fc"><input type="color" id="pFgC" value="#16223d" oninput="$('pFg').value=this.value;applyTheme()"><input class="fi" id="pFg" style="width:96px" placeholder="padrao" oninput="applyTheme()"></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Tamanho da fonte da IU</b><span>Tamanho base do texto nas conversas</span></div>
              <div class="fc">
                <select id="pFont" onchange="applyTheme()">
                  <option value="13">Compacto (13 px)</option>
                  <option value="14">Padr&atilde;o (14 px)</option>
                  <option value="16">Grande (16 px)</option>
                </select>
              </div>
            </div>
            <div class="frow">
              <div class="fl"><b>Reduzir movimento</b><span>Desativa anima&ccedil;&otilde;es da interface</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pRedMot" onchange="applyTheme()"> Ativar</label></div>
            </div>
          </div>
          <div class="btnrow">
            <button class="act" onclick="savePrefs()">Salvar Apar&ecirc;ncia</button>
            <button class="act ghost" onclick="resetTheme()">Restaurar cores padr&atilde;o</button>
          </div>
        </section>

        <!-- 3. NOTIFICACOES -->
        <section class="csec" id="cs-notif">
          <h2>Notifica&ccedil;&otilde;es</h2>
          <p class="lead">Alertas do navegador quando o agente terminar uma resposta longa.</p>
          <div class="grp">
            <div class="frow">
              <div class="fl"><b>Notifica&ccedil;&atilde;o ao concluir resposta</b><span>Usa a API de notifica&ccedil;&otilde;es do navegador quando a aba est&aacute; em segundo plano</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pNotif"> Ativar</label></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Som discreto</b><span>Emite aviso sonoro ao receber resposta</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pSound" disabled> Em breve</label></div>
            </div>
          </div>
          <div class="btnrow">
            <button class="act" onclick="savePrefs()">Salvar</button>
            <button class="act ghost" onclick="reqNotif()">Pedir permiss&atilde;o no navegador</button>
          </div>
        </section>

        <!-- 4. VOZ -->
        <section class="csec" id="cs-voz">
          <h2>Voz</h2>
          <p class="lead">Vozes humanas neurais em alta defini&ccedil;&atilde;o (Gemini HD) no servidor com fallback offline, al&eacute;m de ditado e palavra-chave &ldquo;CanalQb&rdquo;.</p>
          <div class="st ok" id="vozSt"><span class="dot"></span>Vozes humanas HD ativas</div>
          <div class="grp">
            <div class="frow">
              <div class="fl"><b>Voz humana (HD)</b><span>Vozes humanas reais em portugu&ecirc;s do Brasil (Gemini Neural HD) com fallback autom&aacute;tico</span></div>
              <div class="fc"><select id="pVoice" style="max-width:300px"><option value="hd:Aoede">Aoede [Humana HD] - Feminina suave</option></select></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Velocidade e tom da fala</b><span>Ajuste fino para soar mais natural</span></div>
              <div class="fc">
                <select id="pVoiceRate">
                  <option value="0.9">Mais devagar (0.9x)</option>
                  <option value="1">Normal (1.0x)</option>
                  <option value="1.08">Fluida (1.08x)</option>
                  <option value="1.2">R&aacute;pida (1.2x)</option>
                </select>
                <select id="pVoicePitch" title="Tom da voz">
                  <option value="0.95">Tom mais grave</option>
                  <option value="1">Tom normal</option>
                  <option value="1.05">Tom suave</option>
                </select>
              </div>
            </div>
            <div class="frow">
              <div class="fl"><b>Ler respostas automaticamente</b><span>L&ecirc; em voz alta toda resposta recebida do agente (mesmo do bot&atilde;o &#128266;)</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pAutoSpeak" onchange="syncVoiceUi()"> Ativar</label></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Enviar automaticamente ao terminar de falar</b><span>Pressiona Enter automaticamente assim que o microfone termina de ouvir</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pVoiceAutoSend" checked> Ativar</label></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Palavra de ativa&ccedil;&atilde;o &ldquo;CanalQb&rdquo;</b><span>Mant&eacute;m escuta cont&iacute;nua; ao dizer &ldquo;CanalQb&rdquo;, ativa o microfone para sua pergunta (mesmo do bot&atilde;o &#128066;)</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pWakeOn" onchange="if(this.checked!==wakeActive)toggleWake()"> Ativar</label></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Idioma do ditado</b><span>Idioma usado pelo bot&atilde;o de microfone no chat</span></div>
              <div class="fc">
                <select id="pDictLang">
                  <option value="pt-BR">Portugu&ecirc;s (Brasil)</option>
                  <option value="en-US">English (US)</option>
                  <option value="es-ES">Espa&ntilde;ol</option>
                </select>
              </div>
            </div>
            <div class="frow">
              <div class="fl"><b>Ativar ditado no chat</b><span>Exibe e habilita o bot&atilde;o de microfone ao lado do campo de mensagem</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pDictOn" checked onchange="syncVoiceUi()"> Ativar</label></div>
            </div>
          </div>
          <div class="btnrow">
            <button class="act" type="button" onclick="savePrefs()">Salvar Voz no Drive</button>
            <button class="act ghost" type="button" onclick="speakText('Ol\u00e1! A leitura em voz alta da Intelig\u00eancia CanalQb est\u00e1 funcionando.')">Testar voz</button>
            <button class="act ghost" type="button" onclick="stopSpeak()">Parar leitura</button>
          </div>
        </section>

        <!-- 5. PERSONALIZACAO -->
        <section class="csec" id="cs-pers">
          <h2>Personaliza&ccedil;&atilde;o</h2>
          <p class="lead">Estilo, tom e instru&ccedil;&otilde;es extras que moldam todas as respostas do agente.</p>
          <div class="grp">
            <div class="frow">
              <div class="fl"><b>Estilo e tom b&aacute;sicos</b><span>Tom geral das respostas do agente</span></div>
              <div class="fc">
                <select id="pTone">
                  <option value="direto">Direto e objetivo</option>
                  <option value="didatico">Did&aacute;tico (passo a passo)</option>
                  <option value="tecnico">T&eacute;cnico aprofundado</option>
                  <option value="amigavel">Amig&aacute;vel</option>
                </select>
              </div>
            </div>
            <div class="frow">
              <div class="fl"><b>Uso de emojis</b><span>Com que frequ&ecirc;ncia o agente usa emojis</span></div>
              <div class="fc">
                <select id="pEmoji">
                  <option value="nenhum">Nenhum</option>
                  <option value="pouco">Pouco</option>
                  <option value="normal">Normal</option>
                </select>
              </div>
            </div>
            <div class="frow col">
              <div class="fl"><b>Instru&ccedil;&otilde;es adicionais</b><span>Regras pessoais enviadas no prompt do sistema (m&aacute;x. 600 caracteres)</span></div>
              <div class="fc"><textarea class="fi" id="pInstr" maxlength="600" placeholder="Ex.: responda com exemplos pr&aacute;ticos e comandos prontos para PowerShell."></textarea></div>
            </div>
            <div class="frow">
              <div class="fl"><b>Mem&oacute;ria persistente entre sess&otilde;es</b><span>Salva automaticamente todas as sess&otilde;es em <code>CanalQb_AI/sessoes/</code> no seu Google Drive</span></div>
              <div class="fc"><label class="sw"><input type="checkbox" id="pPersistMem" checked onchange="savePrefs(true)"> Ativo no Drive</label></div>
            </div>
          </div>
          <div class="btnrow"><button class="act" onclick="savePrefs()">Salvar Personaliza&ccedil;&atilde;o</button></div>
        </section>

        <!-- 6. TECLADO -->
        <section class="csec" id="cs-teclado">
          <h2>Teclado</h2>
          <p class="lead">Atalhos ativos nesta interface. O comportamento do Enter tamb&eacute;m pode ser trocado em Geral.</p>
          <div class="grp">
            <div class="frow"><div class="fl"><b>Enviar mensagem</b><span>Conforme op&ccedil;&atilde;o escolhida em Geral</span></div><div class="fc"><span class="kbd" id="kbdSend">Enter</span></div></div>
            <div class="frow"><div class="fl"><b>Nova linha no campo de mensagem</b><span>Insere quebra de linha sem enviar</span></div><div class="fc"><span class="kbd" id="kbdNl">Shift + Enter</span></div></div>
            <div class="frow"><div class="fl"><b>Fechar modal ou painel</b><span>Volta para a conversa</span></div><div class="fc"><span class="kbd">Esc</span></div></div>
            <div class="frow"><div class="fl"><b>Abrir configura&ccedil;&otilde;es</b><span>Atalho r&aacute;pido de teclado</span></div><div class="fc"><span class="kbd">Ctrl + ,</span></div></div>
          </div>
        </section>

        <!-- 7. CHATS / SESSOES -->
        <section class="csec" id="cs-chats">
          <h2>Chats (Sess&otilde;es)</h2>
          <p class="lead">Chat &eacute; o mesmo que sess&atilde;o. Sess&otilde;es arquivadas e o c&aacute;lculo de espa&ccedil;o usam a cota do seu Google Drive.</p>
          <div class="st" id="cDrvSt"><span class="dot"></span>Google Drive n&atilde;o conectado</div>
          <div class="grp">
            <div class="frow"><div class="fl"><b>Conversa atual na RAM do ESP32</b><span>Contexto curto enviado ao servidor</span></div><div class="fc"><b id="cTurns">0/6 turnos</b></div></div>
            <div class="frow"><div class="fl"><b>Pasta de sess&otilde;es no Drive</b><span><code>CanalQb_AI/sessoes/</code></span></div><div class="fc"><b id="cDrvFolder">-</b></div></div>
            <div class="frow"><div class="fl"><b>Espa&ccedil;o usado no Google Drive</b><span>Calculado via API <code>about?fields=storageQuota</code></span></div><div class="fc"><b id="cQuota">conecte o Drive para consultar</b></div></div>
            <div class="frow"><div class="fl"><b>Chats arquivados</b><span>Consulte ou restaure sess&otilde;es arquivadas em <code>CanalQb_AI/sessoes/arquivados/</code></span></div><div class="fc"><button class="act ghost" type="button" onclick="openDriveFolder()">Abrir no Drive</button></div></div>
          </div>
          <div class="btnrow">
            <button class="act ghost" onclick="newChat()">Limpar conversa atual</button>
            <button class="act" onclick="openGate()">Gerenciar Google Drive</button>
          </div>
        </section>

        <!-- 8. CONTROLAR DADOS -->
        <section class="csec" id="cs-dados">
          <h2>Controlar dados</h2>
          <p class="lead">Privacidade, reten&ccedil;&atilde;o e controle sobre o que fica no ESP32 e no Google Drive.</p>
          <div class="grp">
            <div class="frow"><div class="fl"><b>Hist&oacute;rico em mem&oacute;ria</b><span>Apaga imediatamente as 6 trocas mantidas na RAM do ESP32</span></div><div class="fc"><button class="act ghost" onclick="newChat()">Limpar agora</button></div></div>
            <div class="frow"><div class="fl"><b>Arquivar todos os chats</b><span>Move as sess&otilde;es do Drive para <code>sessoes/arquivados/</code></span></div><div class="fc"><button class="act ghost" type="button" onclick="archiveAllSessions()">Arquivar todos</button></div></div>
            <div class="frow"><div class="fl"><b>Exportar dados</b><span>Baixa c&oacute;pia JSON das configura&ccedil;&otilde;es, sess&otilde;es e projetos do Drive</span></div><div class="fc"><button class="act ghost" type="button" onclick="exportAllData()">Exportar JSON</button></div></div>
            <div class="frow"><div class="fl"><b>Excluir todos os chats</b><span>Move todos os arquivos de <code>CanalQb_AI/sessoes/</code> para a lixeira</span></div><div class="fc"><button class="act danger" type="button" onclick="deleteAllSessions()">Excluir todos</button></div></div>
            <div class="frow"><div class="fl"><b>Links compartilhados</b><span>Nenhum link compartilhado gerado pelo ESP32</span></div><div class="fc"><span class="hint" style="margin:0">0 links</span></div></div>
          </div>
          <p class="hint">Pol&iacute;ticas p&uacute;blicas: <a href="https://canalqb.com.br/privacidade.html" target="_blank" rel="noopener">Privacidade</a> &middot; <a href="https://canalqb.com.br/termos.html" target="_blank" rel="noopener">Termos</a>.</p>
        </section>

        <!-- 9. TOKENS E APIS -->
        <section class="csec" id="cs-tokens">
          <h2>Tokens, APIs e senhas</h2>
          <p class="lead">Chaves de API dos provedores de IA (salvas no servidor e usadas pelo agente) e cofre de tokens/APIs com 3 campos: <b>nome</b>, <b>link</b> e <b>valor</b>.</p>
          <div class="grp" style="padding:12px">
            <b style="font-size:13px;display:block;margin-bottom:8px">Chaves de API dos modelos (servidor)</b>
            <div class="tok" style="grid-template-columns:180px 1fr auto">
              <select id="ckProv"><option value="">Carregando...</option></select>
              <input class="fi" id="ckKey" type="password" placeholder="Cole a chave / token da API do provedor">
              <button class="act" onclick="saveProvKey('ck')">Salvar chave</button>
            </div>
            <div id="ckList"><p class="hint">Carregando provedores...</p></div>
          </div>
          <div class="grp" style="padding:12px">
            <b style="font-size:13px;display:block;margin-bottom:8px">Outros tokens, APIs e senhas (3 campos)</b>
            <div class="tok">
              <input class="fi" id="tName" placeholder="Nome (ex.: GitHub Token)">
              <input class="fi" id="tLink" placeholder="Link (opcional)">
              <input class="fi" id="tVal" type="password" placeholder="Valor / chave">
              <button class="act" onclick="addToken()">Adicionar</button>
            </div>
            <div id="tokList"><p class="hint">Nenhum item cadastrado neste dispositivo.</p></div>
          </div>
          <p class="hint">As chaves dos modelos ficam no servidor (nunca na flash do ESP32) e s&atilde;o exibidas apenas mascaradas. Os 3 campos abaixo ficam na NVS local (mascarados).</p>
        </section>

        <!-- 10. CLOUDFLARE / ACESSO EXTERNO -->
        <section class="csec" id="cs-ext">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <h2 style="margin:0">Cloudflare / Acesso externo</h2>
            <button class="act" type="button" onclick="openCfGuide()">Passo a passo no Cloudflare</button>
          </div>
          <p class="lead">Dados internos do ESP32 e configura&ccedil;&atilde;o completa do <b>Cloudflare Tunnel (Zero Trust)</b>, compat&iacute;vel com o t&uacute;nel <code>orquestrador</code> j&aacute; instalado no PC. Salvo em <code>CanalQb_AI/config/config_cloudflare.json</code> no Google Drive.</p>
          <div class="grp">
            <div class="frow"><div class="fl"><b>IP interno na rede local</b><span>Endere&ccedil;o atual do ESP32</span></div><div class="fc"><b id="eIp">-</b></div></div>
            <div class="frow"><div class="fl"><b>Rede Wi-Fi interna</b><span>SSID e sinal</span></div><div class="fc"><b id="eSsid">-</b></div></div>
            <div class="frow"><div class="fl"><b>Porta HTTPS interna</b><span>Servidor embarcado (TLS)</span></div><div class="fc"><b>443 (https://<span id="eHost">-</span>/)</b></div></div>
            <div class="frow"><div class="fl"><b>MAC do dispositivo</b><span>Use no roteador para fixar IP (DHCP est&aacute;tico)</span></div><div class="fc"><b id="eMac">-</b></div></div>
            <div class="frow"><div class="fl"><b>Origem alvo do t&uacute;nel (Service URL)</b><span>Destino apontado pelo cloudflared</span></div><div class="fc"><code id="eTarget">https://192.168.0.15:443</code></div></div>
          </div>
          <div class="grp">
            <div class="frow"><div class="fl"><b>Dom&iacute;nio / Hostname externo</b><span>URL p&uacute;blica no Cloudflare DNS (ex.: <code>https://esp32.canalqb.com.br</code>)</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pExtUrl" placeholder="https://esp32.canalqb.com.br" oninput="renderCfYaml()"></div></div>
            <div class="frow"><div class="fl"><b>Modo de acesso externo</b><span>Gerenciado no Zero Trust (como o Orquestrador) ou local</span></div><div class="fc">
              <select id="pExtMode" onchange="renderCfYaml()">
                <option value="cloudflare">Cloudflare Tunnel Zero Trust (remoto / token)</option>
                <option value="cloudflare_yml">Cloudflare Tunnel local (config.yml)</option>
                <option value="reverse">Proxy reverso em outro host (Nginx / Caddy)</option>
                <option value="local">Somente rede local</option>
              </select>
            </div></div>
            <div class="frow"><div class="fl"><b>Nome do t&uacute;nel (Tunnel Name)</b><span>Use <code>orquestrador</code> para reaproveitar o t&uacute;nel do PC ou crie um novo</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pCfName" placeholder="orquestrador" oninput="renderCfYaml()"></div></div>
            <div class="frow"><div class="fl"><b>ID do t&uacute;nel (Tunnel ID)</b><span>UUID do t&uacute;nel no painel Cloudflare Zero Trust</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pCfId" placeholder="00000000-0000-0000-0000-000000000000" oninput="renderCfYaml()"></div></div>
            <div class="frow"><div class="fl"><b>Account ID (<code>account_tag</code>)</b><span>ID da conta no painel Cloudflare</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pCfAcc" placeholder="Account ID"></div></div>
            <div class="frow"><div class="fl"><b>Zone ID (DNS)</b><span>ID da zona do dom&iacute;nio (ex.: <code>canalqb.com.br</code>)</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pCfZone" placeholder="Zone ID (opcional)"></div></div>
            <div class="frow"><div class="fl"><b>Registro DNS CNAME esperado</b><span>Criado automaticamente pelo Zero Trust (Proxy laranja)</span></div><div class="fc"><code id="eCname">&lt;TUNNEL_ID&gt;.cfargotunnel.com</code></div></div>
            <div class="frow"><div class="fl"><b>No TLS Verify (<code>noTLSVerify</code>)</b><span>Obrigat&oacute;rio porque o ESP32 usa certificado local (<code>CanalQb Local CA</code>)</span></div><div class="fc"><label class="sw"><input type="checkbox" id="pCfNoTls" checked onchange="renderCfYaml()"> Ativado (recomendado)</label></div></div>
            <div class="frow"><div class="fl"><b>Token do T&uacute;nel (<code>TUNNEL_TOKEN</code>)</b><span>Gravado somente no Google Drive (<code>config_cloudflare.json</code>), nunca no ESP32</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pCfTok" type="password" placeholder="eyJhIjoi... (token do cloudflared)"></div></div>
            <div class="frow"><div class="fl"><b>Cloudflare API Token (opcional)</b><span>Para automa&ccedil;&atilde;o de DNS/Tunnel; salvo somente no Google Drive</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pCfApi" type="password" placeholder="opcional (Tunnel:Edit + DNS:Edit)"></div></div>
          </div>
          <div class="grp">
            <div class="frow"><div class="fl"><b>Google AdSense (somente pela internet)</b><span>Exibe an&uacute;ncios acima do rodap&eacute; apenas em dom&iacute;nio p&uacute;blico HTTPS (nunca em IP local)</span></div><div class="fc"><label class="sw"><input type="checkbox" id="pAdsOn" checked onchange="initAdSense()"> Ativar</label></div></div>
            <div class="frow"><div class="fl"><b>Publisher ID (<code>ca-pub-...</code>)</b><span>Seu c&oacute;digo de editor do Google AdSense (tamb&eacute;m servido em <code>/ads.txt</code>)</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pAdsPub" value="ca-pub-3614622181047762" placeholder="ca-pub-3614622181047762"></div></div>
            <div class="frow"><div class="fl"><b>Ad Slot ID (bloco acima do rodap&eacute;)</b><span>Opcional: ID num&eacute;rico do bloco display (se vazio, usa Auto Ads do seu pub)</span></div><div class="fc" style="min-width:250px"><input class="fi" id="pAdsSlot" placeholder="ex.: 1234567890 (opcional)"></div></div>
          </div>
          <div class="btnrow">
            <button class="act" type="button" onclick="saveCloudflare()">Salvar Cloudflare no Drive</button>
            <button class="act ghost" type="button" onclick="openCfGuide()">Passo a passo no Cloudflare</button>
            <button class="act ghost" type="button" onclick="copyCfYaml()">Copiar config.yml / comandos</button>
          </div>
          <p class="hint">Configura&ccedil;&atilde;o e comandos prontos para o <code>cloudflared</code>:</p>
          <pre id="cfYaml"></pre>
        </section>

        <!-- 11. MODELOS / PLUGINS / MCP / SKILLS -->
        <section class="csec" id="cs-extensoes">
          <h2>Modelos e extens&otilde;es</h2>
          <p class="lead">Catalogo de modelos do servidor, al&eacute;m de Plugins, MCP e Skills (carregados do GitHub + Drive).</p>
          <div class="grp">
            <div class="frow"><div class="fl"><b>Modelo ativo</b><span>Escolhido entre os modelos operacionais do servidor</span></div><div class="fc"><b id="cMod">-</b><button class="act ghost" onclick="openPanel('pModels')">Trocar</button></div></div>
            <div class="frow"><div class="fl"><b>Plugins</b><span>Pacotes e fun&ccedil;&otilde;es sincronizados via GitHub + Drive</span></div><div class="fc"><a class="act ghost" style="text-decoration:none" href="https://github.com/canalqb/esp32-kimi" target="_blank" rel="noopener">GitHub</a><button class="act ghost" type="button" onclick="openDriveFolder()">Drive</button></div></div>
            <div class="frow"><div class="fl"><b>MCP</b><span>Servidores de ferramentas conectados via backend/Drive</span></div><div class="fc"><span class="pill"><span class="dot"></span>Ativo</span></div></div>
            <div class="frow"><div class="fl"><b>Skills</b><span>Rotinas e scripts de automa&ccedil;&atilde;o no reposit&oacute;rio</span></div><div class="fc"><span class="pill"><span class="dot"></span>Ativo</span></div></div>
          </div>
        </section>

        <!-- 12. REDE E SOBRE -->
        <section class="csec" id="cs-sobre">
          <h2>Rede, diagn&oacute;stico e sobre</h2>
          <p class="lead">Estado real do ESP32-S3, reconfigura&ccedil;&atilde;o de Wi-Fi e informa&ccedil;&otilde;es institucionais.</p>
          <div class="grp">
            <div class="frow"><div class="fl"><b>Firmware</b><span>Vers&atilde;o gravada</span></div><div class="fc"><b id="sFw">-</b></div></div>
            <div class="frow"><div class="fl"><b>Backend</b><span>Conex&atilde;o com Edge Functions</span></div><div class="fc"><b id="sBack">-</b></div></div>
            <div class="frow"><div class="fl"><b>Tempo ligado</b><span>Uptime</span></div><div class="fc"><b id="sUp">-</b></div></div>
            <div class="frow"><div class="fl"><b>Google Drive deste computador</b><span>Conta vinculada nesta sess&atilde;o</span></div><div class="fc"><b id="sDrv">-</b><button class="act ghost" onclick="disconnectDrive()">Trocar conta</button></div></div>
            <div class="frow admin-only"><div class="fl"><b>Reconfigurar Wi-Fi</b><span>Apaga a rede salva e reabre o AP Intelig&ecirc;ncia CanalQb (somente administrador)</span></div><div class="fc"><button class="act danger" onclick="resetWifi()">Reconfigurar Wi-Fi</button></div></div>
            <div class="frow admin-only"><div class="fl"><b>Atualizar firmware por HTTPS</b><span>Envie o <code>firmware.bin</code> compilado (~1,5 MB). Grava na parti&ccedil;&atilde;o OTA e reinicia sozinho. Somente o administrador do dispositivo.</span></div><div class="fc"><input type="file" id="otaFile" accept=".bin,application/octet-stream" style="display:none" onchange="startOta(this)"><button class="act" type="button" onclick="$('otaFile').click()">Escolher firmware.bin</button></div></div>
            <div class="admin-only" id="otaBox" style="display:none;padding:4px 2px 0">
              <div class="gmsg" id="otaMsg"></div>
              <div style="height:6px;background:var(--line);border-radius:3px;overflow:hidden;margin-top:6px"><div id="otaBar" style="height:100%;width:0;background:var(--ac);transition:width .2s"></div></div>
            </div>
          </div>
          <p class="hint">Site: <a href="https://canalqb.com.br" target="_blank" rel="noopener">canalqb.com.br</a> &middot; <a href="https://canalqb.com.br/privacidade.html" target="_blank" rel="noopener">Privacidade</a> &middot; <a href="https://canalqb.com.br/termos.html" target="_blank" rel="noopener">Termos</a> &middot; <a href="https://canalqb.com.br/contato.html" target="_blank" rel="noopener">Contato</a></p>
          <pre class="admin-only" id="rawSt">{}</pre>
        </section>

      </div>

      <!-- Menu a direita conforme refazer.txt -->
      <aside class="cmenu" id="cMenu" aria-label="Secoes de configuracao">
        <button class="cmi on" data-s="geral" onclick="showSec('geral')">Geral</button>
        <button class="cmi" data-s="aparencia" onclick="showSec('aparencia')">Apar&ecirc;ncia</button>
        <button class="cmi" data-s="notif" onclick="showSec('notif')">Notifica&ccedil;&otilde;es</button>
        <button class="cmi" data-s="voz" onclick="showSec('voz')">Voz</button>
        <button class="cmi" data-s="pers" onclick="showSec('pers')">Personaliza&ccedil;&atilde;o</button>
        <button class="cmi" data-s="teclado" onclick="showSec('teclado')">Teclado</button>
        <button class="cmi" data-s="chats" onclick="showSec('chats')">Chats / Sess&otilde;es</button>
        <button class="cmi" data-s="dados" onclick="showSec('dados')">Controlar dados</button>
        <button class="cmi" data-s="tokens" onclick="showSec('tokens')">Tokens e APIs</button>
        <button class="cmi admin-only" data-s="ext" onclick="showSec('ext')">Cloudflare / Acesso externo</button>
        <button class="cmi" data-s="extensoes" onclick="showSec('extensoes')">Modelos / Extens&otilde;es</button>
        <button class="cmi" data-s="sobre" onclick="showSec('sobre')">Rede e Sobre</button>
      </aside>
    </div>
  </div>

  <!-- Paineis rapidos do menu esquerdo -->
  <div class="panel" id="pModels">
    <div class="ph"><b>Modelos ativos</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div class="grp" style="padding:11px;margin-bottom:12px">
        <b style="font-size:12.5px;display:block;margin-bottom:6px">Tokens / API dos modelos</b>
        <div class="tok" style="grid-template-columns:150px 1fr auto;margin-bottom:6px">
          <select id="mkProv"><option value="">Carregando...</option></select>
          <input class="fi" id="mkKey" type="password" placeholder="Cole sua API key / token...">
          <button class="act" onclick="saveProvKey('mk')">Salvar</button>
        </div>
        <div id="mkList"><p class="hint" style="margin:4px 0 0">Carregando provedores...</p></div>
      </div>
      <div id="mList"></div>
      <p class="hint">Lista vinda do cat&aacute;logo do backend. As chaves e modelos ficam salvos em <code>CanalQb_AI/config/config_modelos.json</code> no seu Google Drive.</p>
    </div>
  </div>

  <div class="panel" id="pSessoes">
    <div class="ph"><b>Sess&otilde;es no Google Drive</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div class="st" id="sesSt"><span class="dot"></span>Google Drive n&atilde;o conectado</div>
      <div class="btnrow" style="margin:0 0 10px">
        <button class="act" onclick="closeModal();newChat()">+ Nova conversa</button>
        <button class="act ghost" onclick="loadSessions()">Atualizar lista</button>
      </div>
      <div id="sesList"><p class="hint">Carregando sess&otilde;es de <code>CanalQb_AI/sessoes/</code>...</p></div>
      <p class="hint">Cada chat novo cria automaticamente um arquivo <code>AAAA-MM-DD_HHMM__assunto.jsonl</code> em <code>CanalQb_AI/sessoes/</code> no seu Google Drive.</p>
    </div>
  </div>

  <div class="panel" id="pProjetos">
    <div class="ph"><b>Projetos</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div class="st" id="prjSt"><span class="dot"></span>Google Drive n&atilde;o conectado</div>
      <div class="pcard"><b>project.json</b><span>provedor, modelo, contexto_tokens, trechos_por_pergunta, mensagens_de_historico</span></div>
      <div class="pcard"><b>instrucoes.md</b><span>regras fixas do projeto enviadas antes de cada pergunta</span></div>
      <div class="pcard"><b>conhecimento/</b><span>arquivos .md .txt .py .html .csv .json</span></div>
      <div class="pcard"><b>historico.jsonl</b><span>mensagens do projeto em <code>CanalQb_AI/projetos/&lt;id&gt;/</code></span></div>
      <button class="row" type="button" onclick="createProjectPrompt()"><span class="nm">+ Novo projeto</span><span class="ck">Drive ativo</span></button>
    </div>
  </div>

  <div class="panel" id="pBiblioteca" style="max-width:620px">
    <div class="ph"><b>Biblioteca (Google Drive)</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div class="st" id="bibSt"><span class="dot"></span>Google Drive n&atilde;o conectado</div>
      <div class="btnrow" style="margin:0 0 10px">
        <button class="act" type="button" onclick="$('libFileIn').click()">&#11014; Enviar arquivo</button>
        <button class="act ghost" type="button" onclick="loadLibrary()">Atualizar</button>
        <button class="act ghost" type="button" onclick="openLibraryFolder()">Abrir pasta no Drive</button>
      </div>
      <input type="file" id="libFileIn" style="display:none" onchange="handleLibUpload(this)">
      <div id="bibList"><p class="hint">Carregando arquivos de <code>CanalQb_AI/biblioteca/</code>...</p></div>
    </div>
  </div>

  <div class="panel" id="pCfGuide" style="max-width:680px">
    <div class="ph"><b>Passo a passo no Cloudflare Zero Trust</b><button class="x" onclick="openCfg('ext')">voltar</button></div>
    <div class="pb" id="cfGuideBody"></div>
  </div>

  <div class="panel" id="pNetConsent" style="max-width:660px">
    <div class="ph"><b>Scanner da rede do usu&aacute;rio</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div id="netCtxBox"><p class="hint"><span class="spin"></span>Identificando a rede do seu acesso...</p></div>
      <div class="grp" style="margin-top:10px">
        <div class="frow">
          <div class="fl"><b>Scanner ativo</b><span>Ligado: varre sozinho a cada 30 min em segundo plano. Desligado: s&oacute; quando voc&ecirc; mandar.</span></div>
          <div class="fc"><button class="act ghost" type="button" id="netToggleBtn" onclick="toggleScanner()">Ativado</button></div>
        </div>
        <div class="frow col">
          <div class="fl"><b>Faixas a escanear (separadas por v&iacute;rgula)</b><span id="netSubnetsHint">Preenchido com a rede do seu acesso. Ex.: <code>192.168.0</code></span></div>
          <div class="fc"><input class="fi" id="netSubnets" value="" placeholder="192.168.0, 192.168.1"></div>
        </div>
        <div class="frow">
          <div class="fl"><b>Profundidade</b><span>R&aacute;pido: DLNA/UPnP + ARP. Completo: 254 endere&ccedil;os, portas e SNMP.</span></div>
          <div class="fc">
            <select class="fi" id="netDepth">
              <option value="quick">R&aacute;pido (DLNA + ARP)</option>
              <option value="full">Completo (254 hosts + portas)</option>
            </select>
          </div>
        </div>
        <div class="frow">
          <div class="fl"><b>Plug-and-Play DLNA / UPnP</b><span>Smart TVs, Media Servers, Chromecast e roteadores IGD via SSDP</span></div>
          <div class="fc"><span class="pill"><span class="dot"></span><b>Sempre ativo</b></span></div>
        </div>
      </div>
      <div id="netScanProg" class="gmsg"></div>
      <div class="btnrow">
        <button class="act" type="button" id="netConsentBtn" onclick="startScanner()">Iniciar varredura</button>
        <button class="act ghost" type="button" id="netStopBtn" onclick="stopScanner()" disabled>Parar</button>
        <button class="act ghost" type="button" onclick="runDlnaOnly()">S&oacute; DLNA / UPnP</button>
        <button class="act ghost" type="button" onclick="closeModal()" data-tip="Fechar">&times; Fechar</button>
      </div>
    </div>
  </div>

  <div class="panel" id="pNetAdd">
    <div class="ph"><b id="netAddTitle">Adicionar hardware manualmente</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div class="grp">
        <div class="frow"><div class="fl"><b>Endere&ccedil;o IP local</b><span>Ex.: 192.168.0.1 ou 192.168.1.1</span></div><div class="fc" style="min-width:220px"><input class="fi" id="naIp" placeholder="192.168.0.1"></div></div>
        <div class="frow"><div class="fl"><b>Hostname (apelido @hostname)</b><span>Nome usado no menu e no chat com @hostname</span></div><div class="fc" style="min-width:220px"><input class="fi" id="naHost" placeholder="roteador"></div></div>
        <div class="frow"><div class="fl"><b>SNMP Community (opcional)</b><span>Padr&atilde;o: public</span></div><div class="fc" style="min-width:220px"><input class="fi" id="naSnmp" placeholder="public"></div></div>
        <div class="frow"><div class="fl"><b>Faixa extra de portas altas (&gt;1000)</b><span>Opcional (ex: <code>6880-6920</code> para uTorrent/P2P, m&aacute;x 120 portas)</span></div><div class="fc" style="min-width:220px"><input class="fi" id="naRange" placeholder="ex: 6880-6920"></div></div>
        <div class="frow"><div class="fl"><b>Login (opcional)</b><span>Usado quando o dispositivo exigir autentica&ccedil;&atilde;o</span></div><div class="fc" style="min-width:220px"><input class="fi" id="naUser" placeholder="admin"></div></div>
        <div class="frow"><div class="fl"><b>Senha (opcional)</b><span>Salva apenas no seu Google Drive (config_rede.json)</span></div><div class="fc" style="min-width:220px"><input class="fi" type="password" id="naPass" placeholder="********"></div></div>
      </div>
      <div class="btnrow">
        <button class="act" type="button" onclick="saveManualDevice(false)">Salvar no Drive</button>
        <button class="act ghost" type="button" onclick="saveManualDevice(true)">Salvar e auditar agora</button>
      </div>
    </div>
  </div>

  <div class="panel" id="pWifiDiag" style="max-width:780px">
    <div class="ph"><b>Diagn&oacute;stico Wi-Fi da sua rede</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div class="pcard"><b>Somente leitura (sem invas&atilde;o)</b><span>Duas medi&ccedil;&otilde;es independentes: <b>(1)</b> a conex&atilde;o <b>deste computador</b>, onde voc&ecirc; est&aacute; logado, lida pelo pr&oacute;prio navegador (status, tipo efetivo, lat&ecirc;ncia e velocidade estimada); <b>(2)</b> o espectro 2,4 GHz ao redor, medido pela antena do ESP32-S3 &mdash; todos os SSIDs ao alcance, inclusive os que n&atilde;o est&atilde;o configurados neste PC, com pot&ecirc;ncia (RSSI), canal, criptografia (aberta/WEP/WPA2/WPA3) e tecnologias prov&aacute;veis (PMF/802.11w, roaming 802.11r/k/v, mesh/repetidor, band steering). N&atilde;o captura tr&aacute;fego, n&atilde;o derruba clientes e n&atilde;o testa senhas.</span></div>
      <div id="wifiDiagBody"><p class="hint">Clique em <b>Escanear agora</b> para medir os canais 1 a 13 (leva ~3 segundos).</p></div>
      <div class="btnrow">
        <button class="act" type="button" onclick="runWifiDiag(true)">&#128225; Escanear agora</button>
        <button class="act ghost" type="button" onclick="analyzeWifiWithAI()">Analisar com a IA</button>
        <button class="act ghost" type="button" onclick="closeModal()" data-tip="Fechar">&times; Fechar</button>
      </div>
    </div>
  </div>

  <div class="panel" id="pBtAdd">
    <div class="ph"><b id="btAddTitle">Parear / Adicionar Bluetooth</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <div class="pcard"><b>PIN informado pelo dispositivo</b><span>Use <b>Descobrir Bluetooth</b> para parear via r&aacute;dio (Web Bluetooth) ou cadastre manualmente abaixo. Deixe o PIN em branco para <b>usar o PIN enviado pelo pr&oacute;prio equipamento</b> (o padr&atilde;o <code>1234</code> s&oacute; vale quando o aparelho n&atilde;o informa nenhum). Tudo fica salvo no seu Google Drive.</span></div>
      <div class="grp">
        <div class="frow"><div class="fl"><b>Nome do equipamento</b><span>Ex.: Fone JBL, Caixa Som, SmartWatch</span></div><div class="fc" style="min-width:220px"><input class="fi" id="btName" placeholder="Caixa Bluetooth"></div></div>
        <div class="frow"><div class="fl"><b>Endere&ccedil;o MAC / ID (opcional)</b><span>Ex.: AA:BB:CC:11:22:33</span></div><div class="fc" style="min-width:220px"><input class="fi" id="btId" placeholder="AA:BB:CC:11:22:33"></div></div>
        <div class="frow"><div class="fl"><b>PIN de pareamento</b><span>Deixe vazio para usar o PIN enviado pelo dispositivo</span></div><div class="fc" style="min-width:220px"><input class="fi" id="btPin" value="" placeholder="PIN enviado pelo dispositivo (ex.: 0000, 1234)"></div></div>
      </div>
      <div class="btnrow">
        <button class="act" type="button" onclick="discoverBluetooth()">&#128269; Descobrir Bluetooth</button>
        <button class="act ghost" type="button" onclick="autoConnectBt()">&#128279; Autoconectar pareados</button>
        <button class="act ghost" type="button" onclick="saveManualBt()">Salvar no Drive</button>
      </div>
    </div>
  </div>

  <div class="panel" id="pAdd">
    <div class="ph"><b>Adicionar anexo ao chat</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
    <div class="pb">
      <input type="file" id="chatFileIn" style="display:none" onchange="handleChatFile(this)">
      <button class="row" type="button" onclick="$('chatFileIn').click()"><span class="nm">&#128206; Enviar arquivo de texto, c&oacute;digo, CSV ou JSON</span><span class="ck">Drive + Chat</span></button>
      <button class="row" type="button" onclick="openPanel('pBiblioteca')"><span class="nm">&#128194; Escolher da Biblioteca do Google Drive</span><span class="ck">Drive ativo</span></button>
      <button class="row" type="button" onclick="openLibraryFolder()"><span class="nm">&#9729; Abrir pasta Biblioteca no Google Drive</span><span class="ck">Acesso Full</span></button>
      <p class="hint">Arquivos enviados ficam salvos em <code>CanalQb_AI/biblioteca/</code> no seu Google Drive e podem ser inseridos direto no prompt.</p>
    </div>
  </div>
</div>

<div class="lbox" id="lbox" onclick="if(event.target===this)closeLightbox()">
  <img id="lbImg" alt="">
  <div class="btnrow">
    <a class="act" id="lbDl" download="imagem.png" href="#" style="text-decoration:none">&#11015; Baixar imagem</a>
    <button class="act ghost" type="button" onclick="closeLightbox()" data-tip="Fechar">&times; Fechar</button>
  </div>
</div>
<div class="qdlg" id="qDlg" role="dialog" aria-modal="true" onclick="if(event.target===this)qDlgClose(null)">
  <div class="qdlg-box">
    <div class="qdlg-msg" id="qDlgMsg"></div>
    <input class="fi qdlg-in" id="qDlgIn" type="text">
    <div class="qdlg-acts">
      <button class="act ghost" type="button" id="qDlgCancel" onclick="qDlgClose(null)">Cancelar</button>
      <button class="act" type="button" id="qDlgOk">Confirmar</button>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>
<script>
function $(id){return document.getElementById(id)}
let _qDlgRes=null,_qDlgMode='confirm';
function qDlgClose(val){
  const d=$('qDlg');if(d)d.classList.remove('on');
  const r=_qDlgRes;_qDlgRes=null;
  if(r)r(_qDlgMode==='confirm'?!!val:(val===null?null:String(val)));
}
function qConfirm(msg,okTxt,danger){
  return new Promise(res=>{
    if(_qDlgRes)qDlgClose(null);
    _qDlgMode='confirm';_qDlgRes=res;
    $('qDlgMsg').textContent=msg;
    $('qDlgIn').style.display='none';
    const ok=$('qDlgOk');
    ok.textContent=okTxt||'Confirmar';
    ok.className='act'+(danger?' danger':'');
    ok.onclick=()=>qDlgClose(true);
    $('qDlg').classList.add('on');
    ok.focus();
  });
}
function qPrompt(msg,ph,okTxt){
  return new Promise(res=>{
    if(_qDlgRes)qDlgClose(null);
    _qDlgMode='prompt';_qDlgRes=res;
    $('qDlgMsg').textContent=msg;
    const inp=$('qDlgIn');
    inp.style.display='block';inp.value='';inp.placeholder=ph||'';
    const ok=$('qDlgOk');
    ok.textContent=okTxt||'Criar';ok.className='act';
    ok.onclick=()=>qDlgClose(inp.value);
    inp.onkeydown=(e)=>{if(e.key==='Enter'){e.preventDefault();qDlgClose(inp.value);}else if(e.key==='Escape'){e.preventDefault();qDlgClose(null);}};
    $('qDlg').classList.add('on');
    inp.focus();
  });
}
document.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&_qDlgRes)qDlgClose(null);});
function ckGet(n){try{const m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));return m?decodeURIComponent(m[1]):''}catch(e){return ''}}
function ckSet(n,v){try{const sec=location.protocol==='https:'?'; Secure':'';const dom=/\.canalqb\.com\.br$/i.test(location.hostname)?'; Domain=.canalqb.com.br':'';document.cookie=n+'='+encodeURIComponent(v)+'; Max-Age=34560000; Path=/; SameSite=Lax'+dom+sec}catch(e){}}
function getCid(){
  // Identidade do computador: cookie (sobrevive a limpeza de localStorage) + localStorage.
  try{
    let c=ckGet('qb_cid')||localStorage.getItem('qb_cid');
    if(!c){c='pc-'+Math.random().toString(36).slice(2,10)+Date.now().toString(36)}
    localStorage.setItem('qb_cid',c);ckSet('qb_cid',c);
    return c;
  }catch(e){return ckGet('qb_cid')||'pc-anon'}
}
const CID=getCid();
let st={},drv={},prefs={},toks=[],provs=[],sessions=[],projects=[],sharedProjects=[],netData={consent:false,devices:[],bluetooth:{pin:'1234',devices:[]}},netScanning=false,curSessId=null,curSessTitle='',curProjId=null,curProjName='',curSharedProjId=null,curSharedLastId=0,sharedPollTimer=null,busy=false,modelDirty=false,gateOpen=false,oauthWin=null,oauthWatch=null;
let apiQueue=Promise.resolve();
function qFetch(url,opt){
  const run=()=>fetch(url,opt);
  const p=apiQueue.then(run,run);
  apiQueue=p.catch(()=>{});
  return p;
}
function esc(s){return String(s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function toast(t){const e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(e._t);e._t=setTimeout(()=>{e.classList.remove('on');setTimeout(()=>{e.textContent=''},250)},3000)}
function closeSide(){
  const s=$('side'),b=$('sideBack');
  if(s)s.classList.remove('open');
  if(b)b.classList.remove('on');
}
function sideToggle(){
  const s=$('side'),b=$('sideBack');
  if(window.innerWidth<=820){
    const on=s.classList.toggle('open');
    if(b)b.classList.toggle('on',on);
  }else{
    s.classList.toggle('hide');
  }
}
function navOn(p){document.querySelectorAll('nav .it').forEach(b=>b.classList.toggle('on',b.getAttribute('data-p')===p))}
function hideAllModals(){$('cfgModal').classList.remove('on');document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'))}
function openPanel(id){
  closeSide();
  hideAllModals();
  if(id==='pModels'){renderModels();loadProvKeys();}
  if(id==='pSessoes'){setDrvEl('sesSt');loadSessions();}
  if(id==='pProjetos')setDrvEl('prjSt');
  if(id==='pBiblioteca'){setDrvEl('bibSt');loadLibrary();}
  $(id).classList.add('on');$('mask').classList.add('on');navOn(id);
}
function openCfg(sec){
  closeSide();
  hideAllModals();
  $('cfgModal').classList.add('on');$('mask').classList.add('on');
  showSec(sec||'geral');
  fillCfgStatus();
  if(sec==='tokens')loadProvKeys();
}
function closeModal(){closeSide();$('mask').classList.remove('on');hideAllModals();navOn('chat')}
function showSec(id){
  if(id==='ext'&&!drv.is_admin){toast('Acesso restrito ao administrador');id='geral';}
  document.querySelectorAll('.csec').forEach(s=>s.classList.toggle('on',s.id==='cs-'+id));
  document.querySelectorAll('.cmi').forEach(b=>b.classList.toggle('on',b.getAttribute('data-s')===id));
  $('cContent').scrollTop=0;
  if(id==='tokens')loadProvKeys();
}
function soon(n){toast(n+' depende de recurso ainda n\u00e3o ativado')}
function showGateForm(){
  const gl=$('gLoading'),gf=$('gForm');
  if(gl)gl.classList.add('hide');
  if(gf)gf.classList.remove('hide');
}
function closeGate(){
  gateOpen=false;
  const g=$('gate');if(g)g.classList.add('hide');
  syncDriveBanner(false);
}
function openGate(){gateOpen=true;$('gate').classList.remove('hide');showGateForm();renderGate();checkGate()}
function syncDriveBanner(checking){
  const b=$('drvBanner'),txt=$('drvBannerTxt'),acts=$('drvBannerActs');
  if(!b)return;
  if(drv.connected&&drv.folder){
    b.className='banner';
    return;
  }
  if(checking){
    b.className='banner on chk';
    if(txt)txt.innerHTML='<span class="spin"></span><b>Verificando conex&atilde;o com o Google Drive em segundo plano...</b> O ESP32 j&aacute; est&aacute; pronto para uso.';
    if(acts)acts.style.display='none';
  }else{
    b.className='banner on';
    if(txt)txt.innerHTML='<b>Google Drive n&atilde;o conectado:</b> conecte sua conta para sincronizar sess&otilde;es, projetos, chaves e configura&ccedil;&otilde;es.';
    if(acts)acts.style.display='';
  }
}
function setDrvEl(id){
  const el=$(id);if(!el)return;
  const ok=!!drv.connected;
  el.className='st'+(ok?' ok':'');
  el.innerHTML='<span class="dot"></span>'+(ok?'Google Drive conectado'+(drv.account?' ('+esc(drv.account)+')':''):'Google Drive n\u00e3o conectado');
}
function gMsg(id,txt,ok){const e=$(id);if(!e)return;if(!txt){e.className='gmsg';e.textContent='';return}e.textContent=txt;e.className='gmsg on'+(ok?' ok':'')}
function applyAdminUi(){
  document.body.classList.toggle('is-admin',!!drv.is_admin);
}
function saveLocalDrive(d){
  try{
    if(d&&d.connected&&d.folder){
      localStorage.setItem('qb_drive',JSON.stringify({
        connected:true,is_admin:!!d.is_admin,account:d.account||'',folder:d.folder||'',folder_url:d.folder_url||'',quota:d.quota||'',client_id:CID,ts:Date.now()
      }));
    }else if(d&&d.connected===false){
      localStorage.removeItem('qb_drive');
    }
  }catch(e){}
}
function loadLocalDrive(){
  try{
    const raw=localStorage.getItem('qb_drive');
    if(!raw)return null;
    const d=JSON.parse(raw);
    if(d&&d.connected&&d.folder&&(!d.client_id||d.client_id===CID))return d;
  }catch(e){}
  return null;
}
function saveLocalPrefs(p){try{if(p&&typeof p==='object')localStorage.setItem('qb_prefs',JSON.stringify(p))}catch(e){}}
function loadLocalPrefs(){try{const r=localStorage.getItem('qb_prefs');return r?JSON.parse(r):null}catch(e){return null}}
function renderGate(){
  const ok=!!drv.connected,hasFol=!!(drv.folder&&String(drv.folder).length);
  $('gPillTxt').textContent=ok?('Drive conectado'+(drv.account?' ('+drv.account+')':'')):'Drive n\u00e3o conectado';
  $('gs1').className='gstep'+(ok?' done':'');
  $('gs2').className='gstep'+(hasFol?' done':'');
  $('gs3').className='gstep'+(ok&&hasFol?' done':'');
  if(hasFol&&!$('gFolder').value)$('gFolder').value=drv.folder;
  $('gOpenBtn').disabled=false;
  if(ok&&hasFol)$('gs3txt').textContent='Conta '+(drv.account||'')+' e pasta '+drv.folder+' prontas neste computador.';
  else if(ok)$('gs3txt').textContent='Conta '+(drv.account||'')+' conectada. Clique em "Salvar pasta" no passo 2.';
  else $('gs3txt').textContent='O ESP32 funciona normalmente mesmo enquanto voc\u00ea conecta ou verifica o Google Drive.';
  if(ok)gMsg('gAuthMsg','Conta autorizada: '+(drv.account||'Google Drive')+(drv.quota?' ('+drv.quota+')':''),true);
  else if(drv.error)gMsg('gAuthMsg',drv.error,false);
  else gMsg('gAuthMsg','',false);
  if(st.fw)$('gNet').textContent=(st.ssid?st.ssid+' - ':'')+(st.ip||location.host)+' - fw '+st.fw+' - sess\u00e3o '+CID.slice(0,11);
}
function enterAgent(){
  gateOpen=false;
  applyAdminUi();
  $('gate').classList.add('hide');
  syncDriveBanner(false);
  fillCfgStatus();
  if(drv.connected&&drv.folder)loadSessions();
  syncToolbar();
  if(st.fw)$('sfw').textContent='fw '+st.fw+' | '+(drv.account||'-');
}
function closeOverlay(){$('omask').classList.remove('on');if(oauthWatch){clearInterval(oauthWatch);oauthWatch=null}}
function focusPopup(){if(oauthWin&&!oauthWin.closed){try{oauthWin.focus()}catch(e){}}}
function cancelOAuth(){if(oauthWin&&!oauthWin.closed){try{oauthWin.close()}catch(e){}}oauthWin=null;closeOverlay()}
function openCenteredPopup(){
  const w=520,h=660;
  const left=Math.max(0,Math.round((window.screenX||0)+(window.outerWidth-w)/2));
  const top=Math.max(0,Math.round((window.screenY||0)+(window.outerHeight-h)/2));
  return window.open('about:blank','canalqb_oauth','popup=yes,width='+w+',height='+h+',left='+left+',top='+top+',resizable=yes,scrollbars=yes');
}
async function startOAuth(){
  $('gAuthBtn').disabled=true;gMsg('gAuthMsg','',false);
  oauthWin=openCenteredPopup();
  try{
    const r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start',client_id:CID,return_url:location.origin+'/oauth-done'})});
    const j=await r.json();
    if(j.ok&&j.auth_url){
      if(oauthWin&&!oauthWin.closed){
        oauthWin.location.href=j.auth_url;oauthWin.focus();
        $('omask').classList.add('on');
        if(oauthWatch)clearInterval(oauthWatch);
        oauthWatch=setInterval(()=>{if(!oauthWin||oauthWin.closed){oauthWin=null;closeOverlay();checkGate()}},900);
      }else{location.href=j.auth_url}
    }else{
      if(oauthWin&&!oauthWin.closed)oauthWin.close();oauthWin=null;closeOverlay();
      gMsg('gAuthMsg','N\u00e3o foi poss\u00edvel iniciar o login: '+(j.error||'erro'),false);
    }
  }catch(e){
    if(oauthWin&&!oauthWin.closed)oauthWin.close();oauthWin=null;closeOverlay();
    gMsg('gAuthMsg','Falha ao falar com o ESP32: '+e,false);
  }
  $('gAuthBtn').disabled=false;
}
let lastDriveCheckAt=0;
async function checkGate(){
  ckSet('qb_cid',CID);
  const body=JSON.stringify({action:'check',client_id:CID,with_config:true});
  try{
    let r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body});
    if(r.status===502||r.status===504){
      await new Promise(res=>setTimeout(res,1200));
      r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body});
    }
    const j=await safeJson(r);
    lastDriveCheckAt=Date.now();
    if(j.ok){
      drv=j;
      saveLocalDrive(drv);
      if(j.config&&typeof j.config==='object'){try{fillPrefs(j.config);saveLocalPrefs(j.config);}catch(pe){console.error('[prefs]',pe)}}
      renderGate();
      if(drv.connected&&drv.folder){
        loadLocalTree();
        enterAgent();
      }else if(drv.connected&&!drv.folder&&!window._autoFolder){
        window._autoFolder=true;
        await saveGateFolder();
        syncDriveBanner(false);
      }else{
        applyAdminUi();
        syncDriveBanner(false);
        if(gateOpen)showGateForm();
      }
    }else if(!drv.connected){
      drv={connected:false,error:j.error||'falha ao consultar Drive'};
      renderGate();syncDriveBanner(false);
      if(gateOpen)showGateForm();
    }
  }catch(e){
    if(!drv.connected){
      drv={connected:false,error:'Falha ao verificar Drive: '+e};
      renderGate();syncDriveBanner(false);
      if(gateOpen)showGateForm();
    }
  }
}
async function keepDriveAlive(){
  if(busy||!drv.connected)return;
  ckSet('qb_cid',CID);
  try{
    const r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'check',client_id:CID,with_config:false})});
    if(!r.ok)return;
    const j=await safeJson(r);
    lastDriveCheckAt=Date.now();
    if(j.ok){
      if(j.connected){
        drv=Object.assign({},drv,j,{folder:j.folder||drv.folder});
        saveLocalDrive(drv);
        syncDriveBanner(false);
      }else{
        // Somente exibe o aviso se o usuario realmente encerrou/revogou o login na conta Google (sem bloquear o ESP32).
        drv={connected:false,account:'',folder:'',quota:''};
        saveLocalDrive(drv);
        applyAdminUi();
        syncDriveBanner(false);
      }
    }
  }catch(e){}
}
async function saveGateFolder(){
  const v=$('gFolder').value.trim();
  gMsg('gFolMsg','Validando e criando estrutura CanalQb_AI/ no seu Google Drive...',true);
  try{
    const r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'setup_folder',client_id:CID,folder_id:v})});
    const j=await r.json();
    if(j.ok){
      drv=j;
      saveLocalDrive(drv);
      if(j.config&&typeof j.config==='object'){fillPrefs(j.config);saveLocalPrefs(j.config);}
      let txt='Pasta CanalQb_AI pronta: '+(j.folder||v);
      if(j.note)txt+=' - '+j.note;
      gMsg('gFolMsg',txt,true);
      renderGate();
      if(drv.connected&&drv.folder)enterAgent();
    }else gMsg('gFolMsg','N\u00e3o salvou: '+(j.error||'erro'),false);
  }catch(e){gMsg('gFolMsg','Falha: '+e,false)}
}
async function disconnectDrive(){
  if(!await qConfirm('Desconectar a conta Google Drive deste computador?','Desconectar',true))return;
  try{await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'disconnect',client_id:CID})})}catch(e){}
  try{localStorage.removeItem('qb_drive');localStorage.removeItem('qb_prefs');}catch(e){}
  drv={connected:false,account:'',folder:'',quota:''};
  applyAdminUi();
  closeModal();closeGate();syncDriveBanner(false);
}
const _arts=[];let _curArt=null;
const EXT_MAP={python:'py',py:'py',javascript:'js',js:'js',typescript:'ts',ts:'ts',html:'html',htm:'html',css:'css',json:'json',svg:'svg',xml:'xml',sql:'sql',bash:'sh',sh:'sh',shell:'sh',powershell:'ps1',ps1:'ps1',cpp:'cpp',c:'c',ino:'ino',java:'java',go:'go',rust:'rs',php:'php',ruby:'rb',yaml:'yml',yml:'yml',csv:'csv',markdown:'md',md:'md',chart:'svg',txt:'txt'};
const MIME_MAP={html:'text/html',svg:'image/svg+xml',json:'application/json',csv:'text/csv',md:'text/markdown',py:'text/x-python',js:'text/javascript',css:'text/css',xml:'application/xml',sql:'application/sql'};
function extFor(lang){return EXT_MAP[(lang||'').toLowerCase()]||'txt'}
function mimeFor(fn,lang){const e=(fn.split('.').pop()||extFor(lang)).toLowerCase();return(MIME_MAP[e]||'text/plain')+';charset=utf-8'}
function downloadBlob(filename,content,mime){
  try{
    const b=new Blob([content],{type:mime||'text/plain;charset=utf-8'});
    const u=URL.createObjectURL(b);
    const a=document.createElement('a');a.href=u;a.download=filename||'arquivo.txt';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),1500);
    toast('Download iniciado: '+a.download);
  }catch(e){toast('Falha ao baixar: '+e)}
}
function dlArt(idx){const a=_arts[idx];if(a)downloadBlob(a.filename,a.dlContent!==undefined?a.dlContent:a.content,a.mime)}
function copyArt(idx){
  const a=_arts[idx];if(!a)return;
  if(navigator.clipboard)navigator.clipboard.writeText(a.content).then(()=>toast('Copiado: '+a.filename));
  else toast('Copie manualmente');
}
function openLightbox(src,alt){
  $('lbImg').src=src;$('lbImg').alt=alt||'imagem';
  $('lbDl').href=src;$('lbDl').download=(alt||'imagem').replace(/[^a-zA-Z0-9._-]+/g,'_').slice(0,40)+'.png';
  $('lbox').classList.add('on');
}
function closeLightbox(){$('lbox').classList.remove('on');$('lbImg').src=''}
function setCanvasTab(mode){
  const body=$('cvBody'),p=$('cvPrev'),c=$('cvCode');
  $('cvtPrev').classList.toggle('on',mode==='prev');
  $('cvtCode').classList.toggle('on',mode==='code');
  $('cvtBoth').classList.toggle('on',mode==='both');
  body.classList.toggle('both',mode==='both');
  p.classList.toggle('on',mode==='prev'||mode==='both');
  c.classList.toggle('on',mode==='code'||mode==='both');
}
function openCanvas(idx,tab){
  const a=_arts[idx];if(!a)return;
  _curArt=a;
  $('cvTitle').textContent=a.filename+(a.lang?' ('+a.lang+')':'');
  $('cvPre').textContent=a.content||'';
  const prev=$('cvPrev');prev.innerHTML='';prev.className='cvpane on';
  if(a.kind==='html'){
    const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts');f.srcdoc=a.content;
    prev.appendChild(f);
  }else if(a.kind==='svg'||a.kind==='chart'){
    prev.classList.add('pviz');
    const wrap=document.createElement('div');wrap.style.cssText='max-width:100%;margin:0 auto';
    const f=document.createElement('iframe');f.setAttribute('sandbox','');f.style.cssText='width:100%;height:420px;border:0;background:#fff;border-radius:10px';
    f.srcdoc='<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff">'+(a.svg||a.content)+'</body></html>';
    wrap.appendChild(f);prev.appendChild(wrap);
  }else if(a.kind==='md'){
    prev.classList.add('pviz');
    const d=document.createElement('div');d.className='rt';d.innerHTML=renderMarkdownOnly(a.content);prev.appendChild(d);
  }else{
    prev.classList.add('pviz');
    prev.innerHTML='<div class="pcard"><b>'+esc(a.filename)+'</b><span>Arquivo de c&oacute;digo ('+esc(a.lang||'texto')+'). Use a aba <b>C&oacute;digo</b> ou <b>Dividido</b> para visualizar e <b>Baixar</b> para salvar no computador.</span></div><pre style="max-height:none">'+esc(a.content)+'</pre>';
  }
  $('work').classList.add('split');
  syncToolbar();
  setCanvasTab(tab||(a.kind==='code'?'code':'prev'));
}
function closeCanvas(){$('work').classList.remove('split');syncToolbar()}
function toggleCanvas(){
  if($('work').classList.contains('split')){closeCanvas();return}
  if(_curArt){$('work').classList.add('split');syncToolbar();return}
  if(_arts.length){openCanvas(_arts.length-1);return}
  toast('Envie um pedido de c\u00f3digo, gr\u00e1fico ou preview para abrir na Tela Dividida');
}
function copyCanvas(){
  if(!_curArt)return;
  if(navigator.clipboard)navigator.clipboard.writeText(_curArt.content).then(()=>toast('Copiado: '+_curArt.filename));
}
function downloadCanvas(){if(_curArt)downloadBlob(_curArt.filename,_curArt.dlContent!==undefined?_curArt.dlContent:_curArt.content,_curArt.mime)}
function renderChartSvg(raw){
  let cfg=null;
  try{cfg=JSON.parse(raw)}catch(e){return null}
  if(!cfg||typeof cfg!=='object')return null;
  const type=String(cfg.type||'bar').toLowerCase();
  const title=String(cfg.title||'');
  const labels=Array.isArray(cfg.labels)?cfg.labels.map(String):[];
  let values=[];
  if(Array.isArray(cfg.values))values=cfg.values.map(Number);
  else if(Array.isArray(cfg.datasets)&&cfg.datasets[0]&&Array.isArray(cfg.datasets[0].data))values=cfg.datasets[0].data.map(Number);
  if(!values.length)return null;
  const pal=['#2563eb','#0f9d76','#f59e0b','#ef4444','#8b5cf6','#06b6d4','#ec4899','#14b8a6'];
  const W=580,H=270;
  if(type==='pie'||type==='doughnut'){
    const sum=values.reduce((a,b)=>a+Math.max(0,b||0),0)||1;
    const cx=155,cy=135,r=98,ri=type==='doughnut'?52:0;
    let ang=-Math.PI/2,paths='',leg='';
    values.forEach((v,i)=>{
      const val=Math.max(0,v||0),frac=val/sum,a2=ang+frac*Math.PI*2;
      const x1=cx+r*Math.cos(ang),y1=cy+r*Math.sin(ang),x2=cx+r*Math.cos(a2),y2=cy+r*Math.sin(a2);
      const lg=frac>0.5?1:0,col=pal[i%pal.length];
      if(frac>=0.999){paths+='<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="'+col+'"/>';}
      else{
        paths+='<path d="M'+cx+','+cy+' L'+x1.toFixed(1)+','+y1.toFixed(1)+' A'+r+','+r+' 0 '+lg+',1 '+x2.toFixed(1)+','+y2.toFixed(1)+' Z" fill="'+col+'"/>';
      }
      const ly=34+i*24;
      if(ly<H-10)leg+='<rect x="295" y="'+(ly-10)+'" width="12" height="12" rx="3" fill="'+col+'"/><text x="314" y="'+ly+'" font-size="12" fill="#334155">'+esc((labels[i]||('Item '+(i+1))).slice(0,24))+' ('+val+' - '+(frac*100).toFixed(0)+'%)</text>';
      ang=a2;
    });
    if(ri)paths+='<circle cx="'+cx+'" cy="'+cy+'" r="'+ri+'" fill="#fff"/>';
    return{title,svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" style="background:#fff;border-radius:8px">'+paths+leg+'</svg>'};
  }
  const padL=46,padR=20,padT=24,padB=44,pw=W-padL-padR,ph=H-padT-padB;
  const maxV=Math.max.apply(null,values.concat([1]));
  let grid='',body='';
  for(let g=0;g<=4;g++){
    const gy=padT+ph-(ph*g/4),gv=(maxV*g/4);
    grid+='<line x1="'+padL+'" y1="'+gy.toFixed(1)+'" x2="'+(W-padR)+'" y2="'+gy.toFixed(1)+'" stroke="#e2e8f0" stroke-width="1"/>';
    grid+='<text x="'+(padL-6)+'" y="'+(gy+4).toFixed(1)+'" text-anchor="end" font-size="10" fill="#64748b">'+(gv>=100?Math.round(gv):gv.toFixed(1).replace(/\.0$/,''))+'</text>';
  }
  if(type==='line'||type==='area'){
    const step=values.length>1?pw/(values.length-1):pw;
    const pts=values.map((v,i)=>[(padL+i*step),padT+ph-(Math.max(0,v||0)/maxV)*ph]);
    const poly=pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
    if(type==='area'){
      const area=padL+','+(padT+ph)+' '+poly+' '+(padL+(values.length-1)*step).toFixed(1)+','+(padT+ph);
      body+='<polygon points="'+area+'" fill="rgba(37,99,235,0.16)"/>';
    }
    body+='<polyline fill="none" stroke="#2563eb" stroke-width="2.5" points="'+poly+'"/>';
    pts.forEach((p,i)=>{
      body+='<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="4" fill="#2563eb"/>';
      body+='<text x="'+p[0].toFixed(1)+'" y="'+(p[1]-8).toFixed(1)+'" text-anchor="middle" font-size="10" font-weight="600" fill="#1e293b">'+values[i]+'</text>';
      body+='<text x="'+p[0].toFixed(1)+'" y="'+(H-14)+'" text-anchor="middle" font-size="10" fill="#475569">'+esc((labels[i]||String(i+1)).slice(0,12))+'</text>';
    });
  }else{
    const bw=Math.min(48,pw/values.length*0.64),gap=pw/values.length;
    values.forEach((v,i)=>{
      const bh=(Math.max(0,v||0)/maxV)*ph,bx=padL+i*gap+(gap-bw)/2,by=padT+ph-bh,col=pal[i%pal.length];
      body+='<rect x="'+bx.toFixed(1)+'" y="'+by.toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+bh.toFixed(1)+'" rx="4" fill="'+col+'"/>';
      body+='<text x="'+(bx+bw/2).toFixed(1)+'" y="'+(by-5).toFixed(1)+'" text-anchor="middle" font-size="10" font-weight="600" fill="#1e293b">'+v+'</text>';
      body+='<text x="'+(bx+bw/2).toFixed(1)+'" y="'+(H-14)+'" text-anchor="middle" font-size="10" fill="#475569">'+esc((labels[i]||String(i+1)).slice(0,12))+'</text>';
    });
  }
  return{title,svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" style="background:#fff;border-radius:8px">'+grid+body+'</svg>'};
}
function fmtInline(s){
  let h=esc(s);
  h=h.replace(/`([^`]+)`/g,'<code>$1</code>');
  h=h.replace(/!\[([^\]]*)\]\(((?:https?:\/\/|data:image\/)[^)\s]+)\)/g,function(_,alt,url){
    const u=url.replace(/&amp;/g,'&');
    return '<figure class="rimg"><img src="'+u+'" alt="'+alt+'" onclick="openLightbox(this.src,this.alt)"><figcaption><span>'+(alt||'Imagem')+'</span><a href="'+u+'" download target="_blank" rel="noopener">Baixar</a></figcaption></figure>';
  });
  h=h.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  h=h.replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>');
  h=h.replace(/~~([^~]+)~~/g,'<s>$1</s>');
  h=h.replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<i>$2</i>');
  return h;
}
function renderMarkdownOnly(raw,msgArts){
  const lines=String(raw||'').replace(/\r\n/g,'\n').split('\n');
  let out='',inUl=false,inOl=false,i=0,tblIdx=0;
  function closeLists(){if(inUl){out+='</ul>';inUl=false}if(inOl){out+='</ol>';inOl=false}}
  while(i<lines.length){
    const ln=lines[i];
    if(/^\s*@@BLK(\d+)@@\s*$/.test(ln)){closeLists();out+=ln.trim();i++;continue}
    if(/^\s*\|.+\|\s*$/.test(ln)&&i+1<lines.length&&/^\s*\|[\s:|-]+\|\s*$/.test(lines[i+1])){
      closeLists();
      const hdr=ln.trim().slice(1,-1).split('|').map(c=>c.trim());
      const rows=[];i+=2;
      while(i<lines.length&&/^\s*\|.+\|\s*$/.test(lines[i])){
        rows.push(lines[i].trim().slice(1,-1).split('|').map(c=>c.trim()));i++;
      }
      tblIdx++;
      let csvHtml='';
      if(msgArts){
        const csv=[hdr].concat(rows).map(r=>r.map(c=>'"'+c.replace(/"/g,'""')+'"').join(',')).join('\n');
        const aid=_arts.length;
        _arts.push({filename:'tabela_'+tblIdx+'.csv',lang:'csv',content:csv,mime:'text/csv;charset=utf-8',kind:'code'});
        msgArts.push(aid);
        csvHtml='<div style="padding:5px 8px;background:var(--bg);border-top:1px solid var(--line);text-align:right"><button type="button" class="cb" style="border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:7px;padding:4px 8px;font-size:12px;cursor:pointer" onclick="dlArt('+aid+')" data-tip="Baixar tabela CSV (tabela_'+tblIdx+'.csv)">&#11015;</button></div>';
      }
      out+='<div class="twrap"><table><thead><tr>'+hdr.map(c=>'<th>'+fmtInline(c)+'</th>').join('')+'</tr></thead><tbody>'
        +rows.map(r=>'<tr>'+r.map(c=>'<td>'+fmtInline(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+csvHtml+'</div>';
      continue;
    }
    const hm=ln.match(/^(#{1,4})\s+(.+)$/);
    if(hm){closeLists();const n=hm[1].length;out+='<h'+n+'>'+fmtInline(hm[2])+'</h'+n+'>';i++;continue}
    if(/^\s*(-{3,}|\*{3,})\s*$/.test(ln)){closeLists();out+='<hr>';i++;continue}
    if(/^\s*>\s?(.*)$/.test(ln)){closeLists();out+='<blockquote>'+fmtInline(ln.replace(/^\s*>\s?/,''))+'</blockquote>';i++;continue}
    const ulm=ln.match(/^\s*[-*+]\s+(.+)$/);
    if(ulm){if(inOl){out+='</ol>';inOl=false}if(!inUl){out+='<ul>';inUl=true}out+='<li>'+fmtInline(ulm[1].replace(/^\[x\]\s*/i,'&#9745; ').replace(/^\[ \]\s*/,'&#9744; '))+'</li>';i++;continue}
    const olm=ln.match(/^\s*\d+\.\s+(.+)$/);
    if(olm){if(inUl){out+='</ul>';inUl=false}if(!inOl){out+='<ol>';inOl=true}out+='<li>'+fmtInline(olm[1])+'</li>';i++;continue}
    if(!ln.trim()){closeLists();i++;continue}
    closeLists();
    let para=ln;i++;
    while(i<lines.length&&lines[i].trim()&&!/^(#{1,4}\s|\s*[-*+]\s|\s*\d+\.\s|\s*>|\s*\|.+\|\s*$|\s*@@BLK\d+@@\s*$|\s*(-{3,}|\*{3,})\s*$)/.test(lines[i])){
      para+='<br>'+lines[i];i++;
    }
    out+='<p>'+fmtInline(para).replace(/&lt;br&gt;/g,'<br>')+'</p>';
  }
  closeLists();
  return out;
}
function renderRich(text){
  const blocks=[],msgArts=[];
  let seq=0;
  const src=String(text||'').replace(/```([^\n]*)\n([\s\S]*?)```/g,function(_,info,code){
    seq++;
    const rawInfo=String(info||'').trim();
    let lang='',fn='';
    if(rawInfo.includes(':')){const p=rawInfo.split(':');lang=p[0].trim();fn=p.slice(1).join(':').trim();}
    else if(rawInfo.includes(' ')){const p=rawInfo.split(/\s+/);lang=p[0].trim();fn=p[1].trim();}
    else lang=rawInfo;
    const ll=lang.toLowerCase();
    if(!fn)fn=(ll==='chart'?'grafico':ll==='html'?'preview':ll==='svg'?'imagem':'arquivo')+'_'+seq+'.'+extFor(ll);
    const body=code.replace(/\n$/,'');
    const aid=_arts.length;
    let html='';
    if(ll==='chart'){
      const ch=renderChartSvg(body);
      if(ch){
        _arts.push({filename:fn.endsWith('.svg')?fn:fn.replace(/\.[^.]+$/,'')+'.svg',lang:'chart',content:body,dlContent:ch.svg,svg:ch.svg,mime:'image/svg+xml;charset=utf-8',kind:'chart'});
        msgArts.push(aid);
        html='<div class="rchart"><div class="ctit"><span>&#128202; '+esc(ch.title||'Gr\u00e1fico')+'</span><span style="display:flex;gap:6px"><button type="button" class="cb" style="border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:7px;padding:4px 8px;font-size:12px;cursor:pointer" onclick="openCanvas('+aid+',\'prev\')" data-tip="Abrir gr\u00e1fico na Tela dividida">&#9707;</button><button type="button" class="cb" style="border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:7px;padding:4px 8px;font-size:12px;cursor:pointer" onclick="dlArt('+aid+')" data-tip="Baixar gr\u00e1fico SVG">&#11015;</button></span></div>'+ch.svg+'</div>';
      }
    }
    if(!html){
      const kind=(ll==='html'||ll==='htm')?'html':(ll==='svg'?'svg':(ll==='markdown'||ll==='md'?'md':'code'));
      _arts.push({filename:fn,lang:lang||'texto',content:body,mime:mimeFor(fn,ll),kind:kind});
      msgArts.push(aid);
      let prevHtml='';
      if(kind==='html'){
        prevHtml='<div class="rprev"><iframe class="rframe" sandbox="allow-scripts" srcdoc="'+esc(body)+'"></iframe></div>';
      }else if(kind==='svg'){
        const svgDoc='<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff">'+body+'</body></html>';
        prevHtml='<div class="rprev"><iframe class="rframe" sandbox="" style="height:240px" srcdoc="'+esc(svgDoc)+'"></iframe></div>';
      }
      html='<div class="cblk"><div class="chd"><span class="clng">'+esc(lang||'c\u00f3digo')+'</span><span class="cfn">'+esc(fn)+'</span>'
        +'<button type="button" onclick="copyArt('+aid+')" data-tip="Copiar '+esc(fn)+'">&#128203;</button>'
        +'<button type="button" onclick="dlArt('+aid+')" data-tip="Baixar '+esc(fn)+'">&#11015;</button>'
        +'<button type="button" class="pri" onclick="openCanvas('+aid+',\''+(kind==='code'?'code':'both')+'\')" data-tip="Abrir '+esc(fn)+' na Tela dividida">&#9707;</button>'
        +'</div><pre>'+esc(body)+'</pre>'+prevHtml+'</div>';
    }
    const idx=blocks.length;blocks.push(html);
    return '\n@@BLK'+idx+'@@\n';
  });
  let rendered=renderMarkdownOnly(src,msgArts);
  rendered=rendered.replace(/@@BLK(\d+)@@/g,(_,n)=>blocks[Number(n)]||'');
  const mdId=_arts.length;
  _arts.push({filename:'resposta_'+(mdId+1)+'.md',lang:'markdown',content:String(text||''),mime:'text/markdown;charset=utf-8',kind:'md'});
  const hasVis=msgArts.length>0||/!\[|<table|<pre/.test(rendered);
  let bar='<div class="mbar">';
  msgArts.forEach(aid=>{
    const a=_arts[aid];
    bar+='<button type="button" class="dl" onclick="dlArt('+aid+')" data-tip="Baixar '+esc(a.filename)+'">&#128190;</button>';
  });
  bar+='<button type="button" onclick="copyArt('+mdId+')" data-tip="Copiar resposta">&#128203;</button>';
  bar+='<button type="button" onclick="dlArt('+mdId+')" data-tip="Baixar resposta (.md)">&#11015;</button>';
  bar+='<button type="button" onclick="speakText(_arts['+mdId+'].content)" data-tip="Ouvir resposta em voz HD">&#128266;</button>';
  if(hasVis)bar+='<button type="button" onclick="openCanvas('+(msgArts.length?msgArts[0]:mdId)+')" data-tip="Abrir na Tela dividida (Preview / C\u00f3digo)">&#9707;</button>';
  bar+='</div>';
  return{html:'<div class="rt">'+rendered+'</div>'+bar,hasVisual:hasVis};
}
function add(cls,text){
  const d=document.createElement('div');
  if(cls==='bot'){
    const r=renderRich(text);
    d.className='msg bot'+(r.hasVisual?' rich':'');
    d.innerHTML=r.html;
  }else{
    d.className='msg '+cls;
    d.textContent=text;
  }
  $('msgs').appendChild(d);$('chat').scrollTop=$('chat').scrollHeight;
  if(cls==='bot')syncToolbar();
  return d;
}
function hasArtifacts(){return Array.isArray(_arts)&&_arts.length>0}
function syncToolbar(){
  const b=$('splitBtn');if(!b)return;
  b.style.display=hasArtifacts()?'':'none';
  b.classList.toggle('on',$('work').classList.contains('split'));
}
function initTips(){
  if($('qtip'))return;
  const tip=document.createElement('div');tip.id='qtip';tip.className='qtip';document.body.appendChild(tip);
  let timer=null;
  const show=el=>{
    let txt=el.dataset.tip||el.getAttribute('title')||'';
    if(!txt)return;
    if(el.getAttribute('title')){el.dataset.tip=txt;el.removeAttribute('title')}
    tip.textContent=txt;tip.classList.add('on');
    const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
    let left=r.left+r.width/2-w/2;
    left=Math.max(8,Math.min(window.innerWidth-w-8,left));
    let top=r.top-h-8;
    if(top<8)top=r.bottom+8;
    tip.style.left=Math.round(left)+'px';tip.style.top=Math.round(top)+'px';
  };
  const hide=()=>{clearTimeout(timer);tip.classList.remove('on')};
  const pick=e=>e.target&&e.target.closest?e.target.closest('[data-tip],[title]'):null;
  document.addEventListener('mouseover',e=>{const el=pick(e);if(el)show(el)});
  document.addEventListener('mouseout',e=>{if(pick(e))hide()});
  document.addEventListener('touchstart',e=>{const el=pick(e);if(!el)return;clearTimeout(timer);timer=setTimeout(()=>show(el),1000)},{passive:true});
  document.addEventListener('touchend',hide,{passive:true});
  document.addEventListener('touchcancel',hide,{passive:true});
  document.addEventListener('touchmove',hide,{passive:true});
  window.addEventListener('scroll',hide,{passive:true});
}
function filterMsgs(){
  const q=$('search').value.trim().toLowerCase();let n=0;
  document.querySelectorAll('#msgs .msg').forEach(m=>{
    const hit=!!q&&m.textContent.toLowerCase().includes(q);
    m.classList.toggle('hit',hit);if(hit){n++;m.scrollIntoView({block:'center'})}
  });
  if(q)toast(n?n+' mensagem(ns) com "'+q+'"':'nada encontrado');
}
function syncQuickModels(){
  const sel=$('qMod');if(!sel)return;
  const ms=st.models||[];
  const cur=prefs.selected_model||st.selected_model||'';
  if(!ms.length){sel.innerHTML='<option value="">Sem modelos</option>';return}
  sel.innerHTML=ms.map(m=>'<option value="'+esc(m)+'">'+esc(m)+'</option>').join('');
  if(cur&&ms.includes(cur))sel.value=cur;
}
function renderModels(){
  const el=$('mList');const ms=st.models||[];
  syncQuickModels();
  if(!ms.length){el.innerHTML='<p class="hint">Nenhum modelo recebido do backend ainda.</p>';return}
  el.innerHTML='';
  const cur=prefs.selected_model||st.selected_model||'';
  ms.forEach(m=>{
    const b=document.createElement('button');b.className='row'+(m===cur?' on':'');
    b.innerHTML='<span class="nm">'+esc(m)+'</span>'+(m===cur?'<span class="ck">ativo</span>':'');
    b.onclick=()=>pickModel(m);el.appendChild(b);
  });
}
async function pickModel(m){
  modelDirty=true;
  try{
    const r=await qFetch('/api/model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:m})});
    const j=await r.json();
    if(j.ok){
      st.selected_model=j.model;prefs.selected_model=j.model;
      renderModels();closeModal();
      savePrefs(true);
      toast('Modelo ativo salvo no Drive: '+j.model);
    }else toast('Modelo indispon\u00edvel: '+(j.error||m));
  }catch(e){toast('Falha ao trocar modelo')}
  modelDirty=false;
}
function applyTheme(){
  const th=$('pTheme').value||'system';
  const dark=th==='dark'||(th==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)').matches);
  document.documentElement.classList.toggle('dark',dark);
  const ac=$('pAccent').value||'#2563eb';
  document.documentElement.style.setProperty('--ac',ac);
  const bg=$('pBg').value.trim();
  if(/^#[0-9a-fA-F]{6}$/.test(bg))document.documentElement.style.setProperty('--bg',bg);else document.documentElement.style.removeProperty('--bg');
  const fg=$('pFg').value.trim();
  if(/^#[0-9a-fA-F]{6}$/.test(fg))document.documentElement.style.setProperty('--txt',fg);else document.documentElement.style.removeProperty('--txt');
  const fs=parseInt($('pFont').value||'14',10);
  document.documentElement.style.setProperty('--fs',fs+'px');
  document.body.classList.toggle('rm',!!$('pRedMot').checked);
  const sendEnter=($('pEnter').value||'send')==='send';
  $('kbdSend').textContent=sendEnter?'Enter':'Ctrl + Enter';
  $('kbdNl').textContent=sendEnter?'Shift + Enter':'Enter';
}
function resetTheme(){
  $('pTheme').value='system';$('pAccent').value='#2563eb';$('pBg').value='';$('pFg').value='';$('pFont').value='14';$('pRedMot').checked=false;
  applyTheme();toast('Cores restauradas (clique em Salvar para gravar no Drive)');
}
function fillPrefs(p){
  prefs=Object.assign({},prefs,p||{});
  $('pLang').value=prefs.lang||'pt-BR';
  $('pEnter').value=prefs.enter||'send';
  $('vNomeCanal').value=prefs.v_canal||'@CanalQb';
  $('vNomePag').value=prefs.v_pag||'CanalQb';
  $('vDominio').value=prefs.v_dom||'https://canalqb.com.br';
  $('vNicho').value=prefs.v_nicho||'';
  $('vYoutube').value=prefs.v_yt||'';
  $('vExtra').value=prefs.v_extra||'';
  $('pTheme').value=prefs.theme||'system';
  $('pAccent').value=prefs.accent||'#2563eb';
  $('pBg').value=prefs.bg||'';
  $('pFg').value=prefs.fg||'';
  $('pFont').value=String(prefs.font||14);
  $('pRedMot').checked=!!prefs.rm;
  $('pNotif').checked=!!prefs.notif;
  $('pVoiceRate').value=String(prefs.voice_rate||'1');
  if($('pVoicePitch'))$('pVoicePitch').value=String(prefs.voice_pitch||'1');
  $('pAutoSpeak').checked=!!prefs.voice_auto;
  $('pVoiceAutoSend').checked=(prefs.voice_autosend!==false);
  $('pDictLang').value=prefs.dict_lang||'pt-BR';
  $('pDictOn').checked=(prefs.dict_on!==false);
  if(prefs.voice_name&&$('pVoice'))$('pVoice').value=prefs.voice_name;
  syncVoiceUi();
  $('pTone').value=prefs.tone||'direto';
  $('pEmoji').value=prefs.emoji||'pouco';
  $('pInstr').value=prefs.instr||'';
  $('pExtUrl').value=prefs.ext_url||'';
  $('pExtMode').value=prefs.ext_mode||'cloudflare';
  $('pCfName').value=prefs.cf_name||'';
  $('pCfId').value=prefs.cf_id||'';
  $('pCfAcc').value=prefs.cf_acc||'';
  $('pCfZone').value=prefs.cf_zone||'';
  $('pCfNoTls').checked=(prefs.cf_notls!==false);
  if($('pAdsOn'))$('pAdsOn').checked=(prefs.ads_on!==false);
  if($('pAdsPub'))$('pAdsPub').value=prefs.ads_pub||'ca-pub-3614622181047762';
  if($('pAdsSlot'))$('pAdsSlot').value=prefs.ads_slot||'';
  initAdSense();
  toks=Array.isArray(prefs.tokens)?prefs.tokens:[];
  renderTokens();
  applyTheme();
  renderCfYaml();
}
function collectPrefs(){
  return{
    lang:$('pLang').value,enter:$('pEnter').value,
    v_canal:$('vNomeCanal').value.trim(),v_pag:$('vNomePag').value.trim(),
    v_dom:$('vDominio').value.trim(),v_nicho:$('vNicho').value.trim(),
    v_yt:$('vYoutube').value.trim(),v_extra:$('vExtra').value.trim(),
    theme:$('pTheme').value,accent:$('pAccent').value,
    bg:$('pBg').value.trim(),fg:$('pFg').value.trim(),
    font:parseInt($('pFont').value||'14',10),rm:!!$('pRedMot').checked,
    notif:!!$('pNotif').checked,
    voice_name:$('pVoice').value||'',voice_rate:$('pVoiceRate').value||'1',
    voice_pitch:$('pVoicePitch')?$('pVoicePitch').value:'1',
    voice_auto:!!$('pAutoSpeak').checked,voice_autosend:!!$('pVoiceAutoSend').checked,
    dict_lang:$('pDictLang').value||'pt-BR',dict_on:!!$('pDictOn').checked,
    tone:$('pTone').value,emoji:$('pEmoji').value,
    instr:$('pInstr').value.trim(),ext_url:$('pExtUrl').value.trim(),ext_mode:$('pExtMode').value,
    cf_name:$('pCfName').value.trim(),cf_id:$('pCfId').value.trim(),cf_acc:$('pCfAcc').value.trim(),
    cf_zone:$('pCfZone').value.trim(),cf_notls:!!$('pCfNoTls').checked,
    ads_on:$('pAdsOn')?!!$('pAdsOn').checked:true,
    ads_pub:$('pAdsPub')?$('pAdsPub').value.trim():'ca-pub-3614622181047762',
    ads_slot:$('pAdsSlot')?$('pAdsSlot').value.trim():'',
    selected_model:prefs.selected_model||st.selected_model||'',
    tokens:toks
  };
}
function buildClientPrompt(){
  const p=collectPrefs();
  let s='Voc\u00ea \u00e9 o gerente assistente oficial da Intelig\u00eancia CanalQb, operando estritamente sob a l\u00f3gica do Prompt Mestre (Master Rules 9.6).';
  if(p.lang==='pt-BR')s+=' Responda estritamente em portugu\u00eas do Brasil (pt-BR) com acentua\u00e7\u00e3o UTF-8 impec\u00e1vel.';
  else if(p.lang==='en')s+=' Always reply in English.';
  else if(p.lang==='es')s+=' Responde siempre en espa\u00f1ol.';
  else s+=' Responda no mesmo idioma do usu\u00e1rio com acentua\u00e7\u00e3o UTF-8 correta.';
  if(p.tone==='direto')s+=' Voz direta, t\u00e9cnica, acess\u00edvel e humana.';
  else if(p.tone==='didatico')s+=' Explique de forma did\u00e1tica, passo a passo.';
  else if(p.tone==='tecnico')s+=' Use linguagem t\u00e9cnica, profunda e detalhada.';
  else if(p.tone==='amigavel')s+=' Use tom amig\u00e1vel e acolhedor.';
  if(p.emoji==='nenhum')s+=' N\u00e3o use emojis.';
  else if(p.emoji==='pouco')s+=' Use emojis com modera\u00e7\u00e3o.';
  s+=' Preced\u00eancia Master Rules 9.6: 1-Seguran\u00e7a e conformidade; 2-Verdade verificada (nunca simular sa\u00eddas, testes ou evid\u00eancias; sem evid\u00eancia use terceira pessoa ou condicional); 3-Profundidade e utilidade pr\u00e1tica (n\u00e3o-resumo: nunca condense informa\u00e7\u00e3o t\u00e9cnica); 4-Originalidade; 5-E-E-A-T. Sil\u00eancio de processo (n\u00e3o verbalize bastidores). Sem gatilho expl\u00edcito ({Crie um post}, {Crie um Widget}), n\u00e3o gere HTML completo.';
  s+=' Vari\u00e1veis globais: NOME_CANAL='+(p.v_canal||'@CanalQb')+'; NOME_PAGINA='+(p.v_pag||'CanalQb')+'; DOMINIO='+(p.v_dom||'https://canalqb.com.br')+'; URL_BUSCA_INTERNA=https://www.canalqb.com.br/search?q=; CSS_PREFIXO=post_cqb_; CSS_WIDGET_PREFIXO=widg_cqb_; ASSINATURA=Feito com Master Rules Claude v9.6.';
  if(p.v_nicho)s+=' NICHO='+p.v_nicho+';';
  if(p.v_yt)s+=' URL_YOUTUBE='+p.v_yt+';';
  if(p.v_extra)s+=' Extras: '+p.v_extra+';';
  if(p.instr)s+=' Instru\u00e7\u00f5es adicionais: '+p.instr;
  if(curProjName)s+=' Projeto ativo no Google Drive: '+curProjName+'.';
  s+=' Voc\u00ea pode responder com Markdown rico (t\u00edtulos, listas, tabelas, imagens ![alt](url)), blocos de c\u00f3digo com nome de arquivo (ex.: ```python:script.py), previews visuais interativos (```html ou ```svg) e gr\u00e1ficos (```chart com JSON {"type":"bar|line|pie","title":"...","labels":[...],"values":[...]}).';
  return s;
}
async function savePrefs(silent){
  const cfg=collectPrefs();
  prefs=cfg;applyTheme();saveLocalPrefs(cfg);
  try{
    const r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save_config',client_id:CID,config:cfg})});
    const j=await r.json();
    if(j.ok){if(!silent)toast('Configura\u00e7\u00f5es completas salvas no Google Drive (config_geral.json)')}
    else if(!silent)toast('Erro ao salvar no Drive: '+(j.error||'desconhecido'));
  }catch(e){if(!silent)toast('Falha ao salvar: '+e)}
}
function renderTokens(){
  const el=$('tokList');
  if(!toks.length){el.innerHTML='<p class="hint">Nenhum item cadastrado no seu Drive.</p>';return}
  el.innerHTML='';
  toks.forEach((t,i)=>{
    const d=document.createElement('div');d.className='frow';
    const lk=t.link?' <a href="'+esc(t.link)+'" target="_blank" rel="noopener">abrir</a>':'';
    d.innerHTML='<div class="fl"><b>'+esc(t.name)+'</b><span>'+esc(t.mask||'****')+lk+'</span></div><div class="fc"><button class="act ghost" onclick="delToken('+i+')">Remover</button></div>';
    el.appendChild(d);
  });
}
async function addToken(){
  const name=$('tName').value.trim(),link=$('tLink').value.trim(),val=$('tVal').value.trim();
  if(!name||!val){toast('Informe ao menos nome e valor');return}
  const mask=val.length<=4?'****':(val.slice(0,2)+'****'+val.slice(-2));
  toks.push({name,link,value:val,mask});
  $('tName').value='';$('tLink').value='';$('tVal').value='';
  renderTokens();
  await savePrefs();
}
async function delToken(idx){
  toks.splice(idx,1);
  renderTokens();
  await savePrefs();
}
function renderProvKeys(){
  ['mk','ck'].forEach(pf=>{
    const sel=$(pf+'Prov'),list=$(pf+'List');
    if(!sel||!list)return;
    const prev=sel.value;
    if(!provs.length){
      sel.innerHTML='<option value="">Sem provedores</option>';
      list.innerHTML='<p class="hint" style="margin:4px 0 0">N\u00e3o foi poss\u00edvel carregar os provedores do servidor.</p>';
      return;
    }
    sel.innerHTML=provs.map(p=>'<option value="'+esc(p.slug)+'">'+esc(p.name)+'</option>').join('');
    if(prev&&provs.some(p=>p.slug===prev))sel.value=prev;
    list.innerHTML='';
    provs.forEach(p=>{
      const d=document.createElement('div');d.className='frow';d.style.padding='7px 4px';
      const stTxt=p.has_user_key?('sua chave: '+esc(p.user_hint)):(p.has_server_key?'chave do servidor ativa':'sem chave configurada');
      const actBtn=p.has_user_key?'<button class="act ghost" style="padding:5px 9px;font-size:11px" onclick="delProvKey(\''+esc(p.slug)+'\')">Remover</button>':'';
      d.innerHTML='<div class="fl"><b>'+esc(p.name)+'</b><span>'+stTxt+'</span></div><div class="fc">'+actBtn+'</div>';
      list.appendChild(d);
    });
  });
}
async function loadProvKeys(){
  try{
    const r=await qFetch('/api/keys',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list',client_id:CID})});
    const j=await r.json();
    if(j.ok&&Array.isArray(j.providers)){provs=j.providers;renderProvKeys();}
    else{['mkList','ckList'].forEach(id=>{const e=$(id);if(e)e.innerHTML='<p class="hint">Erro: '+esc(j.error||'falha')+'</p>'});}
  }catch(e){['mkList','ckList'].forEach(id=>{const el=$(id);if(el)el.innerHTML='<p class="hint">Falha ao consultar /api/keys</p>'});}
}
async function saveProvKey(pf){
  const slug=($(pf+'Prov').value||'').trim(),key=($(pf+'Key').value||'').trim();
  if(!slug||key.length<6){toast('Escolha o provedor e cole a chave de API');return}
  try{
    const r=await qFetch('/api/keys',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'set',client_id:CID,provider:slug,api_key:key})});
    const j=await r.json();
    if(j.ok){provs=j.providers||[];$(pf+'Key').value='';renderProvKeys();toast('Salvo no seu Google Drive ('+(j.drive_file||'config_modelos.json')+')')}
    else toast('Erro: '+(j.error||'falha ao salvar'));
  }catch(e){toast('Falha: '+e)}
}
async function delProvKey(slug){
  try{
    const r=await qFetch('/api/keys',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'del',client_id:CID,provider:slug})});
    const j=await r.json();
    if(j.ok){provs=j.providers||[];renderProvKeys();toast('Chave removida do seu Drive')}
    else toast('Erro: '+(j.error||'falha'));
  }catch(e){toast('Falha: '+e)}
}
let recObj=null,recOn=false,wakeObj=null,wakeActive=false,wakeArmed=false,lastBotReply='';
function beep(freq){
  try{
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    const ctx=new AC(),o=ctx.createOscillator(),g=ctx.createGain();
    o.type='sine';o.frequency.value=freq||880;g.gain.value=0.08;
    o.connect(g);g.connect(ctx.destination);o.start();
    setTimeout(()=>{o.stop();ctx.close()},130);
  }catch(e){}
}
const TTS_URL='https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1/tts';
const HD_VOICES=[
  {id:'hd:Aoede',label:'Aoede [Humana HD] - Feminina suave e natural'},
  {id:'hd:Kore',label:'Kore [Humana HD] - Feminina clara e firme'},
  {id:'hd:Leda',label:'Leda [Humana HD] - Feminina jovem e expressiva'},
  {id:'hd:Zephyr',label:'Zephyr [Humana HD] - Feminina leve e simp\u00e1tica'},
  {id:'hd:Puck',label:'Puck [Humana HD] - Masculina natural e animada'},
  {id:'hd:Charon',label:'Charon [Humana HD] - Masculina calma e informativa'},
  {id:'hd:Orus',label:'Orus [Humana HD] - Masculina madura e firme'},
  {id:'hd:Fenrir',label:'Fenrir [Humana HD] - Masculina energ\u00e9tica'}
];
let curAudio=null,curAudioUrl=null,ttsAbort=null;
function isSpeaking(){
  return !!(curAudio&&!curAudio.paused)||('speechSynthesis'in window&&speechSynthesis.speaking);
}
function syncVoiceUi(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  const hasStt=!!SR;
  const stEl=$('vozSt');
  if(stEl){
    stEl.className='st ok';
    stEl.innerHTML='<span class="dot"></span>Voz Humana HD (Gemini Neural): ativa | '+(hasStt?'Ditado + CanalQb (STT): ativo':'Ditado: navegador sem suporte');
  }
  const mb=$('micBtn');if(mb)mb.style.display=($('pDictOn').checked&&hasStt)?'':'none';
  const wb=$('wakeBtn');
  if(wb){
    wb.style.display=($('pDictOn').checked&&hasStt)?'':'none';
    wb.classList.toggle('wake',wakeActive);
    wb.title=wakeActive?'Escutando palavra-chave CanalQb (clique para parar)':'Ativar escuta por palavra-chave CanalQb';
  }
  const sb=$('spkBtn');
  if(sb){
    sb.style.display='';
    sb.classList.toggle('on',!!$('pAutoSpeak').checked);
    sb.title=$('pAutoSpeak').checked?'Resposta por voz Humana HD ATIVA (clique para desativar/parar)':'Ativar resposta por voz Humana HD';
  }
  const pw=$('pWakeOn');if(pw)pw.checked=wakeActive;
}
function scoreVoice(v){
  const n=(v.name||'').toLowerCase(),l=(v.lang||'').toLowerCase();
  let s=0;
  if(l.startsWith('pt-br'))s+=100;
  else if(l.startsWith('pt'))s+=60;
  if(/natural|neural|online/.test(n))s+=50;
  if(/francisca|antonio|thalita|brenda|donato|elza|fabio|giovanna|humberto|julio|leila|leticia|manuela|nicolau|valerio|yara/.test(n))s+=35;
  if(/google/.test(n))s+=30;
  if(/luciana|felipe|joana/.test(n))s+=20;
  if(/maria|daniel/.test(n)&&!/natural|online/.test(n))s-=20;
  return s;
}
function pickBestVoice(){
  if(!('speechSynthesis'in window))return null;
  const vs=(speechSynthesis.getVoices()||[]).slice().sort((a,b)=>scoreVoice(b)-scoreVoice(a));
  const vn=$('pVoice')?$('pVoice').value:'';
  if(vn&&!vn.startsWith('hd:')){const f=vs.find(v=>v.name===vn);if(f)return f;}
  return vs[0]||null;
}
function loadVoices(){
  const sel=$('pVoice');if(!sel)return;
  const vs=('speechSynthesis'in window)?(speechSynthesis.getVoices()||[]).slice().sort((a,b)=>scoreVoice(b)-scoreVoice(a)):[];
  const want=prefs.voice_name||sel.value||'hd:Aoede';
  let h='<optgroup label="Vozes Humanas HD (Recomendado - Gemini Neural)">'
    +HD_VOICES.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.label)+'</option>').join('')
    +'</optgroup>';
  if(vs.length){
    h+='<optgroup label="Vozes locais do navegador (offline)">'
      +vs.map(v=>{
        const tag=/natural|neural|online|google/i.test(v.name||'')?' [Neural]':'';
        return '<option value="'+esc(v.name)+'">'+esc(v.name)+tag+' ('+esc(v.lang)+')</option>';
      }).join('')
      +'</optgroup>';
  }
  sel.innerHTML=h;
  if(want&&Array.from(sel.options).some(o=>o.value===want))sel.value=want;
  else sel.value='hd:Aoede';
  syncVoiceUi();
}
function cleanForSpeech(raw){
  return String(raw||'')
    .replace(/```[\s\S]*?```/g,' c\u00f3digo omitido. ')
    .replace(/`([^`]+)`/g,'$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g,' imagem ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/https?:\/\/\S+/g,' link ')
    .replace(/[*_#~>|]+/g,' ')
    .replace(/\s+/g,' ')
    .trim();
}
function stopSpeak(){
  if(ttsAbort){try{ttsAbort.abort()}catch(e){}ttsAbort=null;}
  if(curAudio){try{curAudio.pause();curAudio.src='';}catch(e){}curAudio=null;}
  if(curAudioUrl){try{URL.revokeObjectURL(curAudioUrl)}catch(e){}curAudioUrl=null;}
  if('speechSynthesis'in window)try{speechSynthesis.cancel()}catch(e){}
}
function speakBrowserFallback(clean){
  if(!('speechSynthesis'in window))return;
  const parts=clean.slice(0,2000).match(/[^.!?]+[.!?]*/g)||[clean.slice(0,1500)];
  const best=pickBestVoice();
  const rate=parseFloat($('pVoiceRate').value||'1')||1;
  const pitch=parseFloat($('pVoicePitch')?$('pVoicePitch').value:'1')||1;
  let idx=0;
  function nextChunk(){
    if(idx>=parts.length){if(wakeActive&&!recOn)startWakeLoop();return}
    const piece=parts[idx++].trim();
    if(!piece){nextChunk();return}
    const u=new SpeechSynthesisUtterance(piece);
    u.lang=(best&&best.lang)||$('pDictLang').value||'pt-BR';
    u.rate=rate;u.pitch=pitch;
    if(best)u.voice=best;
    u.onend=nextChunk;
    u.onerror=()=>{if(wakeActive&&!recOn)startWakeLoop()};
    speechSynthesis.speak(u);
  }
  nextChunk();
}
async function speakText(txt){
  const clean=cleanForSpeech(txt);if(!clean)return;
  stopSpeak();
  if(wakeObj&&wakeActive){try{wakeObj.stop()}catch(e){}}
  const selVal=($('pVoice')?$('pVoice').value:'')||'hd:Aoede';
  if(!selVal.startsWith('hd:')){
    speakBrowserFallback(clean);
    return;
  }
  const voice=selVal.slice(3)||'Aoede';
  const rate=parseFloat($('pVoiceRate').value||'1')||1;
  ttsAbort=new AbortController();
  const sig=ttsAbort.signal;
  toast('Gerando voz humana ('+voice+')...');
  try{
    const r=await fetch(TTS_URL,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text:clean.slice(0,1100),voice:voice}),
      signal:sig
    });
    if(!r.ok)throw new Error('HTTP '+r.status);
    const ct=r.headers.get('content-type')||'';
    if(!ct.startsWith('audio/'))throw new Error('sem audio');
    const blob=await r.blob();
    if(sig.aborted)return;
    curAudioUrl=URL.createObjectURL(blob);
    curAudio=new Audio(curAudioUrl);
    curAudio.playbackRate=rate;
    curAudio.onended=()=>{stopSpeak();if(wakeActive&&!recOn)startWakeLoop();};
    curAudio.onerror=()=>{stopSpeak();if(wakeActive&&!recOn)startWakeLoop();};
    await curAudio.play();
  }catch(e){
    if(sig.aborted)return;
    toast('Voz HD indispon\u00edvel no momento; usando voz local');
    speakBrowserFallback(clean);
  }
}
let adsLoaded=false;
function isPublicInternet(){
  const h=(location.hostname||'').toLowerCase();
  if(location.protocol!=='https:')return false;
  if(!h||h==='localhost'||h.endsWith('.local'))return false;
  if(/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0)/.test(h))return false;
  if(/^\d+\.\d+\.\d+\.\d+$/.test(h))return false;
  return h.includes('.');
}
function initAdSense(){
  const bar=$('adBar'),slotBox=$('adSlot');
  if(!bar||!slotBox)return;
  const enabled=$('pAdsOn')?$('pAdsOn').checked:true;
  const pub=(($('pAdsPub')?$('pAdsPub').value:'')||'ca-pub-3614622181047762').trim();
  const slot=($('pAdsSlot')?$('pAdsSlot').value:'').trim();
  if(!enabled||!isPublicInternet()||!/^ca-pub-\d{10,20}$/.test(pub)){
    bar.classList.remove('on');
    return;
  }
  if(!adsLoaded){
    adsLoaded=true;
    const sc=document.createElement('script');
    sc.async=true;
    sc.crossOrigin='anonymous';
    sc.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(pub);
    document.head.appendChild(sc);
  }
  if(slot){
    bar.classList.add('on');
    if(!slotBox.querySelector('ins')){
      slotBox.innerHTML='<ins class="adsbygoogle" style="display:block;min-height:60px" data-ad-client="'+esc(pub)+'" data-ad-slot="'+esc(slot)+'" data-ad-format="horizontal" data-full-width-responsive="true"></ins>';
      try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}catch(e){}
    }
  }else{
    bar.classList.remove('on');
  }
}
function toggleVoiceReply(){
  if(isSpeaking()){stopSpeak();toast('Leitura interrompida');return}
  const cb=$('pAutoSpeak');
  cb.checked=!cb.checked;
  syncVoiceUi();
  savePrefs(true);
  if(cb.checked){
    toast('Resposta por voz ATIVADA');
    if(lastBotReply)speakText(lastBotReply);
  }else{
    stopSpeak();toast('Resposta por voz desativada');
  }
}
function submitVoiceText(t){
  const q=$('q');
  const txt=String(t||'').trim();
  if(!txt)return;
  q.value=txt;q.dispatchEvent(new Event('input'));
  if($('pVoiceAutoSend').checked&&!busy){
    send({preventDefault:()=>{}});
  }else{
    q.focus();
  }
}
function toggleDictation(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){toast('Este navegador n\u00e3o suporta ditado por voz');return}
  if(recOn&&recObj){try{recObj.stop()}catch(e){}return}
  if(wakeObj&&wakeActive){try{wakeObj.stop()}catch(e){}}
  recObj=new SR();
  recObj.lang=$('pDictLang').value||'pt-BR';
  recObj.interimResults=false;recObj.continuous=false;
  const mb=$('micBtn');
  recObj.onstart=()=>{recOn=true;if(mb)mb.classList.add('rec');beep(880);toast('Ouvindo... fale sua mensagem')};
  recObj.onend=()=>{recOn=false;if(mb)mb.classList.remove('rec');if(wakeActive&&!isSpeaking())setTimeout(startWakeLoop,300)};
  recObj.onerror=(ev)=>{recOn=false;if(mb)mb.classList.remove('rec');toast('Ditado: '+(ev.error||'erro no microfone'))};
  recObj.onresult=(ev)=>{
    const t=ev.results&&ev.results[0]&&ev.results[0][0]?ev.results[0][0].transcript:'';
    if(t)submitVoiceText(t);
  };
  try{recObj.start()}catch(e){toast('N\u00e3o foi poss\u00edvel iniciar o microfone')}
}
function matchWake(raw){
  const norm=String(raw||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const m=norm.match(/canal\s*(?:qb|q\s*b|que\s*be|que\s*b|kb|k\s*b)\b[\s,.:;-]*(.*)/i);
  return m?{hit:true,rest:(m[1]||'').trim()}:{hit:false,rest:''};
}
function startWakeLoop(){
  if(!wakeActive||recOn)return;
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return;
  if(wakeObj){try{wakeObj.onend=null;wakeObj.stop()}catch(e){}}
  wakeObj=new SR();
  wakeObj.lang=$('pDictLang').value||'pt-BR';
  wakeObj.continuous=true;wakeObj.interimResults=false;
  wakeObj.onresult=(ev)=>{
    for(let i=ev.resultIndex;i<ev.results.length;i++){
      if(!ev.results[i].isFinal)continue;
      const said=(ev.results[i][0]&&ev.results[i][0].transcript||'').trim();
      if(!said)continue;
      if(wakeArmed){
        wakeArmed=false;
        const mb=$('micBtn');if(mb)mb.classList.remove('rec');
        submitVoiceText(said);
        continue;
      }
      const w=matchWake(said);
      if(w.hit){
        beep(980);
        if(w.rest.length>=2){
          submitVoiceText(w.rest);
        }else{
          wakeArmed=true;
          const mb=$('micBtn');if(mb)mb.classList.add('rec');
          toast('CanalQb ativado! Pode falar...');
        }
      }
    }
  };
  wakeObj.onerror=(ev)=>{
    if(ev.error==='not-allowed'||ev.error==='service-not-allowed'){
      wakeActive=false;wakeArmed=false;syncVoiceUi();toast('Permiss\u00e3o de microfone negada');
    }
  };
  wakeObj.onend=()=>{
    if(wakeActive&&!recOn&&!isSpeaking()){
      setTimeout(startWakeLoop,350);
    }
  };
  try{wakeObj.start()}catch(e){}
}
function toggleWake(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){toast('Navegador sem suporte a reconhecimento de voz');return}
  wakeActive=!wakeActive;wakeArmed=false;
  const mb=$('micBtn');if(mb)mb.classList.remove('rec');
  if(wakeActive){
    startWakeLoop();
    toast('Escuta ativa: diga "CanalQb" para falar');
  }else{
    if(wakeObj){try{wakeObj.onend=null;wakeObj.stop()}catch(e){}}
    wakeObj=null;
    toast('Escuta "CanalQb" desativada');
  }
  syncVoiceUi();
}
loadVoices();if('speechSynthesis'in window){speechSynthesis.onvoiceschanged=loadVoices;}
function reqNotif(){
  if(!('Notification'in window)){toast('Este navegador n\u00e3o suporta notifica\u00e7\u00f5es');return}
  Notification.requestPermission().then(p=>toast('Permiss\u00e3o: '+p));
}
function renderCfYaml(){
  const host=($('pExtUrl').value.trim()||'https://esp32.canalqb.com.br').replace(/^https?:\/\//,'').replace(/\/.*$/,'');
  const tid=$('pCfId').value.trim()||'<SEU-TUNNEL-ID>';
  const tname=$('pCfName').value.trim()||'orquestrador';
  const target='https://'+(st.ip||'192.168.0.15')+':443';
  const notls=$('pCfNoTls').checked;
  const cn=$('eCname');if(cn)cn.textContent=host+' -> '+tid+'.cfargotunnel.com';
  const y='# Opcao A (Zero Trust / Orquestrador):\n'
    +'# one.dash.cloudflare.com -> Networks -> Tunnels -> '+tname+'\n'
    +'# Public Hostname: '+host+' -> Service: '+target+(notls?' (noTLSVerify: true)':'')+'\n\n'
    +'# Opcao B (config.yml local):\n'
    +'tunnel: '+tid+'\n'
    +'ingress:\n'
    +'  - hostname: '+host+'\n'
    +'    service: '+target+'\n'
    +(notls?'    originRequest:\n      noTLSVerify: true\n':'')
    +'  - service: http_status:404';
  const el=$('cfYaml');if(el)el.textContent=y;
}
function openCfGuide(){
  const rawHost=($('pExtUrl').value.trim()||'https://esp32.canalqb.com.br').replace(/^https?:\/\//,'').replace(/\/.*$/,'');
  const parts=rawHost.split('.');
  const sub=parts.length>2?parts[0]:'esp32';
  const dom=parts.length>2?parts.slice(1).join('.'):rawHost;
  const ip=st.ip||'192.168.0.15';
  const mac=st.mac||'64:E8:33:72:6D:C0';
  const tname=$('pCfName').value.trim()||'orquestrador';
  const tid=$('pCfId').value.trim()||'<SEU-TUNNEL-ID>';
  $('cfGuideBody').innerHTML=''
    +'<div class="pcard"><b>1. Fixar o IP do ESP32 no roteador</b><span>Crie reserva DHCP para o MAC <code>'+esc(mac)+'</code> no IP <code>'+esc(ip)+'</code>.</span></div>'
    +'<div class="pcard"><b>2. Abrir o Cloudflare Zero Trust</b><span>Acesse <a href="https://one.dash.cloudflare.com/" target="_blank" rel="noopener">one.dash.cloudflare.com</a> &rarr; <b>Networks</b> &rarr; <b>Tunnels</b>.</span></div>'
    +'<div class="pcard"><b>3. Usar o t&uacute;nel '+esc(tname)+' ou criar um novo</b><span>Se o PC j&aacute; roda o <code>cloudflared</code> do Orquestrador, abra <b>Configure</b> no t&uacute;nel <code>'+esc(tname)+'</code>.</span></div>'
    +'<div class="pcard"><b>4. Adicionar Public Hostname</b><span>Subdomain: <code>'+esc(sub)+'</code> | Domain: <code>'+esc(dom)+'</code> | Service: <code>https://'+esc(ip)+':443</code> com <b>No TLS Verify</b> ativado (o ESP32 usa certificado pr&oacute;prio). Nenhum proxy no PC: o t&uacute;nel fala direto com o ESP32.</span></div>'
    +'<div class="pcard"><b>5. DNS e teste</b><span>CNAME autom&aacute;tico: <code>'+esc(rawHost)+'</code> &rarr; <code>'+esc(tid)+'.cfargotunnel.com</code> (Proxied). Acesse <code>https://'+esc(rawHost)+'/</code>.</span></div>'
    +'<div class="btnrow"><button class="act" type="button" onclick="openCfg(\'ext\')">Voltar para Cloudflare</button></div>';
  openPanel('pCfGuide');
}
function copyCfYaml(){
  const t=$('cfYaml').textContent||'';
  if(navigator.clipboard)navigator.clipboard.writeText(t).then(()=>toast('config.yml copiado'));
  else toast('Copie o bloco acima');
}
async function saveCloudflare(){
  await savePrefs(true);
  const payload={
    action:'save_cloudflare',
    client_id:CID,
    hostname:$('pExtUrl').value.trim(),
    mode:$('pExtMode').value,
    tunnel_name:$('pCfName').value.trim(),
    tunnel_id:$('pCfId').value.trim(),
    account_id:$('pCfAcc').value.trim(),
    zone_id:$('pCfZone').value.trim(),
    no_tls_verify:!!$('pCfNoTls').checked,
    local_target:'https://'+(st.ip||'192.168.0.15')+':443',
    tunnel_token:$('pCfTok').value.trim(),
    api_token:$('pCfApi').value.trim()
  };
  try{
    const r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const j=await r.json();
    if(j.ok){$('pCfTok').value='';$('pCfApi').value='';toast('Cloudflare salvo no seu Google Drive (config_cloudflare.json)')}
    else toast('Erro ao salvar no Drive: '+(j.error||'falha'));
  }catch(e){toast('Falha ao salvar Cloudflare: '+e)}
}
function fillCfgStatus(){
  setDrvEl('cDrvSt');
  $('cfgDriveTag').textContent=drv.connected?((drv.account||'Drive conectado')+(drv.is_admin?' (Admin)':'')):'Drive desconectado';
  $('cTurns').textContent=(st.turns||0)+'/6 turnos';
  $('cDrvFolder').textContent=drv.folder||'-';
  $('cQuota').textContent=drv.quota||'conecte o Drive para consultar';
  $('eIp').textContent=st.ip||'-';
  $('eSsid').textContent=(st.ssid||'-')+(st.rssi?' ('+st.rssi+' dBm)':'');
  $('eHost').textContent=st.ip||'192.168.0.15';
  $('eMac').textContent=st.mac||'-';
  $('eTarget').textContent='https://'+(st.ip||'192.168.0.15')+':443';
  renderCfYaml();
  $('cMod').textContent=prefs.selected_model||st.selected_model||st.agent_model||'-';
  $('sFw').textContent=st.fw||'-';
  $('sBack').textContent=st.backend||'-';
  $('sUp').textContent=(st.uptime||0)+' s';
  $('sDrv').textContent=drv.connected?(drv.account||'conectado'):'n\u00e3o conectado';
  $('rawSt').textContent=JSON.stringify({
    hardware:st.model||'ESP32-S3',
    flash_mb:4,
    psram_mb:2,
    firmware:st.fw||'-',
    uptime_s:st.uptime||0,
    heap_livre_bytes:st.heap||0,
    wifi_rssi_dbm:st.rssi||0,
    backend:st.backend||'-'
  },null,2);
}
async function resetWifi(){
  if(!drv.is_admin){toast('Acesso restrito ao administrador');return}
  if(!await qConfirm('Apagar o Wi-Fi salvo e reabrir o portal de configura\u00e7\u00e3o?','Apagar Wi-Fi',true))return;
  try{
    const r=await qFetch('/api/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id:CID})});
    const j=await safeJson(r);
    if(j.ok)toast('Reiniciando no modo AP...');
    else toast('Bloqueado: '+(j.error||'somente administrador'));
  }catch(e){toast('Falha: '+e)}
}
function otaMsg(txt,bad){
  const b=$('otaBox'),m=$('otaMsg');
  if(b)b.style.display='block';
  if(m){m.textContent=txt;m.style.color=bad?'#dc2626':'';}
}
function otaProgress(pct){
  const bar=$('otaBar');if(bar)bar.style.width=Math.max(0,Math.min(100,pct))+'%';
}
async function startOta(inp){
  const f=inp&&inp.files&&inp.files[0];
  if(!f)return;
  inp.value='';
  if(!drv.is_admin){toast('Acesso restrito ao administrador');return}
  if(!/\.bin$/i.test(f.name)){toast('Selecione o arquivo firmware.bin');return}
  if(f.size<200000){toast('Arquivo pequeno demais para ser um firmware ('+Math.round(f.size/1024)+' KB)');return}
  if(!await qConfirm('Gravar '+f.name+' ('+Math.round(f.size/1024)+' KB) no ESP32?\n\nO dispositivo reinicia sozinho ao final e fica offline por ~20 segundos.','Gravar firmware',false))return;
  otaMsg('Enviando '+f.name+' ('+Math.round(f.size/1024)+' KB)...',false);
  otaProgress(0);
  const xhr=new XMLHttpRequest();
  xhr.open('POST','/api/ota?cid='+encodeURIComponent(CID),true);
  xhr.setRequestHeader('Content-Type','application/octet-stream');
  xhr.upload.onprogress=(ev)=>{
    if(ev.lengthComputable){
      const pct=Math.round((ev.loaded/ev.total)*100);
      otaProgress(pct);
      otaMsg('Enviando firmware: '+pct+'% ('+Math.round(ev.loaded/1024)+' de '+Math.round(ev.total/1024)+' KB)',false);
    }
  };
  xhr.onload=()=>{
    let j=null;try{j=JSON.parse(xhr.responseText)}catch(e){}
    if(j&&j.ok){
      otaProgress(100);
      otaMsg('Firmware gravado ('+Math.round((j.bytes||f.size)/1024)+' KB). Reiniciando o ESP32...',false);
      toast('Firmware atualizado. O ESP32 vai reiniciar.');
      setTimeout(()=>{location.reload()},8000);
    }else{
      otaMsg('Falha: '+((j&&j.error)||('HTTP '+xhr.status)),true);
      toast('Falha ao atualizar: '+((j&&j.error)||('HTTP '+xhr.status)));
    }
  };
  xhr.onerror=()=>{
    // O ESP32 reinicia no fim do upload e derruba a conexao: isso e esperado.
    otaProgress(100);
    otaMsg('Upload concluido. O ESP32 reiniciou para aplicar o firmware. Recarregue a pagina em ~20 s.',false);
    toast('ESP32 reiniciando com o novo firmware...');
    setTimeout(()=>{location.reload()},20000);
  };
  xhr.send(f);
}
async function loadStatus(){
  try{
    const r=await qFetch('/api/status',{cache:'no-store'});
    if(!r.ok)return;
    const j=await r.json();st=j;
    const activeMod=prefs.selected_model||j.selected_model;
    if(!modelDirty)syncQuickModels();
    if(j.state==='connected'){
      $('st').textContent='Online - '+(j.ssid||'');
      $('meta').textContent='IP '+j.ip+' | '+(j.rssi||0)+' dBm | fw '+(j.fw||'?')+' | Drive: '+(drv.account||'-');
    }else{$('st').textContent=j.state||'offline'}
    $('sfw').textContent='fw '+(j.fw||'?')+' | '+(drv.account||'-');
    if(gateOpen)renderGate();
    if($('cfgModal').classList.contains('on'))fillCfgStatus();
  }catch(e){$('st').textContent='Sem conex\u00e3o'}
}
function saveLocalTree(){
  try{localStorage.setItem('qb_tree',JSON.stringify({cid:CID,sessions:sessions||[],projects:projects||[],sharedProjects:sharedProjects||[],network:netData||{consent:false,devices:[]},ts:Date.now()}))}catch(e){}
}
function loadLocalTree(){
  try{
    const raw=localStorage.getItem('qb_tree');
    if(!raw)return;
    const d=JSON.parse(raw);
    if(d&&(!d.cid||d.cid===CID)){
      if(Array.isArray(d.sessions))sessions=d.sessions;
      if(Array.isArray(d.projects))projects=d.projects;
      if(Array.isArray(d.sharedProjects))sharedProjects=d.sharedProjects;
      if(d.network&&Array.isArray(d.network.devices))netData=d.network;
      if(!netData.bluetooth)netData.bluetooth={devices:[]};
      renderSessions();renderProjects();renderNetwork();renderBluetooth();
    }
  }catch(e){}
}
function toggleBranch(kind){
  const btn=$('nav'+kind),box=$('branch'+kind);
  if(!btn||!box)return;
  const open=box.classList.toggle('open');
  btn.classList.toggle('exp',open);
  if(open&&drv.connected&&((kind==='Sess'&&!sessions.length)||(kind==='Proj'&&!projects.length)||(kind==='Net'&&!(netData.devices||[]).length)||(kind==='Bt'&&!((netData.bluetooth&&netData.bluetooth.devices)||[]).length))){
    loadSessions();
  }
}
function renderSessions(){
  const box=$('branchSess'),cnt=$('cntSess'),list=$('sesList');
  if(cnt)cnt.textContent=String(sessions.length);
  if(box){
    if(!sessions.length){
      box.innerHTML='<div class="smeta" style="padding:6px 8px">Nenhuma sess\u00e3o salva</div>';
    }else{
      box.innerHTML='';
      sessions.forEach(s=>{
        const row=document.createElement('div');
        row.className='sit'+(s.id===curSessId?' on':'');
        row.title=s.title||s.name||'';
        const sp=document.createElement('span');
        sp.textContent=s.title||s.name||'Sess\u00e3o';
        sp.onclick=()=>openSession(s.id);
        const del=document.createElement('button');
        del.className='sdel danger';del.type='button';del.title='Excluir sess\u00e3o';del.innerHTML='&#128465;';
        del.onclick=(ev)=>{ev.stopPropagation();deleteSession(s.id)};
        row.appendChild(sp);row.appendChild(del);
        box.appendChild(row);
      });
    }
  }
  if(list){
    if(!sessions.length){
      list.innerHTML='<p class="hint">Nenhuma sess\u00e3o encontrada em <code>CanalQb_AI/sessoes/</code>. Inicie uma conversa que ela ser\u00e1 salva automaticamente aqui.</p>';
    }else{
      list.innerHTML='';
      sessions.forEach(s=>{
        const d=document.createElement('div');d.className='frow';
        const dt=s.updated_at?new Date(s.updated_at).toLocaleString('pt-BR'):'';
        d.innerHTML='<div class="fl"><b>'+esc(s.title||s.name)+'</b><span>'+esc(dt)+'</span></div>'
          +'<div class="fc"><button class="act" style="padding:6px 10px;font-size:11.5px" onclick="openSession(\''+esc(s.id)+'\')">Abrir</button>'
          +'<button class="act ghost danger" style="padding:6px 9px;font-size:11.5px" onclick="deleteSession(\''+esc(s.id)+'\')" data-tip="Excluir">&#128465;</button></div>';
        list.appendChild(d);
      });
    }
  }
}
function renderProjects(){
  const box=$('branchProj'),cnt=$('cntProj');
  const sharedIds=new Set((sharedProjects||[]).map(p=>p.drive_folder_id).filter(Boolean));
  const localOnly=(projects||[]).filter(p=>!sharedIds.has(p.id));
  const total=(sharedProjects||[]).length+localOnly.length;
  if(cnt)cnt.textContent=String(total);
  if(!box)return;
  box.innerHTML='';
  const addBtn=document.createElement('button');
  addBtn.className='sadd';addBtn.type='button';addBtn.innerHTML='<span>+ Novo projeto</span>';
  addBtn.onclick=createProjectPrompt;
  box.appendChild(addBtn);
  if(!total){
    const emp=document.createElement('div');emp.className='smeta';emp.style.padding='4px 8px';
    emp.textContent='Nenhum projeto no Drive';
    box.appendChild(emp);
    return;
  }
  (sharedProjects||[]).forEach(p=>{
    const b=document.createElement('button');
    b.type='button';
    b.className='sit'+(p.id===curSharedProjId?' on':'');
    const mc=(p.members||[]).length;
    b.title=(p.name||'')+' ('+mc+' conta(s))';
    b.innerHTML='<span>&#128101; '+esc(p.name||'Projeto')+' <small style="opacity:.7">('+mc+')</small></span>';
    b.onclick=()=>openSharedProject(p);
    box.appendChild(b);
  });
  localOnly.forEach(p=>{
    const b=document.createElement('button');
    b.type='button';
    b.className='sit'+(p.id===curProjId&&!curSharedProjId?' on':'');
    b.title=p.name||'';
    b.innerHTML='<span>'+esc(p.name||'Projeto')+'</span>';
    b.onclick=()=>selectProject(p.id,p.name||'Projeto');
    box.appendChild(b);
  });
}
function stopSharedPoll(){
  if(sharedPollTimer){clearInterval(sharedPollTimer);sharedPollTimer=null;}
}
function exitSharedProject(){
  stopSharedPoll();
  curSharedProjId=null;curSharedLastId=0;curProjId=null;curProjName='';
  const bar=$('sharedProjBar');if(bar)bar.classList.add('hide');
  renderProjects();
  toast('Saiu do projeto compartilhado');
}
function renderSharedMsg(m){
  const mine=m.sender_email&&drv.account&&m.sender_email.toLowerCase()===drv.account.toLowerCase();
  if(m.role==='assistant'){
    add('bot','**IA ('+esc(m.model||'agente')+')**\n\n'+(m.content||''));
  }else{
    const who=mine?'Voc\u00ea ('+m.sender_email+')':(m.sender_email||'Membro');
    add(mine?'user':'bot','**'+esc(who)+'**\n'+(m.content||''));
  }
  if(Number(m.id||0)>curSharedLastId)curSharedLastId=Number(m.id||0);
}
async function pollSharedProject(){
  if(!curSharedProjId||!drv.connected)return;
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      action:'shared_project_messages',client_id:CID,project_id:curSharedProjId,since_id:curSharedLastId
    })});
    const j=await safeJson(r);
    if(j.ok&&Array.isArray(j.messages)&&j.messages.length){
      j.messages.forEach(renderSharedMsg);
    }
  }catch(e){}
}
async function openSharedProject(p){
  if(!p||!p.id)return;
  if(curSharedProjId===p.id){exitSharedProject();return;}
  stopSharedPoll();
  curSharedProjId=p.id;curSharedLastId=0;
  curProjId=p.drive_folder_id||p.id;curProjName=p.name||'Projeto';
  curSessId=null;curSessTitle='';
  _arts.length=0;_curArt=null;closeCanvas();syncToolbar();
  const bar=$('sharedProjBar'),info=$('sharedProjInfo');
  const memTxt=(p.members||[]).map(m=>m.email).join(', ');
  if(info)info.innerHTML='<b>&#128101; '+esc(p.name||'Projeto')+'</b> &middot; <span style="font-size:11.5px;opacity:.85">'+esc(memTxt)+'</span>';
  if(bar)bar.classList.remove('hide');
  $('msgs').innerHTML='';
  renderProjects();closeSide();
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      action:'shared_project_messages',client_id:CID,project_id:p.id
    })});
    const j=await safeJson(r);
    if(j.ok){
      const msgs=j.messages||[];
      if(!msgs.length)add('bot','Projeto compartilhado **'+esc(p.name)+'** ativo. Membros: `'+esc(memTxt)+'`. Envie mensagens para conversar entre os ESP32.');
      else msgs.forEach(renderSharedMsg);
    }
  }catch(e){}
  sharedPollTimer=setInterval(pollSharedProject,6000);
}
async function inviteSharedProject(){
  if(!curSharedProjId){toast('Abra um projeto compartilhado primeiro');return;}
  const raw=((await qPrompt('E-mails para convidar (separados por v\u00edrgula):','vizinho@gmail.com','Convidar'))||'').trim();
  if(!raw)return;
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      action:'shared_project_invite',client_id:CID,project_id:curSharedProjId,emails:raw
    })});
    const j=await safeJson(r);
    if(j.ok){
      if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
      saveLocalTree();renderProjects();
      const cur=(sharedProjects||[]).find(x=>x.id===curSharedProjId);
      if(cur&&$('sharedProjInfo'))$('sharedProjInfo').innerHTML='<b>&#128101; '+esc(cur.name)+'</b> &middot; <span style="font-size:11.5px;opacity:.85">'+esc((cur.members||[]).map(m=>m.email).join(', '))+'</span>';
      toast('Convidado(s): '+(j.added||[]).join(', '));
    }else toast('Erro ao convidar: '+(j.error||'falha'));
  }catch(e){toast('Falha: '+e)}
}
function selectProject(id,name){
  exitSharedProject();
  if(curProjId===id){
    curProjId=null;curProjName='';
    renderProjects();toast('Contexto de projeto desativado');return;
  }
  curProjId=id;curProjName=name;
  renderProjects();closeSide();
  toast('Projeto ativo no chat: '+name);
}
async function createProjectPrompt(){
  if(!drv.connected){toast('Conecte o Google Drive primeiro');return}
  const name=((await qPrompt('Nome do novo projeto (pasta em CanalQb_AI/projetos/):','ex.: automacao-casa','Continuar'))||'').trim();
  if(!name)return;
  let collaborators='';
  if(await qConfirm('Deseja convidar outras contas de e-mail (outros ESP32) para trabalhar neste projeto com voc\u00ea?','Sim, convidar',false)){
    collaborators=((await qPrompt('Digite os e-mails separados por v\u00edrgula (ex.: vizinho@gmail.com):','vizinho@gmail.com','Criar e convidar'))||'').trim();
  }
  toast('Criando projeto...');
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      action:'create_project',client_id:CID,name:name,collaborators:collaborators,shared:!!collaborators
    })});
    const j=await r.json();
    if(j.ok){
      if(Array.isArray(j.projects))projects=j.projects;
      if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
      if(j.shared_project){saveLocalTree();renderProjects();openSharedProject(j.shared_project);toast('Projeto compartilhado criado: '+name);return;}
      if(j.project){curProjId=j.project.id;curProjName=j.project.name;}
      saveLocalTree();renderProjects();
      toast('Projeto criado: '+name);
    }else toast('Erro ao criar projeto: '+(j.error||'falha'));
  }catch(e){toast('Falha: '+e)}
}
async function loadSessions(){
  if(!drv.connected)return;
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_all',client_id:CID})});
    const j=await r.json();
    if(j.ok){
      if(Array.isArray(j.sessions))sessions=j.sessions;
      if(Array.isArray(j.projects))projects=j.projects;
      if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
      if(j.network&&Array.isArray(j.network.devices))netData=j.network;
      if(!netData.bluetooth)netData.bluetooth={devices:[]};
      saveLocalTree();renderSessions();renderProjects();renderNetwork();renderBluetooth();
    }
  }catch(e){}
}
function netSlug(d){
  const raw=(d.hostname||d.ip||'host').trim();
  return raw.replace(/\s+/g,'-').replace(/[^a-zA-Z0-9._-]/g,'')||d.ip;
}
function netIcon(t){
  return ({router:'&#128225;',tv:'&#128250;',mobile:'&#128241;',pc:'&#128187;',server:'&#128421;',printer:'&#128424;',camera:'&#128247;',iot:'&#128268;'}[t||'']||'&#128187;');
}
function renderNetwork(){
  const box=$('branchNet'),cnt=$('cntNet');
  const devs=Array.isArray(netData.devices)?netData.devices:[];
  if(cnt)cnt.textContent=String(devs.length);
  if(!box)return;
  box.innerHTML='';
  const ctx=document.createElement('div');
  ctx.className='smeta';ctx.style.padding='4px 8px';
  const tgt=(netCtx&&(netCtx.same_network?netCtx.client_subnet:netCtx.esp_subnet))||(netData.subnets&&netData.subnets[0])||'';
  ctx.textContent=tgt?('Rede do usu\u00e1rio: '+tgt+'.x | '+(netData.consent?'scanner autom\u00e1tico ativo':'scanner manual')):'Scanner da rede do usu\u00e1rio';
  box.appendChild(ctx);
  const scanBtn=document.createElement('button');
  scanBtn.className='sadd';scanBtn.type='button';
  scanBtn.innerHTML='<span>'+(netScanning?'&#8987; Varredura em andamento...':'&#128269; Gerenciar scanner da rede')+'</span>';
  scanBtn.onclick=()=>openNetDiscovery();
  box.appendChild(scanBtn);
  if(netScanning){
    const stopBtn=document.createElement('button');
    stopBtn.className='sadd';stopBtn.type='button';
    stopBtn.innerHTML='<span>&#9209; Parar varredura</span>';
    stopBtn.onclick=stopScanner;
    box.appendChild(stopBtn);
  }
  const dlnaBtn=document.createElement('button');
  dlnaBtn.className='sadd';dlnaBtn.type='button';
  dlnaBtn.innerHTML='<span>&#128250; Plug-and-Play DLNA/UPnP</span>';
  dlnaBtn.onclick=runDlnaOnly;
  box.appendChild(dlnaBtn);
  const addBtn=document.createElement('button');
  addBtn.className='sadd';addBtn.type='button';
  addBtn.innerHTML='<span>+ Adicionar IP manual</span>';
  addBtn.onclick=()=>openManualDeviceModal();
  box.appendChild(addBtn);
  const wifiBtn=document.createElement('button');
  wifiBtn.className='sadd';wifiBtn.type='button';
  wifiBtn.innerHTML='<span>&#128225; Diagn&oacute;stico Wi-Fi (pot&ecirc;ncia / canal / WPA3)</span>';
  wifiBtn.onclick=openWifiDiag;
  box.appendChild(wifiBtn);
  if(!devs.length){
    const emp=document.createElement('div');emp.className='smeta';emp.style.padding='4px 8px';
    emp.textContent='Nenhum equipamento encontrado na rede do usu\u00e1rio';
    box.appendChild(emp);
    return;
  }
  devs.forEach(d=>{
    const row=document.createElement('div');
    row.className='sit';
    row.title=(d.hostname||d.ip)+' ('+d.ip+(d.vendor?' | '+d.vendor:'')+(d.mac?' | '+d.mac:'')+') - clique para auditar';
    const ic=document.createElement('span');
    ic.innerHTML=netIcon(d.type);ic.style.flex='0 0 15px';ic.style.fontSize='11px';
    const sp=document.createElement('span');
    sp.textContent=d.hostname||d.ip;
    sp.onclick=()=>inspectDevice(d.ip);
    const ed=document.createElement('button');
    ed.className='sdel';ed.type='button';ed.title='Editar IP / faixa de portas / credenciais';ed.innerHTML='&#9881;';
    ed.onclick=(ev)=>{ev.stopPropagation();openManualDeviceModal(d)};
    const del=document.createElement('button');
    del.className='sdel danger';del.type='button';del.title='Remover dispositivo';del.innerHTML='&#128465;';
    del.onclick=(ev)=>{ev.stopPropagation();removeNetDevice(d.ip)};
    row.appendChild(ic);row.appendChild(sp);row.appendChild(ed);row.appendChild(del);
    box.appendChild(row);
  });
}
async function saveNetworkDrive(){
  saveLocalTree();
  if(!drv.connected)return;
  try{
    await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save_network',client_id:CID,network:netData})});
  }catch(e){}
}
let netCtx=null,netStop=false;
async function loadNetContext(force){
  if(netCtx&&!force)return netCtx;
  try{
    const r=await qFetch('/api/net/context');
    const j=await safeJson(r);
    if(j&&j.ok)netCtx=j;
  }catch(e){}
  return netCtx;
}
function renderNetCtx(){
  const box=$('netCtxBox');if(!box)return;
  if(!netCtx){
    box.innerHTML='<div class="pcard"><b>Rede do seu acesso</b><span>N&atilde;o foi poss&iacute;vel identificar agora. O scanner usa a faixa alcan&ccedil;avel pelo ESP32.</span></div>';
    return;
  }
  const same=!!netCtx.same_network;
  const isV6=String(netCtx.client_ip||'').indexOf(':')>=0;
  const confirmed=netCtx.same_wan||netCtx.same_ipv6_prefix||(netCtx.client_subnet&&netCtx.client_subnet===netCtx.esp_subnet);
  let col,badge;
  if(same){col='#16a34a';badge='Mesma rede';}
  else if(!netCtx.client_ip){col='#6b7280';badge='N&atilde;o identificado';}
  else if(netCtx.client_private){col='#d97706';badge='Outra rede local';}
  else if(isV6&&!confirmed){col='#6b7280';badge='N&atilde;o confirmado (IPv6)';}
  else {col='#dc2626';badge='Acesso remoto';}
  const cli=netCtx.client_subnet?(netCtx.client_subnet+'.x'):(netCtx.client_ip||'--');
  let h='<div class="pcard" style="border-left:3px solid '+col+'"><b>Rede do seu acesso &middot; '+badge+'</b><span>'+esc(netCtx.note||'')+'</span></div>';
  h+='<div class="frow"><div class="fl"><b>Voc&ecirc; est&aacute; em</b><span>IP '+esc(netCtx.client_ip||'nao identificado')+(netCtx.same_wan?' &middot; mesmo IP p&uacute;blico do roteador':'')+'</span></div><div class="fc"><b>'+esc(cli)+'</b></div></div>';
  h+='<div class="frow"><div class="fl"><b>Scanner cobre</b><span>ESP32 em '+esc(netCtx.esp_ip||'-')+' &middot; gateway '+esc(netCtx.gateway||'-')+' &middot; Wi-Fi '+esc(netCtx.ssid||'-')+'</span></div><div class="fc"><b>'+(netCtx.esp_subnet?esc(netCtx.esp_subnet)+'.x':'--')+'</b></div></div>';
  if(isV6&&!confirmed){
    h+='<div class="pcard"><b>Por que n&atilde;o confirmo automaticamente</b><span>Seu navegador chega pelo IPv6 p&uacute;blico da operadora e este ESP32 s&oacute; reporta o IPv4 p&uacute;blico do roteador, ent&atilde;o a compara&ccedil;&atilde;o direta n&atilde;o fecha. Na pr&aacute;tica, a varredura cobre <b>'+esc(netCtx.esp_subnet||'')+'.x</b>, que &eacute; a rede onde este ESP32 est&aacute; &mdash; a sua rede local.</span></div>';
  }
  box.innerHTML=h;
}
function syncScannerUi(){
  const t=$('netToggleBtn');
  if(t)t.textContent=netData.consent?'Ativado':'Desativado';
  const s=$('netStopBtn');if(s)s.disabled=!netScanning;
  const b=$('netConsentBtn');
  if(b){b.disabled=netScanning;b.textContent=netScanning?'Varredura em andamento...':'Iniciar varredura';}
  const d=$('netDepth');
  if(d){d.value=netData.depth||'full';if(netScanning)d.disabled=true;else d.disabled=false;}
  const sub=$('netSubnets');if(sub)sub.disabled=!!netScanning;
}
function readSubnets(){
  const raw=($('netSubnets')?$('netSubnets').value:'').split(/[,;\s]+/).map(s=>s.trim()).filter(Boolean);
  return raw.length?raw:netAutoSubnets();
}
async function openNetDiscovery(){
  if(netScanning){toast('Varredura j\u00e1 em andamento...');return}
  gMsg('netScanProg','',false);
  openPanel('pNetConsent');
  renderNetCtx();syncScannerUi();
  await loadNetContext(true);
  renderNetCtx();
  const subEl=$('netSubnets');
  if(subEl&&!subEl.dataset.inited){
    const auto=(netData.subnets&&netData.subnets.length)?netData.subnets:netAutoSubnets();
    subEl.value=auto.join(', ');
    subEl.dataset.inited='1';
  }
  syncScannerUi();
}
async function toggleScanner(){
  netData.consent=!netData.consent;
  await saveNetworkDrive();syncScannerUi();
  toast(netData.consent?'Scanner autom\u00e1tico ativado':'Scanner autom\u00e1tico desativado');
  if(netData.consent){netData.subnets=readSubnets();runNetworkDiscovery();}
}
async function startScanner(){
  netData.consent=true;
  netData.subnets=readSubnets();
  netData.depth=($('netDepth')?$('netDepth').value:'full');
  await saveNetworkDrive();
  runNetworkDiscovery();
}
function stopScanner(){
  if(!netScanning){toast('Nenhuma varredura em andamento');return}
  netStop=true;
  gMsg('netScanProg','Parando ap\u00f3s o bloco atual...',true);
}
async function runDlnaOnly(){
  if(netScanning){toast('Aguarde a varredura atual');return}
  netScanning=true;renderNetwork();syncScannerUi();
  toast('Buscando dispositivos DLNA / UPnP (TVs, roteadores, m\u00eddia)...');
  try{
    const r=await qFetch('/api/net/dlna',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true})});
    const j=await safeJson(r);
    if(j.ok&&Array.isArray(j.devices)){
      const byIp=new Map((netData.devices||[]).map(d=>[d.ip,d]));
      j.devices.forEach(d=>{
        const prev=byIp.get(d.ip)||{};
        const hn=(d.hostname&&d.hostname!==d.ip)?d.hostname:(prev.hostname||d.ip);
        byIp.set(d.ip,Object.assign({},prev,d,{hostname:hn,dlna:true,online:true,last_seen:new Date().toISOString()}));
      });
      netData.devices=Array.from(byIp.values());
      await saveNetworkDrive();renderNetwork();
      const msg='DLNA/UPnP: '+j.devices.length+' dispositivo(s) Plug-and-Play encontrado(s).';
      gMsg('netScanProg',msg,true);toast(msg);
    }else toast('DLNA: '+(j.error||'nenhum dispositivo respondeu'));
  }catch(e){toast('Falha DLNA: '+e)}
  netScanning=false;renderNetwork();syncScannerUi();
}
function netAutoSubnets(){
  const out=[];
  if(netCtx){
    if(netCtx.same_network&&netCtx.client_subnet)out.push(netCtx.client_subnet);
    if(netCtx.esp_subnet)out.push(netCtx.esp_subnet);
  }
  if(!out.length){
    const p=String(st.ip||'').split('.');
    if(p.length===4)out.push(p[0]+'.'+p[1]+'.'+p[2]);
  }
  return Array.from(new Set(out)).slice(0,3);
}
let autoDiscoverAt=0;
async function autoDiscover(force){
  if(netScanning)return;
  if(!force&&(Date.now()-autoDiscoverAt)<1800000)return;
  if(!force&&netData.consent===false)return;
  autoDiscoverAt=Date.now();
  await loadNetContext(false);
  const auto=netAutoSubnets();
  if(auto.length&&(!netData.subnets||!netData.subnets.length)){
    netData.subnets=auto;
    if($('netSubnets')){$('netSubnets').value=auto.join(', ');$('netSubnets').dataset.inited='1'}
  }
  await runNetworkDiscovery(true);
}
async function runNetworkDiscovery(silent){
  if(netScanning)return;
  netScanning=true;netStop=false;renderNetwork();syncScannerUi();
  if(!silent&&$('netConsentBtn'))$('netConsentBtn').disabled=true;
  const subs=readSubnets();
  const depth=(!silent&&$('netDepth')?$('netDepth').value:(netData.depth||'full'));
  netData.subnets=subs;netData.depth=depth;
  const byIp=new Map((netData.devices||[]).map(d=>[d.ip,d]));
  let foundNow=0;
  try{
    {
      if(!silent)gMsg('netScanProg','Buscando dispositivos Plug-and-Play DLNA / UPnP (SSDP)...',true);
      const dr=await qFetch('/api/net/dlna',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true})});
      const dj=await safeJson(dr);
      if(dj.ok&&Array.isArray(dj.devices)){
        dj.devices.forEach(d=>{
          const prev=byIp.get(d.ip)||{};
          const hn=(d.hostname&&d.hostname!==d.ip)?d.hostname:(prev.hostname||d.ip);
          byIp.set(d.ip,Object.assign({},prev,d,{hostname:hn,dlna:true,online:true,last_seen:new Date().toISOString()}));
          foundNow++;
        });
        netData.devices=Array.from(byIp.values());renderNetwork();
      }
    }
    const step=depth==='quick'?253:24;
    for(const sub of subs){
      if(netStop)break;
      const label=sub?(sub+'.x'):'rede local';
      for(let s=1;s<=254;s+=step){
        if(netStop)break;
        while(silent&&busy)await new Promise(res=>setTimeout(res,700));
        if(silent)await new Promise(res=>setTimeout(res,140));
        const e=Math.min(254,s+step-1);
        if(!silent)gMsg('netScanProg','Escaneando '+label+' (.'+s+' a .'+e+') | '+byIp.size+' catalogado(s)...',true);
        const r=await qFetch('/api/net/discover',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,start:s,end:e,subnet:sub})});
        const j=await safeJson(r);
        if(j.ok&&Array.isArray(j.devices)){
          j.devices.forEach(d=>{
            const prev=byIp.get(d.ip)||{};
            const hn=(prev.hostname&&prev.hostname!==prev.ip)?prev.hostname:(d.hostname||d.ip);
            byIp.set(d.ip,Object.assign({},prev,d,{hostname:hn,online:true,last_seen:new Date().toISOString()}));
            foundNow++;
          });
          netData.devices=Array.from(byIp.values());
          renderNetwork();
        }
      }
    }
    netData.devices=Array.from(byIp.values()).sort((a,b)=>{
      const pa=String(a.ip||'').split('.').map(Number),pb=String(b.ip||'').split('.').map(Number);
      return ((pa[2]||0)-(pb[2]||0))||((pa[3]||0)-(pb[3]||0));
    });
    netData.last_scan_at=new Date().toISOString();
    netData.last_scan_count=netData.devices.length;
    await saveNetworkDrive();
    renderNetwork();
    const fim=netStop?'Varredura interrompida.':'Conclu\u00eddo!';
    gMsg('netScanProg',fim+' '+netData.devices.length+' equipamento(s) na rede do usu\u00e1rio ('+subs.map(s=>s+'.x').join(', ')+'). Salvo no Google Drive.',true);
    toast(fim+' '+netData.devices.length+' equipamento(s)');
  }catch(err){
    gMsg('netScanProg','Falha durante a varredura: '+err,false);
  }
  netScanning=false;netStop=false;
  if($('netConsentBtn'))$('netConsentBtn').disabled=false;
  renderNetwork();syncScannerUi();
}
function openManualDeviceModal(dev){
  $('netAddTitle').textContent=dev?'Editar hardware ('+dev.ip+')':'Adicionar hardware manualmente';
  $('naIp').value=dev?(dev.ip||''):'';
  $('naHost').value=dev?(dev.hostname||''):'';
  $('naSnmp').value=dev?(dev.snmp_community||'public'):'public';
  if($('naRange'))$('naRange').value=dev?(dev.port_range||''):'';
  $('naUser').value=dev?(dev.user||''):'';
  $('naPass').value=dev?(dev.pass||''):'';
  openPanel('pNetAdd');
}
async function saveManualDevice(andInspect){
  const ip=$('naIp').value.trim();
  if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)){toast('Informe um IP local v\u00e1lido (ex: 192.168.0.1)');return}
  const hn=$('naHost').value.trim()||ip;
  const snmp=$('naSnmp').value.trim()||'public';
  const port_range=$('naRange')?$('naRange').value.trim():'';
  const user=$('naUser').value.trim();
  const pass=$('naPass').value;
  const devs=Array.isArray(netData.devices)?netData.devices.slice():[];
  const idx=devs.findIndex(x=>x.ip===ip);
  const obj=Object.assign({},idx>=0?devs[idx]:{},{ip,hostname:hn,snmp_community:snmp,port_range,user,pass,manual:true,online:true});
  if(idx>=0)devs[idx]=obj;else devs.push(obj);
  netData.devices=devs;
  await saveNetworkDrive();
  renderNetwork();closeModal();
  toast('Hardware salvo no Drive: '+hn);
  if(andInspect)inspectDevice(ip);
}
async function removeNetDevice(ip){
  if(!await qConfirm('Remover '+ip+' da lista de rede?','Remover',true))return;
  netData.devices=(netData.devices||[]).filter(d=>d.ip!==ip);
  await saveNetworkDrive();renderNetwork();toast('Dispositivo removido');
}
async function startAuditSession(){
  try{await qFetch('/api/clear',{method:'POST'})}catch(e){}
  curSessId=null;curSessTitle='';
  _arts.length=0;_curArt=null;closeCanvas();syncToolbar();
  $('msgs').innerHTML='';
  renderSessions();
}
function buildNetAuditCharts(merged,info){
  const tcp=(info.open_ports||[]).length,udp=(info.udp_ports||[]).length;
  const al=info.alerts||[];
  const alto=al.filter(a=>/^ALTO/i.test(a)).length;
  const med=al.filter(a=>/^M[E\u00c9]DIO/i.test(a)).length;
  const bx=al.length-alto-med;
  const name=merged.hostname||merged.ip;
  let out='\n\n```chart\n'+JSON.stringify({
    type:'bar',
    title:'Seguranca de Rede e Problemas - '+name,
    labels:['TCP abertas','UDP ativos','Alto','Medio','Baixo/Info'],
    values:[tcp,udp,alto,med,bx]
  })+'\n```';
  const w=info.windows;
  if(w&&w.agent_available&&w.perf){
    out+='\n\n```chart\n'+JSON.stringify({
      type:'bar',
      title:'Desempenho do Equipamento - '+name,
      labels:['CPU %','RAM %','Disco Max %','Updates Pend.'],
      values:[Number(w.perf.cpu_pct||0),Number(w.perf.ram_pct||0),Number(w.perf.disk_max_pct||0),Math.max(0,Number(w.pending_count||0))]
    })+'\n```';
  }
  return out;
}
async function inspectDevice(ip){
  if(busy){toast('Aguarde a resposta atual terminar');return}
  closeSide();closeModal();
  await startAuditSession();
  const dev=(netData.devices||[]).find(d=>d.ip===ip)||{ip,hostname:ip,snmp_community:'public'};
  const label=dev.hostname||dev.ip;
  let rStart=0,rEnd=0;
  const rm=String(dev.port_range||'').match(/^(\d+)\s*[-:]\s*(\d+)$/);
  if(rm){rStart=parseInt(rm[1],10);rEnd=parseInt(rm[2],10);}
  const t=add('bot typing','Nova sess\u00e3o criada! Auditando profundamente '+label+' ('+ip+'): 54 portas TCP, UDP, SNMP, Windows Update/desempenho e seguran\u00e7a...');
  busy=true;$('btn').disabled=true;
  try{
    const r=await qFetch('/api/net/inspect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      ip:ip,snmp_community:dev.snmp_community||'public',user:dev.user||'',pass:dev.pass||'',range_start:rStart,range_end:rEnd
    })});
    const info=await safeJson(r);
    if(!info.ok){
      t.remove();add('err','Falha ao inspecionar '+ip+': '+(info.error||'erro'));
      busy=false;$('btn').disabled=false;return;
    }
    const devs=Array.isArray(netData.devices)?netData.devices.slice():[];
    const idx=devs.findIndex(x=>x.ip===ip);
    const merged=Object.assign({},dev,{
      hostname:(dev.hostname&&dev.hostname!==dev.ip)?dev.hostname:(info.hostname||ip),
      mac:info.mac||dev.mac||'',
      vendor:info.vendor||dev.vendor||'',
      type:info.type||dev.type||'device',
      online:!!info.online,
      last_audit:info,
      last_seen:new Date().toISOString()
    });
    if(idx>=0)devs[idx]=merged;else devs.push(merged);
    netData.devices=devs;
    saveNetworkDrive();renderNetwork();
    if(info.auth_required&&!dev.user){
      toast(merged.hostname+' solicita login/senha (clique na engrenagem para salvar no Drive)');
    }
    t.textContent='Coleta conclu\u00edda! Gerando relat\u00f3rio com gr\u00e1ficos, desempenho, Windows Update e seguran\u00e7a...';
    const fullContext={device:merged,audit:info};
    const auditPrompt='Elabore um RELAT\u00d3RIO T\u00c9CNICO DE AUDITORIA DE REDE, DESEMPENHO E SEGURAN\u00c7A (defensivo, profundo e em portugu\u00eas UTF-8 impec\u00e1vel) para o hardware @'+netSlug(merged)+' ('+merged.ip+'). Inclua obrigatoriamente:\n1. Identifica\u00e7\u00e3o e Apresenta\u00e7\u00e3o de Desempenho do Equipamento (Hostname, IP, MAC, Fabricante, Tipo, tempo de varredura scan_ms, SNMP sysUpTime; se audit.windows.agent_available=true informe OS/build, uptime_hours, CPU %, RAM usada/total e uso de discos).\n2. Status do Windows Update (se is_windows=true ou audit.windows existir: informe claramente se est\u00e1 100% atualizado ou liste TODOS os updates pendentes com KB, t\u00edtulo, severidade e rein\u00edcio; se agent_available=false, explique como ativar ferramentas/win-update-agent.ps1 na porta 8768).\n3. Gr\u00e1ficos obrigat\u00f3rios usando blocos ```chart com JSON {"type":"bar"|"doughnut","title":"...","labels":[...],"values":[...]} (um gr\u00e1fico de Seguran\u00e7a/Portas/Alertas e um de Desempenho se houver m\u00e9tricas).\n4. Tabela Markdown de TODAS as portas abertas TCP/UDP, servi\u00e7os expostos, cabe\u00e7alhos HTTP e Problemas Consultados.\n5. Plano pr\u00e1tico de corre\u00e7\u00e3o e seguran\u00e7a de rede (ALTO/M\u00c9DIO/BAIXO).\nDados reais coletados pelo ESP32-S3:\n'+JSON.stringify(fullContext);
    const payload=JSON.stringify({
      message:auditPrompt,
      model:prefs.selected_model||st.selected_model||'',
      client_id:CID,
      system_prompt:buildClientPrompt()
    });
    let cr=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});
    if(cr.status===502||cr.status===504){
      await new Promise(res=>setTimeout(res,1200));
      cr=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});
    }
    const cj=await safeJson(cr);t.remove();
    if(cj.ok){
      lastBotReply=cj.reply||'';
      if(!/```chart\b/i.test(lastBotReply))lastBotReply+=buildNetAuditCharts(merged,info);
      add('bot',lastBotReply);
      saveTurnToSession('Auditoria @'+netSlug(merged)+' ('+ip+')',lastBotReply,cj.model||'');
    }else{
      const localMd='### Auditoria local de '+esc(merged.hostname)+' ('+ip+')'+buildNetAuditCharts(merged,info)+'\n```json:'+netSlug(merged)+'_audit.json\n'+JSON.stringify(info,null,2)+'\n```';
      add('bot',localMd);
      saveTurnToSession('Auditoria @'+netSlug(merged)+' ('+ip+')',localMd,'local');
    }
  }catch(e){t.remove();add('err','Falha na auditoria de '+ip+': '+e)}
  busy=false;$('btn').disabled=false;loadStatus();
}
let lastWifiDiag=null;
function openWifiDiag(){
  openPanel('pWifiDiag');
  if(!lastWifiDiag)runWifiDiag(false);
}
function pcNetInfo(){
  const c=navigator.connection||navigator.mozConnection||navigator.webkitConnection||null;
  const out={online:navigator.onLine,effectiveType:'',downlinkMbps:null,rttMs:null,saveData:false,type:''};
  if(c){
    out.effectiveType=c.effectiveType||'';
    out.type=c.type||'';
    if(typeof c.downlink==='number')out.downlinkMbps=c.downlink;
    if(typeof c.rtt==='number')out.rttMs=c.rtt;
    out.saveData=!!c.saveData;
  }
  return out;
}
function pcNetQuality(p){
  if(!p.online)return 'Offline';
  const t=String(p.effectiveType||'');
  if(t==='4g')return 'Boa (equivale a 4G/Wi-Fi rapido)';
  if(t==='3g')return 'Regular (equivale a 3G)';
  if(t==='2g')return 'Ruim (equivale a 2G)';
  if(t==='slow-2g')return 'Muito ruim';
  return 'Nao informado pelo navegador';
}
function renderPcNet(){
  const p=pcNetInfo();
  let h='<div class="pcard"><b>Conexao deste computador (navegador)</b><span>Medida pelo proprio navegador onde voce esta logado, sem depender da placa do ESP32.</span></div>';
  h+='<div class="frow"><div class="fl"><b>Status</b><span>'+pcNetQuality(p)+'</span></div><div class="fc"><b>'+(p.online?'Online':'Offline')+'</b></div></div>';
  h+='<div class="frow"><div class="fl"><b>Tipo efetivo / latencia</b><span>'+(p.effectiveType||'nao informado')+(p.type?' | interface: '+esc(p.type):'')+'</span></div><div class="fc"><b>'+(p.rttMs!==null?p.rttMs+' ms':'--')+'</b></div></div>';
  h+='<div class="frow"><div class="fl"><b>Velocidade estimada</b><span>'+(p.downlinkMbps!==null?p.downlinkMbps+' Mbps (estimativa do navegador)':'nao informada')+'</span></div><div class="fc"><b>'+(p.saveData?'Economia de dados ON':'')+'</b></div></div>';
  return h;
}
async function runWifiDiag(force){
  const box=$('wifiDiagBody');if(!box)return;
  box.innerHTML='<p class="hint"><span class="spin"></span>Medindo canais 1 a 13 (2,4 GHz), potencia (RSSI), criptografia (WPA2/WPA3) e todos os SSIDs ao alcance...</p>';
  try{
    const r=await qFetch('/api/wifi/diag?refresh='+(force?'1':'0'));
    const j=await safeJson(r);
    if(!j.ok){
      box.innerHTML=renderPcNet()+'<div class="pcard"><b>Falha no diagnostico do espectro</b><span>'+esc(j.error||'erro ao escanear')+'</span></div>';
      return;
    }
    lastWifiDiag=j;
    const own=j.own||{},cnt=j.counts||{},loads=Array.isArray(j.channel_load)?j.channel_load:[],aps=Array.isArray(j.aps)?j.aps:[],al=Array.isArray(j.alerts)?j.alerts:[];
    const groups=Array.isArray(j.ssid_groups)?j.ssid_groups:[];
    const maxSc=Math.max(1,...loads.map(x=>Number(x.score||0)));
    let h=renderPcNet();
    h+='<div class="grp" style="margin:10px 0">';
    h+='<div class="frow"><div class="fl"><b>Sua rede (medida pela antena do ESP32): '+esc(own.ssid||st.ssid||'-')+'</b><span>BSSID '+esc(own.bssid||'-')+' | Canal '+(own.channel||'-')+' | Criptografia <b>'+esc(own.enc||'-')+'</b> | ~'+(own.distance_m||1)+' m</span></div><div class="fc"><b>'+(own.rssi||0)+' dBm ('+(own.quality||0)+'% - '+esc(own.quality_label||'')+')</b></div></div>';
    h+='<div class="frow"><div class="fl"><b>Nota de saude &amp; seguranca Wi-Fi</b><span>'+esc(j.recommended_reason||'')+'</span></div><div class="fc"><b>'+(j.score!==undefined?j.score:100)+'/100 | Canal ideal: '+(j.recommended_channel||'-')+'</b></div></div>';
    h+='<div class="frow"><div class="fl"><b>Ambiente 2,4 GHz ('+(j.aps_total||aps.length)+' redes detectadas)</b><span>WPA3: '+(cnt.wpa3||0)+' | WPA2: '+(cnt.wpa2||0)+' | Abertas: '+(cnt.open||0)+' | Ocultas: '+(cnt.hidden||0)+'</span></div><div class="fc"><span class="sub">'+(j.scan_ms||0)+' ms</span></div></div>';
    h+='</div>';
    if(al.length){
      al.forEach(a=>{
        const col=a.level==='ALTO'?'#dc2626':(a.level==='MEDIO'?'#d97706':'#2563eb');
        h+='<div class="pcard" style="border-left:3px solid '+col+'"><b>['+esc(a.level||'INFO')+']</b><span>'+esc(a.text||'')+'</span></div>';
      });
    }
    if(loads.length){
      h+='<div class="pcard"><b>Ocupacao por canal (1 a 13)</b><div style="display:grid;grid-template-columns:repeat(13,1fr);gap:4px;align-items:end;height:78px;margin-top:8px">';
      loads.forEach(c=>{
        const pct=Math.max(8,Math.round((Number(c.score||0)/maxSc)*100));
        const bg=c.own?'var(--ac)':(c.recommended?'var(--ac2)':'var(--mut)');
        const tip='Canal '+c.ch+': '+c.aps+' AP(s), carga '+c.score+(c.own?' (atual)':'')+(c.recommended?' (recomendado)':'');
        h+='<div data-tip="'+esc(tip)+'" style="display:flex;flex-direction:column;align-items:center;gap:3px;height:100%;justify-content:flex-end"><div style="width:100%;height:'+pct+'%;background:'+bg+';border-radius:4px 4px 0 0;opacity:'+(c.own||c.recommended?'1':'.55')+'"></div><span style="font-size:10px;font-weight:'+(c.own||c.recommended?'700':'400')+'">'+c.ch+'</span></div>';
      });
      h+='</div></div>';
    }
    if(groups.length){
      h+='<div class="pcard"><b>SSIDs ao alcance ('+groups.length+')</b><span>Todos os SSIDs vistos, inclusive os que nao estao configurados neste computador. "BSSIDs" maior que 1 indica mesh, repetidor ou varios pontos do mesmo nome.</span></div>';
      h+='<div class="twrap" style="max-height:200px;overflow:auto"><table><thead><tr><th>SSID</th><th>BSSIDs</th><th>Canais</th><th>Melhor sinal</th><th>Seguranca</th></tr></thead><tbody>';
      groups.forEach(g=>{
        h+='<tr'+(g.own?' style="font-weight:700"':'')+'><td>'+esc(g.ssid)+(g.own?' (sua rede)':'')+'</td><td>'+g.bssids+(g.mesh_like?' (mesh/roaming)':'')+'</td><td>'+g.channels+'</td><td>'+g.best_rssi+' dBm</td><td>'+esc(g.enc)+'</td></tr>';
      });
      h+='</tbody></table></div>';
    }
    if(aps.length){
      h+='<div class="pcard" style="margin-top:10px"><b>APs medidos ('+aps.length+')</b><span>Sinal, canal, criptografia e tecnologias provaveis deduzidas do beacon.</span></div>';
      h+='<div class="twrap" style="max-height:260px;overflow:auto"><table><thead><tr><th>SSID</th><th>Canal</th><th>Sinal</th><th>Seguranca</th><th>Tecnologias provaveis</th></tr></thead><tbody>';
      aps.forEach(a=>{
        const tech=Array.isArray(a.tech)?a.tech.join('; '):'';
        h+='<tr'+(a.own?' style="font-weight:700"':'')+'><td>'+esc(a.ssid)+(a.own?' (sua rede)':'')+'<br><span style="font-family:monospace;font-size:10px;opacity:.7">'+esc(a.bssid)+'</span></td><td>'+a.ch+'</td><td>'+a.rssi+' dBm ('+a.quality+'%)</td><td>'+esc(a.enc)+'</td><td style="font-size:11px">'+esc(tech)+'</td></tr>';
      });
      h+='</tbody></table></div>';
    }
    box.innerHTML=h;
  }catch(e){
    box.innerHTML='<div class="pcard"><b>Erro</b><span>'+esc(String(e))+'</span></div>';
  }
}
async function analyzeWifiWithAI(){
  if(busy){toast('Aguarde a resposta atual terminar');return}
  if(!lastWifiDiag){await runWifiDiag(false);if(!lastWifiDiag)return;}
  closeModal();
  const pc=pcNetInfo();
  const aps=Array.isArray(lastWifiDiag.aps)?lastWifiDiag.aps:[];
  const groups=Array.isArray(lastWifiDiag.ssid_groups)?lastWifiDiag.ssid_groups:[];
  const resumo=aps.map(a=>({
    ssid:a.ssid,bssid:a.bssid,rssi:a.rssi,sinal_pct:a.quality,canal:a.ch,criptografia:a.enc,
    oculta:!!a.hidden,distancia_m:a.distance_m,mesmo_ssid_em_bssids:a.same_ssid_bssids,
    tecnologias:Array.isArray(a.tech)?a.tech:[]
  }));
  const prompt='Elabore um RELATORIO DEFENSIVO DE DIAGNOSTICO E HARDENING WI-FI (Master Rules 9.6, portugues UTF-8 impecavel) usando TODAS as medicoes reais abaixo.\n'
    +'Contexto importante: o espectro 2,4 GHz foi medido pela antena do ESP32-S3 que esta na rede do usuario; a conexao do computador foi medida pelo navegador. Deixe essa diferenca explicita.\n'
    +'1. Conexao deste computador (navegador): status, tipo efetivo, latencia e velocidade estimada.\n'
    +'2. Rede em uso: potencia (RSSI), qualidade, distancia estimada, criptografia atual e nota de saude.\n'
    +'3. Analise de TODOS os '+resumo.length+' SSIDs medidos (inclusive os que NAO estao configurados neste computador), um por um, com: nome, sinal em dBm e %, canal, criptografia, e quais tecnologias adicionais o beacon sugere (WPA3/PMF 802.11w, roaming rapido 802.11r/k/v, mesh/repetidor quando o mesmo SSID aparece em varios BSSIDs, band steering quando aparece em canais diferentes, Wi-Fi 6/AX quando aplicavel, canais fora de 1/6/11).\n'
    +'4. Interferencia e sobreposicao de canais 1-13 e o canal exato a fixar no roteador do usuario.\n'
    +'5. Riscos por SSID (aberta, WEP, WPA legado, WPS, PMF desligado) e o que fazer, sem qualquer instrucao ofensiva.\n'
    +'6. Recomendacoes praticas de seguranca e desempenho para o roteador do usuario (WPA2/WPA3 misto, PMF, desativar WPS, largura 20 MHz em 2,4 GHz, rede de visitantes isolada, DNS seguro, firmware atualizado).\n'
    +'Dados reais medidos:\n'+JSON.stringify({
      conexao_computador:pc,
      rede_em_uso:lastWifiDiag.own,
      nota_saude:lastWifiDiag.score,
      canal_recomendado:lastWifiDiag.recommended_channel,
      motivo:lastWifiDiag.recommended_reason,
      contagens:lastWifiDiag.counts,
      carga_por_canal:lastWifiDiag.channel_load,
      alertas:lastWifiDiag.alerts,
      ssids_agrupados:groups,
      aps:resumo
    });
  add('user','Diagnostico Wi-Fi da minha rede ('+(lastWifiDiag.own&&lastWifiDiag.own.ssid||'2,4 GHz')+') - '+resumo.length+' SSIDs analisados');
  const t=add('bot typing','Analisando os '+resumo.length+' SSIDs, canais e tecnologias de cada rede...');
  busy=true;$('btn').disabled=true;
  try{
    const payload=JSON.stringify({message:prompt,model:prefs.selected_model||st.selected_model||'',client_id:CID,system_prompt:buildClientPrompt()});
    let r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});
    if(r.status===502||r.status===504){await new Promise(res=>setTimeout(res,1200));r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});}
    const j=await safeJson(r);t.remove();
    if(j.ok){
      lastBotReply=j.reply||'';
      add('bot',lastBotReply);
      saveTurnToSession('Diagnostico Wi-Fi',lastBotReply,j.model||'');
    }else add('err','Erro: '+(j.error||'falha ao consultar IA'));
  }catch(e){t.remove();add('err','Falha: '+e)}
  busy=false;$('btn').disabled=false;loadStatus();
}
function btPinOf(d){
  const p=d&&d.pin!==undefined&&d.pin!==null?String(d.pin).trim():'';
  return p;
}
function btPinLabel(d){
  const p=btPinOf(d);
  return p?('PIN '+p):'PIN automatico (enviado pelo dispositivo)';
}
function btList(){
  if(!netData.bluetooth)netData.bluetooth={devices:[]};
  if(!Array.isArray(netData.bluetooth.devices))netData.bluetooth.devices=[];
  return netData.bluetooth.devices;
}
function renderBluetooth(){
  const box=$('branchBt'),cnt=$('cntBt');
  const devs=btList();
  if(cnt)cnt.textContent=String(devs.length);
  if(!box)return;
  box.innerHTML='';
  const dBtn=document.createElement('button');
  dBtn.className='sadd';dBtn.type='button';
  dBtn.innerHTML='<span>&#128269; Discovery Bluetooth</span>';
  dBtn.onclick=discoverBluetooth;
  box.appendChild(dBtn);
  const aBtn=document.createElement('button');
  aBtn.className='sadd';aBtn.type='button';
  aBtn.innerHTML='<span>+ Parear manual</span>';
  aBtn.onclick=()=>openBtModal();
  box.appendChild(aBtn);
  const cBtn=document.createElement('button');
  cBtn.className='sadd';cBtn.type='button';
  cBtn.innerHTML='<span>&#128279; Autoconectar pareados</span>';
  cBtn.onclick=autoConnectBt;
  box.appendChild(cBtn);
  if(!devs.length){
    const emp=document.createElement('div');emp.className='smeta';emp.style.padding='4px 8px';
    emp.textContent='Nenhum pareado ainda';
    box.appendChild(emp);
    return;
  }
  devs.forEach(d=>{
    const row=document.createElement('div');
    row.className='sit';
    row.title=(d.name||d.id)+' | '+btPinLabel(d)+(d.battery!==undefined?' | Bateria: '+d.battery+'%':'')+(d.auto_connect?' | Autoconectar: ativo':'')+' - clique para analisar';
    const dot=document.createElement('span');
    dot.className='ndot'+(d.connected?'':' off');dot.style.flex='0 0 7px';
    const sp=document.createElement('span');
    sp.textContent=(d.name||d.id)+(d.battery!==undefined?' ('+d.battery+'%)':'');
    sp.onclick=()=>inspectBtDevice(d.id);
    const ed=document.createElement('button');
    ed.className='sdel';ed.type='button';ed.title='Editar equipamento / PIN';ed.innerHTML='&#9881;';
    ed.onclick=(ev)=>{ev.stopPropagation();openBtModal(d)};
    const del=document.createElement('button');
    del.className='sdel danger';del.type='button';del.title='Desparear / remover';del.innerHTML='&#128465;';
    del.onclick=(ev)=>{ev.stopPropagation();removeBtDevice(d.id)};
    row.appendChild(dot);row.appendChild(sp);row.appendChild(ed);row.appendChild(del);
    box.appendChild(row);
  });
}
function openBtModal(dev){
  $('btAddTitle').textContent=dev?'Editar Bluetooth ('+(dev.name||dev.id)+')':'Parear / Adicionar Bluetooth';
  $('btName').value=dev?(dev.name||''):'';
  $('btId').value=dev?(dev.id||''):'';
  $('btPin').value=(dev&&dev.pin)?dev.pin:'';
  $('btPin').placeholder='PIN enviado pelo dispositivo (ex.: 0000, 1234)';
  openPanel('pBtAdd');
}
async function saveManualBt(){
  const name=$('btName').value.trim();
  const id=$('btId').value.trim()||('bt-'+Date.now().toString(36));
  const pinRaw=($('btPin').value||'').trim();
  const pin=pinRaw?pinRaw:null;
  if(!name){toast('Informe o nome do equipamento Bluetooth');return}
  const devs=btList();
  const idx=devs.findIndex(x=>x.id===id);
  const obj=Object.assign({},idx>=0?devs[idx]:{},{id,name,pin,paired:true,connected:false,auto_connect:true,updated_at:new Date().toISOString()});
  if(idx>=0)devs[idx]=obj;else devs.push(obj);
  await saveNetworkDrive();renderBluetooth();closeModal();
  toast('Bluetooth salvo no Drive: '+name+' ('+(pin?'PIN '+pin:'PIN automatico')+')');
}
async function removeBtDevice(id){
  if(!await qConfirm('Remover este equipamento Bluetooth da lista?','Remover',true))return;
  netData.bluetooth.devices=btList().filter(d=>d.id!==id);
  await saveNetworkDrive();renderBluetooth();toast('Equipamento Bluetooth removido');
}
async function discoverBluetooth(){
  if(!navigator.bluetooth){
    toast('Navegador sem Web Bluetooth (use Chrome/Edge em HTTPS) - abrindo cadastro manual');
    openBtModal();return;
  }
  const typed=($('btPin')&&$('btPin').value||'').trim();
  toast('Abrindo discovery Bluetooth. Se o aparelho pedir PIN, use o PIN que ele mesmo exibe'+(typed?(' (informado: '+typed+')'):'')+'...');
  try{
    const device=await navigator.bluetooth.requestDevice({
      acceptAllDevices:true,
      optionalServices:['battery_service','device_information','generic_access','generic_attribute']
    });
    const prev=btList().find(x=>x.id===device.id)||{};
    const info={
      id:device.id||('bt-'+Date.now().toString(36)),
      name:device.name||prev.name||'Dispositivo Bluetooth',
      // PIN: prioriza o que o proprio dispositivo informou; o digitado e so fallback.
      pin:prev.pin||(typed?typed:null),
      paired:true,
      connected:false,
      auto_connect:true,
      manufacturer:'',
      model:'',
      firmware:'',
      updated_at:new Date().toISOString()
    };
    try{
      if(device.gatt){
        const srv=await device.gatt.connect();
        info.connected=true;
        try{
          const bs=await srv.getPrimaryService('battery_service');
          const bc=await bs.getCharacteristic('battery_level');
          const bv=await bc.readValue();
          info.battery=bv.getUint8(0);
        }catch(e){}
        try{
          const ds=await srv.getPrimaryService('device_information');
          const rd=async(u)=>{try{const c=await ds.getCharacteristic(u);const v=await c.readValue();return new TextDecoder().decode(v).trim();}catch(e){return ''}};
          info.manufacturer=await rd('manufacturer_name_string');
          info.model=await rd('model_number_string');
          info.firmware=await rd('firmware_revision_string');
        }catch(e){}
      }
    }catch(e){}
    const devs=btList();
    const idx=devs.findIndex(x=>x.id===info.id);
    if(idx>=0)devs[idx]=Object.assign({},devs[idx],info);else devs.push(info);
    await saveNetworkDrive();renderBluetooth();closeModal();
    toast('Pareado e salvo no Drive: '+info.name+(info.battery!==undefined?' ('+info.battery+'%)':''));
  }catch(e){
    if(e&&e.name==='NotFoundError')toast('Discovery Bluetooth cancelado');
    else toast('Bluetooth: '+(e&&e.message?e.message:e));
  }
}
async function autoConnectBt(){
  if(!navigator.bluetooth){
    toast('Navegador sem Web Bluetooth (use Chrome/Edge em HTTPS)');return;
  }
  if(typeof navigator.bluetooth.getDevices!=='function'){
    toast('Este navegador nao permite autoconectar sem novo pedido de permissao');return;
  }
  let granted=[];
  try{granted=await navigator.bluetooth.getDevices();}
  catch(e){toast('Falha ao listar dispositivos autorizados: '+(e&&e.message?e.message:e));return;}
  if(!granted.length){
    toast('Nenhum dispositivo autorizado neste navegador. Use Descobrir Bluetooth uma vez.');
    return;
  }
  const devs=btList();
  let okCount=0;
  for(const g of granted){
    const rec=devs.find(x=>x.id===g.id);
    if(rec&&rec.auto_connect===false)continue;
    let connected=false;
    try{
      if(g.gatt){
        const srv=await g.gatt.connect();
        connected=true;
        try{
          const bs=await srv.getPrimaryService('battery_service');
          const bc=await bs.getCharacteristic('battery_level');
          const bv=await bc.readValue();
          if(rec)rec.battery=bv.getUint8(0);
        }catch(e){}
      }
    }catch(e){}
    if(rec){
      rec.connected=connected;
      rec.auto_connect=true;
      rec.updated_at=new Date().toISOString();
    }else{
      devs.push({id:g.id,name:g.name||'Dispositivo Bluetooth',pin:null,paired:true,connected,auto_connect:true,updated_at:new Date().toISOString()});
    }
    if(connected)okCount++;
  }
  await saveNetworkDrive();renderBluetooth();
  toast('Autoconexao: '+okCount+' de '+granted.length+' dispositivo(s) conectado(s)');
}
async function inspectBtDevice(id){
  if(busy){toast('Aguarde a resposta atual terminar');return}
  closeSide();closeModal();
  const d=btList().find(x=>x.id===id);if(!d)return;
  await startAuditSession();
  const t=add('bot typing','Nova sess\u00e3o criada! Auditando equipamento Bluetooth '+(d.name||d.id)+' (desempenho, problemas e seguran\u00e7a)...');
  busy=true;$('btn').disabled=true;
  try{
    const pinTxt=d.pin?String(d.pin):'automatico (informado pelo equipamento)';
    const prompt='Elabore uma AUDITORIA DEFENSIVA DE EQUIPAMENTO BLUETOOTH em portugu\u00eas UTF-8 impec\u00e1vel para @'+netSlug({hostname:d.name,ip:d.id})+'. Inclua obrigatoriamente:\n1. Identifica\u00e7\u00e3o e Apresenta\u00e7\u00e3o de Desempenho (bateria, conectividade, lat\u00eancia/codec, firmware se dispon\u00edvel).\n2. Problemas Consultados e Seguran\u00e7a Bluetooth (risco de PIN '+pinTxt+', pareamento, exposi\u00e7\u00e3o BLE/Classic).\n3. Pelo menos 1 gr\u00e1fico em bloco ```chart com JSON {"type":"bar","title":"...","labels":[...],"values":[...]} resumindo os indicadores de seguran\u00e7a/desempenho.\n4. Plano pr\u00e1tico de prote\u00e7\u00e3o e atualiza\u00e7\u00e3o.\nDados do equipamento:\n'+JSON.stringify(d);
    const r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      message:prompt,model:prefs.selected_model||st.selected_model||'',client_id:CID,system_prompt:buildClientPrompt()
    })});
    const j=await safeJson(r);t.remove();
    if(j.ok){
      lastBotReply=j.reply||'';
      if(!/```chart\b/i.test(lastBotReply)){
        const weakPin=(!d.pin||d.pin==='1234'||d.pin==='0000')?1:0;
        lastBotReply+='\n\n```chart\n'+JSON.stringify({
          type:'bar',
          title:'Auditoria Bluetooth - '+(d.name||d.id),
          labels:['Conectado','Pareado','Bateria %','Alerta PIN'],
          values:[d.connected?100:0,d.paired?100:0,Number(d.battery||0),weakPin?100:0]
        })+'\n```';
      }
      add('bot',lastBotReply);
      saveTurnToSession('Auditoria Bluetooth '+(d.name||d.id),lastBotReply,j.model||'');
    }
    else add('err','Erro: '+(j.error||'falha'));
  }catch(e){t.remove();add('err','Falha: '+e)}
  busy=false;$('btn').disabled=false;
}
function injectNetworkMentions(text){
  const ms=String(text||'').match(/@([a-zA-Z0-9._-]+)/g);
  if(!ms||!(netData.devices||[]).length)return '';
  const hits=[];
  ms.forEach(tok=>{
    const key=tok.slice(1).toLowerCase();
    const d=(netData.devices||[]).find(x=>netSlug(x).toLowerCase()===key||String(x.hostname||'').toLowerCase()===key||x.ip===key);
    if(d&&!hits.some(h=>h.ip===d.ip))hits.push(d);
  });
  if(!hits.length)return '';
  const safe=hits.map(d=>({hostname:d.hostname,ip:d.ip,mac:d.mac||'',online:d.online,snmp:d.last_audit?d.last_audit.snmp:null,http:d.last_audit?d.last_audit.http:null,open_ports:d.last_audit?d.last_audit.open_ports:[],alerts:d.last_audit?d.last_audit.alerts:[]}));
  return ' Contexto de hardwares da rede local citados com @hostname: '+JSON.stringify(safe);
}
function updateAtMenu(){
  const q=$('q'),menu=$('atMenu');if(!q||!menu)return;
  const val=q.value.slice(0,q.selectionStart||q.value.length);
  const m=val.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
  const devs=Array.isArray(netData.devices)?netData.devices:[];
  if(!m||!devs.length){menu.classList.remove('on');return}
  const f=m[1].toLowerCase();
  const list=devs.filter(d=>!f||netSlug(d).toLowerCase().includes(f)||String(d.ip||'').includes(f)).slice(0,8);
  if(!list.length){menu.classList.remove('on');return}
  menu.innerHTML=list.map(d=>'<button type="button" class="atitem" onmousedown="event.preventDefault();pickAtHost(\''+esc(netSlug(d))+'\')"><span>@'+esc(netSlug(d))+'</span><small>'+esc(d.ip)+'</small></button>').join('');
  menu.classList.add('on');
}
function pickAtHost(slug){
  const q=$('q'),menu=$('atMenu');if(!q)return;
  const pos=q.selectionStart||q.value.length;
  const before=q.value.slice(0,pos).replace(/@([a-zA-Z0-9._-]*)$/,'@'+slug+' ');
  q.value=before+q.value.slice(pos);
  q.focus();q.selectionStart=q.selectionEnd=before.length;
  if(menu)menu.classList.remove('on');
}
async function openSession(sid){
  if(!sid)return;
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'load',client_id:CID,session_id:sid})});
    const j=await r.json();
    if(!j.ok||!j.session){toast('N\u00e3o foi poss\u00edvel abrir sess\u00e3o: '+(j.error||'erro'));return}
    await qFetch('/api/clear',{method:'POST'}).catch(()=>{});
    curSessId=j.session.id;curSessTitle=j.session.title||'Sess\u00e3o';
    $('msgs').innerHTML='';
    (j.session.messages||[]).forEach(m=>{
      add(m.role==='user'?'user':'bot',m.content||'');
    });
    if(!(j.session.messages||[]).length)add('bot','Sess\u00e3o vazia. Envie uma mensagem para continuar.');
    renderSessions();closeModal();
    toast('Sess\u00e3o aberta: '+curSessTitle);
  }catch(e){toast('Falha ao abrir sess\u00e3o: '+e)}
}
async function deleteSession(sid){
  if(!await qConfirm('Mover esta sess\u00e3o para a lixeira do Google Drive?','Mover para lixeira',true))return;
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',client_id:CID,session_id:sid})});
    const j=await r.json();
    if(j.ok){
      if(curSessId===sid){curSessId=null;curSessTitle='';}
      sessions=j.sessions||[];saveLocalTree();renderSessions();toast('Sess\u00e3o removida');
    }
  }catch(e){toast('Falha ao remover sess\u00e3o')}
}
async function saveTurnToSession(userMsg,botMsg,model){
  if(!drv.connected)return;
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      action:'append',client_id:CID,session_id:curSessId||'',user_message:userMsg,assistant_reply:botMsg,model:model||''
    })});
    const j=await r.json();
    if(j.ok&&j.session&&j.session.id){
      const isNew=!curSessId;
      curSessId=j.session.id;curSessTitle=j.session.title||curSessTitle;
      sessions=[j.session].concat(sessions.filter(x=>x.id!==j.session.id));
      saveLocalTree();renderSessions();
      if(isNew)toast('Sess\u00e3o criada no Drive: '+curSessTitle);
    }
  }catch(e){}
}
async function newChat(){
  closeSide();
  try{await qFetch('/api/clear',{method:'POST'})}catch(e){}
  curSessId=null;curSessTitle='';
  _arts.length=0;_curArt=null;closeCanvas();syncToolbar();
  $('msgs').innerHTML='<div class="msg bot">Nova conversa. A primeira mensagem cria automaticamente uma sess\u00e3o no seu Google Drive com o assunto para voc\u00ea retomar depois.</div>';
  $('search').value='';renderSessions();toast('Nova conversa iniciada');loadStatus();
}
async function safeJson(r){
  const txt=await r.text();
  try{return JSON.parse(txt)}
  catch(e){return{ok:false,error:'Servidor respondeu HTTP '+r.status+' (ESP32 reiniciando ou ocupado; tente novamente)'}}
}
let libFiles=[],libFolderUrl='';
function openDriveFolder(){
  const u=drv.folder_url||(drv.folder?'https://drive.google.com/drive/folders/'+drv.folder:'https://drive.google.com/');
  window.open(u,'_blank','noopener');
}
function openLibraryFolder(){
  window.open(libFolderUrl||drv.folder_url||'https://drive.google.com/','_blank','noopener');
}
function renderLibrary(){
  const el=$('bibList');if(!el)return;
  if(!libFiles.length){
    el.innerHTML='<p class="hint">Nenhum arquivo em <code>CanalQb_AI/biblioteca/</code> ainda. Clique em <b>Enviar arquivo</b> acima ou abra a pasta no Drive.</p>';
    return;
  }
  el.innerHTML='';
  libFiles.forEach(f=>{
    const d=document.createElement('div');d.className='frow';
    const sz=f.size?(Math.max(1,Math.round(f.size/1024))+' KB'):'';
    d.innerHTML='<div class="fl"><b>'+esc(f.name)+'</b><span>'+esc(f.mime||'')+(sz?' &middot; '+sz:'')+'</span></div>'
      +'<div class="fc">'
      +'<a class="act ghost" style="padding:5px 9px;font-size:11px;text-decoration:none" href="'+esc(f.url)+'" target="_blank" rel="noopener">Abrir</a>'
      +'<button class="act ghost danger" type="button" style="padding:5px 9px;font-size:11px" onclick="deleteLibFile(\''+esc(f.id)+'\')" data-tip="Excluir">&#128465;</button>'
      +'</div>';
    el.appendChild(d);
  });
}
async function loadLibrary(){
  if(!drv.connected)return;
  const el=$('bibList');if(el&&!libFiles.length)el.innerHTML='<p class="hint">Carregando biblioteca do Google Drive...</p>';
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_library',client_id:CID})});
    const j=await safeJson(r);
    if(j.ok){
      libFiles=Array.isArray(j.files)?j.files:[];
      if(j.folder_url)libFolderUrl=j.folder_url;
      renderLibrary();
    }else if(el)el.innerHTML='<p class="hint">Erro: '+esc(j.error||'falha')+'</p>';
  }catch(e){if(el)el.innerHTML='<p class="hint">Falha ao listar biblioteca</p>';}
}
function fmtBytes(n){
  const b=Number(n||0);
  if(b<1024)return b+' B';
  if(b<1048576)return Math.max(1,Math.round(b/1024))+' KB';
  return (b/1048576).toFixed(1)+' MB';
}
function libProgress(txt){
  const el=$('bibList');if(!el)return;
  el.innerHTML='<p class="hint"><span class="spin"></span>'+esc(txt)+'</p>';
}
async function handleLibUpload(inp){
  const f=inp&&inp.files&&inp.files[0];if(!f)return;
  inp.value='';
  if(!drv.connected){toast('Conecte o Google Drive primeiro');return}
  const mime=f.type||'application/octet-stream';
  libProgress('Enviando '+f.name+' ('+fmtBytes(f.size)+') para CanalQb_AI/biblioteca...');
  try{
    // Arquivos minusculos cabem no buffer JSON do ESP32 (base64).
    if(f.size>0&&f.size<=3000){
      const buf=new Uint8Array(await f.arrayBuffer());
      let bin='';for(let i=0;i<buf.length;i++)bin+=String.fromCharCode(buf[i]);
      const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'upload_library',client_id:CID,name:f.name,mime:mime,content_b64:btoa(bin)})});
      const j=await safeJson(r);
      if(!j.ok)throw new Error(j.error||'falha ao enviar');
      libFiles=Array.isArray(j.files)?j.files:[];if(j.folder_url)libFolderUrl=j.folder_url;
      renderLibrary();toast('Enviado para o Drive: '+f.name);return;
    }
    // Arquivos maiores (imagens, PDFs, binarios): upload resumable direto do
    // navegador para o Google Drive, sem passar o conteudo pelo ESP32.
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'init_upload_library',client_id:CID,name:f.name,mime:mime,size:f.size,origin:location.origin})});
    const j=await safeJson(r);
    if(!j.ok||!j.upload_url)throw new Error(j.error||'o Drive nao liberou a URL de upload');
    if(j.folder_url)libFolderUrl=j.folder_url;
    const up=await fetch(j.upload_url,{method:'PUT',headers:{'Content-Type':mime},body:f});
    if(!up.ok){
      const t=await up.text().catch(()=> '');
      throw new Error('Google Drive HTTP '+up.status+(t?' '+t.slice(0,140):''));
    }
    await loadLibrary();
    toast('Enviado para o Drive: '+f.name+' ('+fmtBytes(f.size)+')');
  }catch(e){
    renderLibrary();
    toast('Erro ao enviar '+f.name+': '+(e&&e.message?e.message:e));
  }
}
async function deleteLibFile(fid){
  if(!await qConfirm('Mover este arquivo para a lixeira do Google Drive?','Mover para lixeira',true))return;
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete_library',client_id:CID,file_id:fid})});
    const j=await safeJson(r);
    if(j.ok){libFiles=j.files||[];renderLibrary();toast('Arquivo removido');}
  }catch(e){toast('Falha ao remover')}
}
async function handleChatFile(inp){
  const f=inp&&inp.files&&inp.files[0];if(!f)return;
  inp.value='';
  closeModal();
  try{
    const txt=await f.text();
    const snip=txt.slice(0,1600);
    const q=$('q');
    q.value=(q.value?q.value+'\n\n':'')+'Arquivo anexado ('+f.name+'):\n```\n'+snip+'\n```';
    q.dispatchEvent(new Event('input'));q.focus();
    toast('Anexado ao prompt: '+f.name);
    if(drv.connected&&f.size<=5500){
      qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'upload_library',client_id:CID,name:f.name,mime:f.type||'text/plain',content:txt})}).catch(()=>{});
    }
  }catch(e){toast('N\u00e3o foi poss\u00edvel ler o arquivo como texto; abra a pasta no Drive')}
}
async function archiveAllSessions(){
  if(!drv.connected){toast('Conecte o Drive primeiro');return}
  if(!await qConfirm('Mover todas as sess\u00f5es para CanalQb_AI/sessoes/arquivados/?','Arquivar todas',false))return;
  toast('Arquivando sess\u00f5es...');
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'archive_all',client_id:CID})});
    const j=await safeJson(r);
    if(j.ok){sessions=[];curSessId=null;saveLocalTree();renderSessions();toast((j.moved||0)+' sess\u00e3o(\u00f5es) arquivada(s)');}
    else toast('Erro: '+(j.error||'falha'));
  }catch(e){toast('Falha: '+e)}
}
async function deleteAllSessions(){
  if(!drv.connected){toast('Conecte o Drive primeiro');return}
  if(!await qConfirm('Mover TODAS as sess\u00f5es para a lixeira do Google Drive?','Excluir todas',true))return;
  toast('Excluindo sess\u00f5es...');
  try{
    const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete_all',client_id:CID})});
    const j=await safeJson(r);
    if(j.ok){sessions=[];curSessId=null;saveLocalTree();renderSessions();toast((j.deleted||0)+' sess\u00e3o(\u00f5es) removida(s)');}
    else toast('Erro: '+(j.error||'falha'));
  }catch(e){toast('Falha: '+e)}
}
function exportAllData(){
  const dump={exported_at:new Date().toISOString(),account:drv.account||'',folder:drv.folder||'',prefs:collectPrefs(),sessions:sessions,projects:projects,library:libFiles};
  downloadBlob('canalqb_backup_'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(dump,null,2),'application/json;charset=utf-8');
}
async function send(ev){
  ev.preventDefault();
  const q=$('q');const text=q.value.trim();if(!text||busy)return;
  q.value='';q.style.height='auto';$('btn').disabled=true;busy=true;
  if(curSharedProjId){
    add('user','**Voc\u00ea ('+esc(drv.account||'')+')**\n'+text);
    try{
      const sr=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        action:'shared_project_send',client_id:CID,project_id:curSharedProjId,role:'user',content:text
      })});
      const sj=await safeJson(sr);
      if(sj.ok&&sj.message&&Number(sj.message.id||0)>curSharedLastId)curSharedLastId=Number(sj.message.id||0);
    }catch(e){}
    if(!$('sharedAiOn')||!$('sharedAiOn').checked){
      busy=false;$('btn').disabled=false;q.focus();return;
    }
  }else{
    add('user',text);
  }
  const t=add('bot typing','digitando...');
  const payload=JSON.stringify({
    message:text,
    model:prefs.selected_model||st.selected_model||'',
    client_id:CID,
    system_prompt:buildClientPrompt()+injectNetworkMentions(text)
  });
  try{
    let r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});
    if(r.status===502||r.status===504){
      t.textContent='reconectando ao agente...';
      await new Promise(res=>setTimeout(res,1200));
      r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});
    }
    const j=await safeJson(r);t.remove();
    if(j.ok){
      lastBotReply=j.reply||'';
      add('bot',lastBotReply||'(resposta vazia)');
      if(j.model)$('meta').textContent='\u00faltimo modelo: '+j.model;
      if(curSharedProjId){
        try{
          const ar=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
            action:'shared_project_send',client_id:CID,project_id:curSharedProjId,role:'assistant',content:lastBotReply,model:j.model||prefs.selected_model||''
          })});
          const aj=await safeJson(ar);
          if(aj.ok&&aj.message&&Number(aj.message.id||0)>curSharedLastId)curSharedLastId=Number(aj.message.id||0);
        }catch(e){}
      }else if(!$('pPersistMem')||$('pPersistMem').checked){
        saveTurnToSession(text,lastBotReply,j.model||prefs.selected_model||'');
      }
      if($('pAutoSpeak').checked&&lastBotReply)speakText(lastBotReply);
      if($('pNotif').checked&&document.hidden&&'Notification'in window&&Notification.permission==='granted'){
        new Notification('Intelig\u00eancia CanalQb',{body:(j.reply||'').slice(0,120)});
      }
    }else add('err','Erro: '+(j.error||'falha desconhecida'));
  }catch(e){t.remove();add('err','Falha ao falar com o ESP32: '+e)}
  busy=false;$('btn').disabled=false;q.focus();loadStatus();
}
$('q').addEventListener('keydown',function(e){
  const sendEnter=($('pEnter').value||'send')==='send';
  if(e.key==='Enter'){
    if(sendEnter&&!e.shiftKey){e.preventDefault();send(e)}
    else if(!sendEnter&&(e.ctrlKey||e.metaKey)){e.preventDefault();send(e)}
  }
});
$('q').addEventListener('input',function(){this.style.height='auto';this.style.height=Math.min(this.scrollHeight,140)+'px';updateAtMenu()});
$('q').addEventListener('blur',function(){setTimeout(()=>{const m=$('atMenu');if(m)m.classList.remove('on')},150)});
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'){if($('mask').classList.contains('on'))closeModal();if(gateOpen)closeGate();}
  if((e.ctrlKey||e.metaKey)&&e.key===','){e.preventDefault();openCfg('geral')}
});
window.addEventListener('message',function(ev){
  if(ev.origin!==location.origin)return;
  const d=ev.data||{};
  if(d.type!=='drive-oauth')return;
  if(oauthWin&&!oauthWin.closed){try{oauthWin.close()}catch(e){}}
  oauthWin=null;closeOverlay();
  if(d.ok)checkGate();
  else{toast('Autoriza\u00e7\u00e3o n\u00e3o conclu\u00edda: '+(d.err||'cancelado'));gMsg('gAuthMsg','Autoriza\u00e7\u00e3o n\u00e3o conclu\u00edda: '+(d.err||'cancelado'),false);}
});
async function boot(){
  // 1. Carrega o template principal imediatamente (0 ms), sem nunca bloquear o funcionamento do ESP32.
  try{
    gateOpen=false;
    $('gate').classList.add('hide');
    const cachedPrefs=loadLocalPrefs();
    if(cachedPrefs)fillPrefs(cachedPrefs);
    const cachedDrv=loadLocalDrive();
    if(cachedDrv){
      drv=cachedDrv;
      loadLocalTree();
      applyAdminUi();
      syncDriveBanner(false);
    }else{
      syncDriveBanner(true);
    }
    initAdSense();
    initTips();
    renderSessions();renderProjects();renderNetwork();renderBluetooth();
    syncToolbar();
    if(location.search.includes('cfg=1'))openCfg('geral');
  }catch(e){console.error('[boot-ui]',e)}
  // 2. Consulta status do ESP32 e verifica/renova o Google Drive em segundo plano sem travar a interface.
  loadStatus();
  checkGate();
  // Contexto de rede do usuario (IP de quem acessa) antes de qualquer varredura.
  loadNetContext(true).then(()=>renderNetwork()).catch(()=>{});
  setTimeout(()=>{if(!netScanning)autoDiscover()},6000);
}
boot();
setInterval(()=>{if(!busy&&!document.hidden)loadStatus()},12000);
// Mantem a conexao do Google Drive renovada enquanto o login do usuario estiver ativo (evita expiracao).
setInterval(()=>{keepDriveAlive()},600000);
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&drv.connected&&(Date.now()-lastDriveCheckAt)>180000)keepDriveAlive();
});
</script>
</body>
</html>
)HTML";
