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
.side{width:250px;flex:0 0 250px;background:var(--side);color:#e6edf9;display:flex;flex-direction:column;padding:12px 10px;gap:8px;overflow:hidden;transition:margin-left .18s;z-index:20}
.side.hide{margin-left:-250px}
.brand{display:flex;align-items:center;gap:9px;padding:2px 4px 6px;flex:0 0 auto}
.logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;color:#fff;flex:0 0 34px}
.brand b{font-size:14px;display:block;line-height:1.2}
.brand span{font-size:10px;color:#9fb0cc}
.new{border:1px solid #2b3f68;background:#1a2b4c;color:#fff;border-radius:10px;padding:9px 11px;font-size:12px;font-weight:600;cursor:pointer;text-align:left;display:flex;align-items:center;gap:8px;font-family:inherit;flex:0 0 auto}
.new:hover{background:#23375e}
.srch{border:1px solid #26385c;background:#16233f;color:#e6edf9;border-radius:9px;padding:8px 10px;font-size:12px;outline:none;width:100%;flex:0 0 auto}
.srch::placeholder{color:#7f92b2}
nav{display:flex;flex-direction:column;gap:2px;overflow-y:auto;flex:1;min-height:0;padding-top:2px;scrollbar-width:thin;scrollbar-color:#304772 transparent}
.it{display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:9px;font-size:13px;color:#c9d6ea;cursor:pointer;text-decoration:none;border:0;background:none;text-align:left;width:100%;font-family:inherit}
.it:hover{background:var(--side2);color:#fff}
.it.on{background:#24365c;color:#fff;font-weight:600}
.it .ic{width:17px;text-align:center;font-size:12px;opacity:.9}
.it .cnt{margin-left:auto;font-size:10px;background:#223458;color:#b8c7e0;padding:1px 6px;border-radius:999px;font-weight:600}
.it .chev{font-size:10px;opacity:.8;transition:transform .16s;margin-left:2px}
.it.exp .chev{transform:rotate(90deg)}
.sbranch{display:none;margin:2px 0 6px 14px;padding:2px 2px 2px 8px;border-left:1px solid #26385c;max-height:none;overflow:visible}
.sbranch.open{display:flex;flex-direction:column;gap:2px}
.sbranch-head{display:flex;flex-direction:column;gap:2px;flex:0 0 auto;position:sticky;top:0;z-index:2;background:var(--side);padding-bottom:2px}
.sbranch-list{display:flex;flex-direction:column;gap:2px;overflow-y:auto;max-height:138px;scrollbar-width:thin;scrollbar-color:#304772 transparent;padding-right:2px}
.sbranch-list.long{max-height:270px}
.sbranch-head>*,.sbranch-list>*{flex:0 0 auto}
.sbranch-list::-webkit-scrollbar{width:5px}
.sbranch-list::-webkit-scrollbar-thumb{background:#304772;border-radius:4px}
.sit{display:flex;align-items:center;gap:6px;height:32px;padding:0 8px;border-radius:7px;font-size:12px;color:#b8c7e0;cursor:pointer;border:0;background:none;text-align:left;width:100%;font-family:inherit;overflow:hidden}
.sit:hover{background:var(--side2);color:#fff}
.sit.on{background:#24365c;color:#fff;font-weight:600}
.sit span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.sit .sdel{border:0;background:none;color:#7f92b2;font-size:13px;cursor:pointer;padding:0 3px;line-height:1;opacity:0}
.sit .sdel.danger{color:#dc2626}
.danger{color:#dc2626}
.act.ghost.danger{color:#dc2626;border-color:#dc2626}
.sit:hover .sdel{opacity:1}
@media(hover:none),(max-width:760px){.sit .sdel{opacity:.85}.sit .sedit{opacity:.9}}
.sit .sdel:hover{color:#fca5a5}
.sit .sdel.danger:hover{color:#ef4444}
.sit .sedit{border:0;background:none;color:#93c5fd;font-size:13px;cursor:pointer;padding:0 3px;line-height:1;opacity:.65}
.sit:hover .sedit{opacity:1}
.sit .sedit:hover{color:#fff}
.sadd{display:flex;align-items:center;gap:6px;height:28px;padding:0 8px;border-radius:7px;font-size:11.5px;color:#93c5fd;cursor:pointer;border:0;background:none;text-align:left;width:100%;font-family:inherit}
.sadd:hover{background:var(--side2);color:#fff}
.sfoot{padding:8px 2px 0;border-top:1px solid #22314f;display:flex;flex-direction:column;gap:6px;flex:0 0 auto}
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
.qmod-wrap{margin-left:auto;position:relative;display:inline-flex;align-items:center}
.qmod{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:500;max-width:250px;cursor:pointer;transition:border-color .15s,background .15s,box-shadow .15s}
.qmod:hover{border-color:var(--ac);background:var(--bg)}
.qmod .qm-nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.qmod .qm-ar{font-size:9px;color:var(--mut);flex:none}
.qmod-pop{position:absolute;right:0;bottom:calc(100% + 8px);width:min(340px,92vw);background:var(--card);color:var(--txt);border:1px solid var(--line);border-radius:14px;box-shadow:0 14px 38px rgba(10,20,40,.22);padding:10px;display:none;flex-direction:column;gap:8px;z-index:60}
.qmod-pop.on{display:flex}
.qmod-filter{width:100%;border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:9px;padding:7px 10px;font-size:12px;outline:none}
.qmod-filter:focus{border-color:var(--ac)}
.qmod-list{max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:3px;padding-right:2px}
.qmod-it{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;border:1px solid transparent;background:transparent;color:var(--txt);border-radius:8px;padding:6px 9px;font-size:11.5px;cursor:pointer;transition:background .12s,border-color .12s}
.qmod-it:hover{background:var(--bg)}
.qmod-it.on{background:rgba(37,99,235,.08);border-color:rgba(37,99,235,.32);font-weight:600}
.qmod-it .qm-tag{font-size:10px;color:var(--mut);flex:none}
.qmod-it.on .qm-tag{color:var(--ac);font-weight:700}
.qmod-ft{display:flex;justify-content:flex-end;gap:6px;padding-top:6px;border-top:1px solid var(--line)}
.qmod-ft .act{padding:5px 12px;font-size:11.5px;border-radius:8px}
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
.trep-cards{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.trep-card{flex:1;min-width:110px;border:1px solid var(--line);border-radius:11px;padding:8px 10px;background:var(--bg)}
.trep-card b{display:block;font-size:18px;line-height:1.1}
.trep-card span{font-size:11px;color:var(--mut)}
.trep-tbl{width:100%;border-collapse:collapse;font-size:12px;background:var(--card)}
.trep-tbl th,.trep-tbl td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
.trep-tbl th{background:var(--bg);font-weight:700;white-space:nowrap}
.trep-tbl tr:last-child td{border-bottom:none}
.trep-badge{display:inline-block;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;border:1px solid var(--line);background:var(--bg)}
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
/* Biblioteca estilo Explorer */
.lib-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px}
.lib-sp{flex:1}
.lib-search{border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:8px;padding:6px 10px;font-size:12px;min-width:170px;outline:none}
.lib-search:focus{border-color:var(--ac)}
.lib-seg{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.lib-seg button{border:0;background:transparent;color:var(--mut);padding:5px 10px;cursor:pointer;font-size:12px}
.lib-seg button.on{background:rgba(37,99,235,.14);color:var(--txt);font-weight:600}
.lib-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.lib-chip{border:1px solid var(--line);background:transparent;color:var(--mut);border-radius:999px;padding:3px 10px;font-size:11.5px;cursor:pointer}
.lib-chip.on{background:var(--ac);border-color:var(--ac);color:#fff}
.lib-chip b{font-weight:600;margin-left:4px;opacity:.85}
.lib-tbl{border:1px solid var(--line);border-radius:10px;overflow:auto;max-height:48vh}
.lib-tbl table{width:100%;border-collapse:collapse;min-width:580px}
.lib-tbl thead th{position:sticky;top:0;background:var(--card);text-align:left;font-weight:600;font-size:11.5px;color:var(--mut);padding:8px 10px;border-bottom:1px solid var(--line);cursor:pointer;user-select:none;white-space:nowrap;z-index:2}
.lib-tbl thead th:hover{color:var(--txt)}
.lib-tbl thead th .ar{font-size:9px;margin-left:4px}
.lib-tbl tbody tr{cursor:default;border-bottom:1px solid var(--line)}
.lib-tbl tbody tr:last-child{border-bottom:0}
.lib-tbl tbody tr:hover{background:var(--bg)}
.lib-tbl tbody tr.sel{background:rgba(37,99,235,.12)}
.lib-tbl td{padding:6px 10px;vertical-align:middle;font-size:12.5px}
.lib-nm{display:flex;align-items:center;gap:10px;min-width:0}
.lib-nm .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:300px}
.lib-mut{color:var(--mut);white-space:nowrap;font-size:12px}
.lib-th{width:40px;height:40px;border-radius:8px;flex:none;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;background:var(--tc,#888);color:#fff;font-weight:700;font-size:10.5px;letter-spacing:.3px}
.lib-th img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:var(--bg)}
.lib-th .g{font-size:15px;line-height:1}
.lib-th .e{position:absolute;bottom:2px;right:3px;font-size:7.5px;opacity:.92}
.lib-badge{display:inline-block;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:600;color:#fff;background:var(--tc,#888);white-space:nowrap}
.lib-rowact{display:flex;gap:6px;justify-content:flex-end}
.lib-rowact .act{padding:4px 9px;font-size:11px;text-decoration:none;display:inline-block}
.lib-grid{display:none;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px;padding:10px;border:1px solid var(--line);border-radius:10px;max-height:48vh;overflow:auto}
.lib-grid .card{border:1px solid transparent;border-radius:10px;padding:8px;text-align:center;cursor:default}
.lib-grid .card:hover{background:var(--bg)}
.lib-grid .card.sel{background:rgba(37,99,235,.12);border-color:var(--ac)}
.lib-grid .lib-th{width:100%;height:92px;margin:0 0 7px;border-radius:8px}
.lib-grid .lib-th .g{font-size:28px}
.lib-grid .lib-th .e{font-size:9.5px}
.lib-grid .cn{font-size:12px;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.lib-grid .cm{font-size:10.5px;color:var(--mut);margin-top:2px}
.view-grid .lib-tbl{display:none}.view-grid .lib-grid{display:grid}
.lib-status{display:flex;justify-content:space-between;gap:12px;padding:8px 2px 2px;font-size:11.5px;color:var(--mut)}
#libPv{position:fixed;z-index:90;display:none;pointer-events:none;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 16px 42px rgba(10,20,40,.28);padding:8px;max-width:340px}
#libPv img{display:block;max-width:320px;max-height:300px;border-radius:8px}
#libPv .pc{font-size:11.5px;margin-top:6px;color:var(--mut);max-width:320px;word-break:break-word}
/* Inteligencia de Rede e Explorador Bluetooth */
.ni-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.ni-tab{border:1px solid var(--line);background:transparent;color:var(--mut);border-radius:999px;padding:4px 11px;font-size:11.5px;cursor:pointer;font-family:inherit}
.ni-tab.on{background:var(--ac);border-color:var(--ac);color:#fff}
.ni-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:10px}
.ni-stat{border:1px solid var(--line);border-radius:11px;padding:9px 11px;background:var(--bg)}
.ni-stat b{display:block;font-size:18px;line-height:1.1}
.ni-stat span{font-size:10.5px;color:var(--mut)}
.ni-tbl{border:1px solid var(--line);border-radius:10px;overflow:auto;max-height:300px;margin:8px 0}
.ni-tbl table{width:100%;border-collapse:collapse;min-width:560px;font-size:12px}
.ni-tbl th{position:sticky;top:0;background:var(--card);text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);font-size:11px;color:var(--mut);z-index:1}
.ni-tbl td{padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
.ni-tbl tr:last-child td{border-bottom:0}
.ni-tbl tr.sel{background:rgba(37,99,235,.1)}
.ni-tbl tbody tr{cursor:pointer}
.ni-badge{display:inline-block;border-radius:999px;padding:1px 7px;font-size:10px;font-weight:700;border:1px solid var(--line)}
.ni-badge.on{background:#e6f8f1;border-color:#9fe0c8;color:#0b6b52}
.ni-badge.off{background:#f1f5f9;border-color:#cbd5e1;color:#475569}
.ni-badge.warn{background:#fdf3e3;border-color:#f2d9a8;color:#8a5a00}
.ni-badge.unk{background:#fdecee;border-color:#f5b5bd;color:#9b1c2c}
.bt-svc{border:1px solid var(--line);border-radius:10px;margin:6px 0;overflow:hidden}
.bt-svc>.hd{padding:7px 10px;background:var(--bg);font-size:12px;font-weight:600;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bt-ch{padding:7px 10px;border-top:1px solid var(--line);font-size:11.5px}
.bt-ch .u{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;color:var(--mut);word-break:break-all}
.bt-ch .acts{display:flex;gap:5px;flex-wrap:wrap;margin-top:5px;align-items:center}
.bt-ch .acts button{border:1px solid var(--line);background:var(--bg);color:var(--txt);border-radius:7px;padding:3px 8px;font-size:10.5px;cursor:pointer;font-family:inherit}
.bt-ch .acts button:hover{border-color:var(--ac)}
.bt-val{font-family:ui-monospace,Consolas,monospace;font-size:11px;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:3px 6px;word-break:break-all;display:inline-block;margin-top:4px;max-width:100%}
.bt-meter{height:10px;border-radius:999px;background:var(--bg);border:1px solid var(--line);overflow:hidden;margin-top:6px}
.bt-meter i{display:block;height:100%;width:0;background:var(--ac2);transition:width .08s}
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
<button class="it" id="navChamados" data-p="pChamados" onclick="openChamados()"><span class="ic">&#128203;</span> Chamados<span class="cnt" id="cntChamados">0</span><span class="chev">&#9656;</span></button>
<div class="sbranch" id="branchChamados"></div>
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
<div class="qmod-wrap" id="qModWrap">
<button class="qmod" id="qMod" type="button" onclick="toggleQMod()" title="Troca r&aacute;pida de modelo de IA" aria-label="Troca r&aacute;pida de modelo de IA" aria-expanded="false">
<span class="qm-nm" id="qModLabel">Modelo...</span>
<span class="qm-ar">&#9662;</span>
</button>
<div class="qmod-pop" id="qModPop" role="dialog" aria-label="Selecionar modelo de IA">
<input class="qmod-filter" id="qModFilter" type="search" placeholder="Filtrar modelo..." aria-label="Filtrar modelo" autocomplete="off" oninput="renderQModList()">
<div class="qmod-list" id="qModList"></div>
<div class="qmod-ft">
<button class="act ghost" type="button" onclick="closeQMod()">Sair</button>
<button class="act" type="button" id="qModValidate" onclick="confirmQMod()">Validar</button>
</div>
</div>
</div>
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
<div class="frow col">
<div class="fl"><b>Prompt de abertura de chamado</b><span>Inclui no prompt do sistema o modelo de chamado e ativa o assistente passo a passo. O chamado fica salvo na aba <b>Chamados</b> e, com o Google Drive conectado, em <code>CanalQb_AI/chamados/</code>.</span></div>
<div class="fc"><label class="sw"><input type="checkbox" id="pTicketOn" checked onchange="savePrefs(true)"> Ativo</label></div>
</div>
<div class="frow">
<div class="fl"><b>Base de manuais (Knowledge API)</b><span>URL do servi&ccedil;o local <code>knowledge-agent.py --serve</code> (ex.: <code>http://192.168.0.2:8772</code>). Usada pelo assistente t&eacute;cnico e pelo chat.</span></div>
<div class="fc" style="min-width:250px"><input class="fi" id="pKbUrl" placeholder="http://192.168.0.2:8772" onchange="savePrefs(true)"></div>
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

<!-- 9B. PORTAIS E CREDENCIAIS -->
<section class="csec" id="cs-portais">
<h2>Portais e credenciais</h2>
<p class="lead">O <b>administrador do dispositivo</b> cadastra, altera ou exclui portais; todos os usu&aacute;rios autenticados podem abrir, testar e listar arquivos. A senha fica <b>criptografada no banco de dados</b> (AES-GCM) e nunca &eacute; exibida nem enviada ao navegador.</p>
<div class="grp admin-only" style="padding:12px">
<b style="font-size:13px;display:block;margin-bottom:8px">Cadastrar / atualizar portal (somente administrador)</b>
<div class="tok" style="grid-template-columns:1fr 1fr">
<input class="fi" id="ptName" placeholder="Nome (ex.: Almaq / TECHUB)">
<input class="fi" id="ptUrl" placeholder="Link de acesso (ex.: https://...:8081/)">
</div>
<div class="tok" style="grid-template-columns:1fr 1fr;margin-top:8px">
<input class="fi" id="ptUser" placeholder="Login / usu&aacute;rio">
<input class="fi" id="ptPass" type="password" autocomplete="new-password" placeholder="Senha (em branco = manter a atual)">
</div>
<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin-top:8px">
<label style="display:flex;gap:6px;align-items:center;font-size:12px"><input type="checkbox" id="ptSelfSigned"> Permitir certificado TLS autoassinado (ex.: Almaq/TECHUB)</label>
<label style="display:flex;gap:6px;align-items:center;font-size:12px"><input type="checkbox" id="ptActive" checked> Portal ativo</label>
<select class="fi" id="ptKind" style="max-width:210px"><option value="auto">Detectar tipo (Nextcloud/TECHUB)</option><option value="nextcloud">Nextcloud / TECHUB (OCS + WebDAV)</option><option value="generic">Gen&eacute;rico (somente login)</option></select>
</div>
<div class="btnrow" style="margin-top:10px">
<button class="act" type="button" onclick="savePortal()">Salvar portal no banco</button>
<button class="act ghost" type="button" onclick="resetPortalForm()">Limpar formul&aacute;rio</button>
</div>
<p class="hint" id="ptMsg" style="margin-top:6px"></p>
</div>
<div class="grp" style="padding:12px">
<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
<b style="font-size:13px">Portais cadastrados</b>
<button class="act ghost" type="button" onclick="loadPortals()">Atualizar lista</button>
</div>
<div id="ptList"><p class="hint">Carregando portais...</p></div>
</div>
<p class="hint">No chat, use <code>/portal almaq</code>, <code>acessar almaq</code>, <code>testar almaq</code> ou <code>listar arquivos almaq</code>. O certificado do Almaq/TECHUB &eacute; autoassinado; marque a op&ccedil;&atilde;o acima apenas para portais confi&aacute;veis.</p>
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
<button class="cmi" data-s="portais" onclick="showSec('portais')">Portais / Credenciais</button>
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

<div class="panel" id="pChamados" style="max-width:1080px">
<div class="ph"><b>Chamados</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
<div class="pb">
<div class="st" id="chamadosSt"><span class="dot"></span><span id="chamadosStTxt">Chamados salvos</span></div>
<div class="pcard"><b>Como funciona</b><span>Pe&ccedil;a a abertura de chamado no chat em texto livre (s&eacute;rie, endere&ccedil;o/CEP, defeito, testes, backup etc.). O assistente completa e corrige os dados, pergunta apenas o que faltar e entrega o script preenchido para copiar e colar. Cada chamado fica salvo nesta aba e, com o Google Drive conectado, em <code>CanalQb_AI/chamados/</code> da conta configurada.</span></div>
<div class="pcard"><b>Portal Techub</b><span>Abra o chamado em <a href="https://portal.techub.com.br/#/user/login" target="_blank" rel="noopener">https://portal.techub.com.br/#/user/login</a> (Lexmark, Xerox e Zebra). Para Lexmark e Xerox escolha <b>TECNOSET</b>; para impressoras Zebra do cliente escolha <b>TRSERVICE</b>.</span></div>
<div class="frow" style="border:1px solid var(--line);border-radius:11px;margin-bottom:8px">
<div class="fl"><b>Conta do Google Drive</b><span>Destino privado dos chamados (<code>CanalQb_AI/chamados/</code>)</span></div>
<div class="fc"><b id="chamadosAcct">-</b><button class="act" type="button" onclick="openTicketReport()">Relat&oacute;rio</button><button class="act" type="button" onclick="loadTickets()">Atualizar</button></div>
</div>
<div id="chamadosList"></div>
<p class="hint">Quando tiver o n&uacute;mero do chamado, informe no chat (ex.: &quot;chamado 123456&quot;) para vincular ao registro da s&eacute;rie.</p>
</div>
</div>

<div class="panel" id="pChamadosReport" style="max-width:1080px">
<div class="ph"><b>Relat&oacute;rio de chamados</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
<div class="pb">
<div class="st" id="ticketRepSt"><span class="dot"></span><span id="ticketRepStTxt">Relat&oacute;rio de chamados</span></div>
<div class="frow" style="border:1px solid var(--line);border-radius:11px;margin-bottom:8px">
<div class="fl"><b id="ticketRepTitle">Relat&oacute;rio de chamados</b><span id="ticketRepMeta">-</span></div>
<div class="fc" style="flex-wrap:wrap;gap:6px">
<button class="act" type="button" onclick="downloadTicketReport('csv')">Baixar CSV</button>
<button class="act" type="button" onclick="downloadTicketReport('json')">Baixar JSON</button>
<button class="act" type="button" onclick="downloadTicketReport('txt')">Baixar TXT</button>
<button class="act" type="button" onclick="downloadTicketReport('html')">Baixar HTML</button>
<button class="act" type="button" onclick="downloadTicketReport('md')">Baixar MD</button>
<button class="act" type="button" onclick="openTicketReport()">Atualizar</button>
</div>
</div>
<div id="ticketRepSummary" class="trep-cards"></div>
<div class="frow" style="border:1px solid var(--line);border-radius:11px;margin-bottom:8px">
<div class="fl"><b>Filtrar na tela</b><span>Busca por s&eacute;rie, chamado, t&iacute;tulo, defeito, departamento ou contato</span></div>
<div class="fc"><input class="fi" id="ticketRepFilter" type="search" placeholder="Filtrar..." oninput="filterTicketReportTable()"></div>
</div>
<div id="ticketRepTable"></div>
<p class="hint">Baixe o relat&oacute;rio em CSV, JSON, TXT, HTML ou Markdown. O HTML pode ser impresso ou salvo como PDF pelo navegador.</p>
</div>
</div>

<div class="panel" id="pProjEdit" style="max-width:720px">
<div class="ph"><b id="projEditTitle">Editar projeto</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
<div class="pb">
<div class="st" id="projEditSt"><span class="dot"></span><span id="projEditStTxt">Projeto</span></div>
<div class="grp">
<div class="frow"><div class="fl"><b>Nome do projeto</b><span>Nome exibido na barra lateral e usado na pasta do Drive</span></div><div class="fc" style="min-width:260px"><input class="fi" id="projEditName" maxlength="64" placeholder="Nome do projeto"></div></div>
<div class="frow"><div class="fl"><b>Administrador</b><span>Conta Google propriet&aacute;ria do projeto</span></div><div class="fc"><b id="projEditOwner">-</b></div></div>
<div class="frow"><div class="fl"><b>ID do projeto</b><span>Identificador compartilhado ou pasta local</span></div><div class="fc"><code id="projEditId">-</code></div></div>
<div class="frow"><div class="fl"><b>Pasta no Drive</b><span>ID da pasta em <code>CanalQb_AI/projetos</code></span></div><div class="fc"><code id="projEditFolder">-</code></div></div>
        <div class="frow col"><div class="fl"><b>Usu&aacute;rios convidados</b><span>E-mails com acesso ao projeto (separe por v&iacute;rgula ou linha)</span></div><div class="fc"><textarea class="fi" id="projEditEmails" rows="3" placeholder="vizinho@gmail.com, equipe@gmail.com"></textarea></div></div>
        <div class="frow col"><div class="fl"><b>Descri&ccedil;&atilde;o / README</b><span>Conte&uacute;do de <code>readme.md</code> sincronizado no Drive do projeto</span></div><div class="fc"><textarea class="fi" id="projEditReadme" rows="5" placeholder="# Projeto..."></textarea></div></div>
</div>
<p class="hint" id="projEditHint"></p>
<div class="btnrow">
<button class="act" type="button" id="projEditSave" onclick="saveProjectEdit()">Salvar altera&ccedil;&otilde;es</button>
<button class="act ghost" type="button" onclick="closeModal()">Cancelar</button>
</div>
</div>
</div>

<div class="panel" id="pBiblioteca" style="max-width:920px">
<div class="ph"><b>Biblioteca (Google Drive)</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
<div class="pb" id="bibRoot">
<div class="st" id="bibSt"><span class="dot"></span>Google Drive n&atilde;o conectado</div>
<div class="lib-bar">
<button class="act" type="button" onclick="$('libFileIn').click()">&#11014; Enviar arquivo</button>
<button class="act ghost" type="button" onclick="loadLibrary()">Atualizar</button>
<button class="act ghost" type="button" onclick="openLibraryFolder()">Abrir pasta no Drive</button>
<span class="lib-sp"></span>
<input class="lib-search" id="libSearch" type="search" placeholder="Buscar na biblioteca..." aria-label="Buscar na biblioteca">
<div class="lib-seg" role="group" aria-label="Modo de exibi&ccedil;&atilde;o">
<button type="button" id="libVDet" class="on" title="Detalhes">&#9776; Detalhes</button>
<button type="button" id="libVGrid" title="&Iacute;cones grandes">&#9638; &Iacute;cones</button>
</div>
</div>
<input type="file" id="libFileIn" style="display:none" onchange="handleLibUpload(this)">
<div class="lib-chips" id="libChips"></div>
<div id="bibList">
<div class="lib-tbl">
<table>
<thead><tr>
<th data-k="name" style="width:45%">Nome</th>
<th data-k="type">Tipo</th>
<th data-k="size">Tamanho</th>
<th data-k="mod">Modificado</th>
<th style="cursor:default"></th>
</tr></thead>
<tbody id="libBody"><tr><td colspan="5"><div class="hint" style="padding:18px;text-align:center">Carregando arquivos de <code>CanalQb_AI/biblioteca/</code>...</div></td></tr></tbody>
</table>
</div>
<div class="lib-grid" id="libGrid"></div>
</div>
<div class="lib-status"><span id="libCount">0 itens</span><span id="libSel"></span></div>
</div>
</div>

<div class="panel" id="pCfGuide" style="max-width:680px">
<div class="ph"><b>Passo a passo no Cloudflare Zero Trust</b><button class="x" onclick="openCfg('ext')">voltar</button></div>
<div class="pb" id="cfGuideBody"></div>
</div>

<div class="panel" id="pNetConsent" style="max-width:660px">
<div class="ph"><b>Scanner da rede (dispositivo atual / ESP32)</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
<div class="pb">
<div id="netCtxBox"><p class="hint"><span class="spin"></span>Identificando a rede do seu acesso...</p></div>
<div class="grp" style="margin-top:10px">
<div class="frow">
<div class="fl"><b>Scanner ativo</b><span>Ligado: varre sozinho a cada 30 min em segundo plano. Desligado: s&oacute; quando voc&ecirc; mandar.</span></div>
<div class="fc"><button class="act ghost" type="button" id="netToggleBtn" onclick="toggleScanner()">Ativado</button></div>
</div>
<div class="frow col">
<div class="fl"><b>Faixas a escanear (separadas por v&iacute;rgula)</b><span id="netSubnetsHint">Rede atual medida pelo dispositivo (agente local) ou rede de casa do ESP32. Ex.: <code>192.168.0</code></span></div>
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
<button class="act ghost" type="button" id="netAgentBtn" onclick="refreshNetAgent()" style="display:none">Verificar agente local</button>
<button class="act ghost" type="button" id="netHomeScanBtn" onclick="startHomeScan()" style="display:none">Escanear rede de casa (ESP32)</button>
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
<div class="pcard"><b>Somente leitura (sem invas&atilde;o)</b><span>Duas medi&ccedil;&otilde;es independentes: <b>(1)</b> a conex&atilde;o <b>deste computador</b>, onde voc&ecirc; est&aacute; logado, lida pelo pr&oacute;prio navegador (status, tipo efetivo, lat&ecirc;ncia e velocidade estimada); <b>(2)</b> o espectro Wi-Fi da rede onde voc&ecirc; est&aacute;, medido pelo <b>agente local no dispositivo que est&aacute; acessando</b> quando voc&ecirc; est&aacute; em outra rede &mdash; e pela antena do <b>ESP32-S3</b> quando voc&ecirc; est&aacute; na mesma rede de casa. Mostra os SSIDs ao alcance, pot&ecirc;ncia (RSSI), canal, criptografia (aberta/WEP/WPA2/WPA3) e tecnologias prov&aacute;veis (PMF/802.11w, roaming 802.11r/k/v, mesh/repetidor, band steering). N&atilde;o captura tr&aacute;fego, n&atilde;o derruba clientes e n&atilde;o testa senhas.</span></div>
<div id="wifiDiagBody"><p class="hint">Clique em <b>Escanear agora</b> para medir a rede onde voc&ecirc; est&aacute; (leva ~3 segundos).</p></div>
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
<div class="pcard"><b>Seletor do navegador e GATT Error unknown</b><span>O rotulo nativo <b>Dispositivo desconhecido ou nao suportado</b> aparece quando o aparelho BLE nao anuncia nome; a pagina Web Bluetooth nao pode alterar esse rotulo. Para inspecionar o que o aparelho anuncia, abra <code>chrome://bluetooth-internals/#devices</code>. Se o Chrome retornar <b>NotFoundError: No Bluetooth devices in range</b>, confira Bluetooth ligado/permissao do sistema, desmarque o filtro de servicos e veja o diagnostico abaixo (relato antigo relacionado: <code>issues.chromium.org/issues/40429776</code>, Chrome 46/macOS, que tambem nao oferece comando JS para nomear o aparelho). Se o Windows 10 2004+ retornar <b>GATT Error unknown</b>, o comando ausente citado em whatwg/bluetooth#532 (Find By Type Value Request / CCCD 0x2902 ou BLE2902) pertence ao firmware do periferico, nao ao JavaScript da pagina; atualize o firmware do aparelho ou pareie antes nas configuracoes do Windows.</span></div>
<div class="grp">
<div class="frow"><div class="fl"><b>Nome do equipamento</b><span>Ex.: Fone JBL, Caixa Som, SmartWatch</span></div><div class="fc" style="min-width:220px"><input class="fi" id="btName" placeholder="Caixa Bluetooth"></div></div>
<div class="frow"><div class="fl"><b>Endere&ccedil;o MAC / ID (opcional)</b><span>Ex.: AA:BB:CC:11:22:33</span></div><div class="fc" style="min-width:220px"><input class="fi" id="btId" placeholder="AA:BB:CC:11:22:33"></div></div>
<div class="frow"><div class="fl"><b>PIN de pareamento</b><span>Deixe vazio para usar o PIN enviado pelo dispositivo</span></div><div class="fc" style="min-width:220px"><input class="fi" id="btPin" value="" placeholder="PIN enviado pelo dispositivo (ex.: 0000, 1234)"></div></div>
<div class="frow"><div class="fl"><b>Filtrar por servicos conhecidos</b><span>Reduz aparelhos sem nome no seletor (recomendacao da documentacao Web Bluetooth). Pode ocultar aparelhos que nao anunciam esses servicos.</span></div><div class="fc" style="min-width:220px"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="btSvcFilter"> Usar filtros de servicos no Discovery</label></div></div>
</div>
<div class="pcard" id="btDiagBox"></div>
<div class="btnrow">
<button class="act" type="button" onclick="discoverBluetooth()">&#128269; Descobrir Bluetooth</button>
<button class="act ghost" type="button" onclick="btRefreshDiag(true)">&#128300; Diagnosticar Bluetooth</button>
<button class="act ghost" type="button" onclick="autoConnectBt()">&#128279; Autoconectar pareados</button>
<button class="act ghost" type="button" onclick="saveManualBt()">Salvar no Drive</button>
</div>
</div>
</div>

<div class="panel" id="pNetIntel" style="max-width:880px">
<div class="ph"><b>Intelig&ecirc;ncia de Rede</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
<div class="pb">
<div class="ni-tabs" id="niTabs">
<button class="ni-tab on" type="button" data-ni="overview" onclick="niTab('overview')">Vis&atilde;o geral</button>
<button class="ni-tab" type="button" data-ni="devices" onclick="niTab('devices')">Dispositivos</button>
<button class="ni-tab" type="button" data-ni="inventory" onclick="niTab('inventory')">Invent&aacute;rio</button>
<button class="ni-tab" type="button" data-ni="monitor" onclick="niTab('monitor')">Monitoramento</button>
<button class="ni-tab" type="button" data-ni="ai" onclick="niTab('ai')">IA</button>
<button class="ni-tab" type="button" data-ni="integrations" onclick="niTab('integrations')">Integra&ccedil;&otilde;es</button>
</div>
<div id="niBody"></div>
<div class="btnrow">
<button class="act ghost" type="button" onclick="niRefreshAll()">&#128260; Atualizar dados</button>
<button class="act ghost" type="button" onclick="openNetDiscovery()">&#128269; Abrir scanner</button>
<button class="act ghost" type="button" onclick="closeModal()" data-tip="Fechar">&times; Fechar</button>
</div>
</div>
</div>

<div class="panel" id="pBtExplorer" style="max-width:900px">
<div class="ph"><b>Explorador Bluetooth / Dispositivos</b><button class="x" onclick="closeModal()" data-tip="Fechar" aria-label="Fechar">&times;</button></div>
<div class="pb">
<div class="ni-tabs" id="btTabs">
<button class="ni-tab on" type="button" data-bt="devices" onclick="btTab('devices')">Dispositivos</button>
<button class="ni-tab" type="button" data-bt="gatt" onclick="btTab('gatt')">GATT</button>
<button class="ni-tab" type="button" data-bt="unknown" onclick="btTab('unknown')">Desconhecidos</button>
<button class="ni-tab" type="button" data-bt="modules" onclick="btTab('modules')">M&oacute;dulos</button>
<button class="ni-tab" type="button" data-bt="printer" onclick="btTab('printer')">Impressora</button>
<button class="ni-tab" type="button" data-bt="audio" onclick="btTab('audio')">&Aacute;udio/Mic</button>
<button class="ni-tab" type="button" data-bt="usb" onclick="btTab('usb')">USB/Serial</button>
<button class="ni-tab" type="button" data-bt="tv" onclick="btTab('tv')">TVs/Controles</button>
</div>
<div id="btBody"></div>
<div class="btnrow">
<button class="act ghost" type="button" onclick="discoverBluetooth()">&#128269; Discovery Bluetooth</button>
<button class="act ghost" type="button" onclick="btRefreshDiag(true)">&#128300; Diagnosticar BT</button>
<button class="act ghost" type="button" onclick="btCheckLocalAgent(true)">&#128268; Verificar agente local</button>
<button class="act ghost" type="button" onclick="closeModal()" data-tip="Fechar">&times; Fechar</button>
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
<div id="libPv"><img alt=""><div class="pc"></div></div>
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
function qPrompt(msg,ph,okTxt,initial){
return new Promise(res=>{
if(_qDlgRes)qDlgClose(null);
_qDlgMode='prompt';_qDlgRes=res;
$('qDlgMsg').textContent=msg;
const inp=$('qDlgIn');
inp.style.display='block';inp.value=(initial===undefined||initial===null)?'':String(initial);inp.placeholder=ph||'';
const ok=$('qDlgOk');
ok.textContent=okTxt||'Criar';ok.className='act';
ok.onclick=()=>qDlgClose(inp.value);
inp.onkeydown=(e)=>{if(e.key==='Enter'){e.preventDefault();qDlgClose(inp.value);}else if(e.key==='Escape'){e.preventDefault();qDlgClose(null);}};
$('qDlg').classList.add('on');
inp.focus();if(initial)inp.select();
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
let st={},drv={},prefs={},toks=[],provs=[],portals=[],portalEditId='',portalsMeta={ok:false,error:'',has_key:true},sessions=[],projects=[],sharedProjects=[],netData={consent:false,devices:[],client_devices:[],client_network:null,client_last_scan_at:'',client_scan_count:0,client_last_scan_new:0,bluetooth:{pin:'1234',devices:[]}},netScanning=false,curSessId=null,curSessTitle='',curProjId=null,curProjName='',curSharedProjId=null,curSharedLastId=0,sharedPollTimer=null,busy=false,modelDirty=false,gateOpen=false,oauthWin=null,oauthWatch=null,tickets=[],curTicketId=null;
let apiQueue=Promise.resolve();
let projEditTarget=null,projEditShared=false,projEditMembers=[];
const TICKET_TEMPLATE=[
'Contato no local:',
'Tel.:',
'N\u00ba s\u00e9rie da impressora:',
'Defeito: ',
'Descri\u00e7\u00e3o: ',
'Testes Realizados: ',
'Departamento:',
'Desvio/Backup ativado: Sim ( ) N\u00e3o ( )',
'Hor\u00e1rio de atendimento:',
'Endere\u00e7o atualizado:',
'Necess\u00e1rio integra\u00e7\u00e3o/Libera\u00e7\u00e3o: Sim ( ) N\u00e3o ( )',
'Necess\u00e1rio Atendimento Presencial: Sim ( ) N\u00e3o ( )'
];
const TICKET_FIELDS=[
{key:'contato',label:'Contato no local',q:'Qual o nome do contato no local?',aliases:['contato no local','contato','nome','solicitante']},
{key:'tel',label:'Tel.',q:'Qual o telefone (Tel.)?',aliases:['tel.','tel','telefone','fone','celular']},
{key:'serie',label:'N\u00ba s\u00e9rie da impressora',q:'Qual o n\u00ba de s\u00e9rie da impressora?',aliases:['n\u00ba s\u00e9rie da impressora','n\u00ba serie da impressora','n serie da impressora','no serie da impressora','numero de serie','n\u00famero de s\u00e9rie','serie da impressora','s\u00e9rie da impressora','serie']},
{key:'defeito',label:'Defeito',q:'Qual o defeito?',aliases:['defeito']},
{key:'descricao',label:'Descri\u00e7\u00e3o',q:'Descreva o problema (Descri\u00e7\u00e3o):',aliases:['descricao','descri\u00e7\u00e3o','descricao do problema','problema']},
{key:'testes',label:'Testes Realizados',q:'Quais testes foram realizados?',aliases:['testes realizados','testes','teste realizado']},
{key:'departamento',label:'Departamento',q:'Qual o departamento?',aliases:['departamento','setor']},
{key:'backup',label:'Desvio/Backup ativado',bool:true,q:'Desvio/Backup ativado? Responda Sim ou N\u00e3o.',aliases:['desvio/backup ativado','desvio backup ativado','desvio/backup','backup','desvio']},
{key:'horario',label:'Hor\u00e1rio de atendimento',q:'Qual o hor\u00e1rio de atendimento?',aliases:['horario de atendimento','hor\u00e1rio de atendimento','horario','hor\u00e1rio']},
{key:'endereco',label:'Endere\u00e7o atualizado',q:'Qual o endere\u00e7o atualizado?',aliases:['endereco atualizado','endere\u00e7o atualizado','endereco','endere\u00e7o']},
{key:'integracao',label:'Necess\u00e1rio integra\u00e7\u00e3o/Libera\u00e7\u00e3o',bool:true,q:'Necess\u00e1rio integra\u00e7\u00e3o/Libera\u00e7\u00e3o? Responda Sim ou N\u00e3o.',aliases:['necessario integracao/liberacao','necess\u00e1rio integra\u00e7\u00e3o/libera\u00e7\u00e3o','integracao/liberacao','integra\u00e7\u00e3o/libera\u00e7\u00e3o','integracao','libera\u00e7\u00e3o','liberacao']},
{key:'presencial',label:'Necess\u00e1rio Atendimento Presencial',bool:true,q:'Necess\u00e1rio Atendimento Presencial? Responda Sim ou N\u00e3o.',aliases:['necessario atendimento presencial','necess\u00e1rio atendimento presencial','atendimento presencial','presencial']}
];
const TICKET_OPT_FIELDS=[
{key:'solucao',label:'Solu\u00e7\u00e3o',aliases:['solucao','solu\u00e7\u00e3o','solucao aplicada','solu\u00e7\u00e3o aplicada','resolucao','resolu\u00e7\u00e3o']},
{key:'protocolo',label:'Protocolo',aliases:['protocolo','protocolo do chamado','protocolo do incidente']},
{key:'local',label:'Local',aliases:['local','unidade','site']},
{key:'numero_incidente',label:'N\u00famero do Incidente',aliases:['numero do incidente','n\u00famero do incidente','n\u00ba do incidente','numero incidente','n\u00famero incidente','incidente','numero do chamado','n\u00famero do chamado','numero chamado']},
{key:'data_solucao',label:'Data de solu\u00e7\u00e3o',aliases:['data de solucao','data de solu\u00e7\u00e3o','data solucao','data solu\u00e7\u00e3o','data de resolucao','data de resolu\u00e7\u00e3o','solucionado em','resolvido em']}
];
const TICKET_FEED_DEFS=[
{key:'data_solucao',re:'data\\s+(?:de\\s+)?(?:solucao|resolucao)|solucionado\\s+em|resolvido\\s+em'},
{key:'solucao',re:'solucao\\s+aplicada|solucao|resolucao'},
{key:'protocolo',re:'protocolo\\s+do\\s+(?:chamado|incidente)|protocolo'},
{key:'numero_incidente',re:'(?:n[\\u00ba\\u00b0o.]*\\s*)?(?:numero\\s+)?(?:do\\s+|de\\s+)?(?:incidente|chamado)(?=[\\s:#-]*[A-Za-z0-9._-]*\\d)'},
{key:'contato',re:'contato\\s+no\\s+local|contato|solicitante'},
{key:'local',re:'local|unidade|site'},
{key:'tel',re:'tel\\.?|telefone|fone|celular|whatsapp'},
{key:'defeito',re:'defeito'},
{key:'descricao',re:'descricao\\s+do\\s+problema|descricao|problema'},
{key:'testes',re:'testes?\\s+realizados?|testes?|teste'},
{key:'departamento',re:'departamento|setor'},
{key:'backup',re:'desvio\\s*\\/?\\s*backup(?:\\s+ativado)?|backup(?:\\s+ativado)?|desvio'},
{key:'horario',re:'horario(?:\\s+de\\s+atendimento)?'},
{key:'endereco',re:'endereco(?:\\s+atualizado)?'},
{key:'integracao',re:'(?:necessario\\s+)?integracao(?:\\s*\\/\\s*liberacao)?|liberacao'},
{key:'presencial',re:'(?:necessario\\s+)?atendimento\\s+presencial|presencial'}
];
const TICKET_FEED_VERB_RE=/\b(?:inserir|insira|insere|adicionar|adicione|adiciona|alimentar|alimente|alimenta|atualizar|atualize|atualiza|completar|complete|completa|preencher|preencha|preenche|registrar|registre|registra|gravar|grave|grava|colocar|coloque|coloca|incluir|inclua|inclui|vincular|vincule|vincula|anexar|anexe|anexa)\b/;
const TICKET_PROMPT='Abertura de chamado (uso pessoal do usu\u00e1rio): quando o usu\u00e1rio pedir para abrir chamado, preencha o script abaixo. Se faltar algum dado, pergunte um campo por vez, uma pergunta por linha, na ordem do modelo. Ao final, entregue exatamente o script preenchido em bloco de c\u00f3digo para copiar e colar. O chamado fica salvo na aba Chamados e, de forma privada, no Google Drive da conta configurada do usu\u00e1rio (CanalQb_AI/chamados/), sem compartilhar com outros usu\u00e1rios. O usu\u00e1rio pode pedir a abertura de chamado em texto livre, sem comando fixo: interprete a inten\u00e7\u00e3o e extraia os dados. Se o usu\u00e1rio informar os dados em texto livre, extraia e corrija automaticamente os campos (endere\u00e7o completo a partir do CEP, telefone, hor\u00e1rio e respostas Sim/N\u00e3o). Modelo:\n'+TICKET_TEMPLATE.join('\n')+' Quando houver dados faltantes (protocolo, solu\u00e7\u00e3o, data de solu\u00e7\u00e3o, n\u00famero do incidente), o usu\u00e1rio pode enviar no chat, por exemplo, "serie XXX inserir protocolo abc" para alimentar o \u00faltimo chamado da s\u00e9rie. Nunca permita dois chamados com a mesma s\u00e9rie+protocolo ou mesma s\u00e9rie+n\u00famero do incidente. Converse em linguagem natural: aproveite todas as informa\u00e7\u00f5es da mensagem, independentemente da ordem, sem obrigar o usu\u00e1rio a responder pergunta por pergunta. Pergunte todos os campos faltantes de uma \u00fanica vez e pe\u00e7a que o usu\u00e1rio separe as respostas por v\u00edrgula (,) ou ponto e v\u00edrgula (;), na ordem das perguntas, ou use o formato Campo: valor. Use o nome completo do usu\u00e1rio autenticado no Google como Contato no local quando dispon\u00edvel. Consulte os manuais t\u00e9cnicos locais (Knowledge API) antes e durante a abertura do chamado para recomendar testes, pe\u00e7as/part numbers e imagens, citando documento e p\u00e1gina. Diferencie testes recomendados de testes realizados: s\u00f3 registre um teste como realizado quando o usu\u00e1rio confirmar. N\u00e3o invente dados, procedimentos ou part numbers. Apresente o resumo do chamado e pe\u00e7a confirma\u00e7\u00e3o antes de abrir/gerar o script.';
const TICKET_PROMPT_SHORT='Abertura de chamado: o sistema conduz o formul\u00e1rio e salva na aba Chamados/Drive. Quando o usu\u00e1rio pedir para abrir chamado, siga o fluxo do sistema; n\u00e3o invente dados, procedimentos ou part numbers e diferencie testes recomendados de realizados.';
let ticketState=null;
let ticketLinkPending=null;
let lastTicketReport=null;
let ticketsLastSync={ok:false,at:0,error:''};
let ticketFeedReSrc='';
const TECHUB_PROMPT='Refer\u00eancias Techub (informar sempre que o usu\u00e1rio solicitar): Link de acesso ao e-mail da Techub: https://webmail.claramail.com.br/; Sistema de ponto da Techub: https://tecnosetinformatica144050.rm.cloudtotvs.com.br/FrameHTML/web/app/RH/PortalMeuRH/#/login; Portal para abrir chamado: https://portal.techub.com.br/#/user/login (chamados referentes a impressoras Lexmark, Xerox e Zebra). Sempre informe: para Lexmark e Xerox escolher TECNOSET; para impressoras Zebra do cliente escolher TRSERVICE. Link para solicitar reembolso da Techub: https://beta-portal.techub.com.br/select-company. C\u00f3digos de unidades do Mercado Livre: BRXSP18 \u00e9 unidade log\u00edstica Cross Docking (XD) em Santo Andr\u00e9 (SP), voltada a acelerar entregas na Grande S\u00e3o Paulo (incluindo Same Day e Next Day); endere\u00e7o: Av. Ant\u00f4nio Cardoso, 319, Bang\u00fa, Santo Andr\u00e9 - SP, CEP 09280-570. BRSP33, BRSP31 e BRSP38 s\u00e3o siglas operacionais de Centro de Distribui\u00e7\u00e3o (CD) do Mercado Livre em S\u00e3o Bernardo do Campo (SP). Endere\u00e7os: BRSP38: R. Maria Loprete, 20 - Batistini, S\u00e3o Bernardo do Campo - SP, CEP 09850-550; BRSP33/BRSP31: Rua Capivari, 200 - Bairro Batistini, S\u00e3o Bernardo do Campo - SP, CEP 09843-200.';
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
if(id==='pChamados'){setDrvEl('chamadosSt');renderTickets();loadTickets();}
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
if(id==='portais')loadPortals();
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
loadTickets();
loadPortals(true);
syncToolbar();
if(st.fw)$('sfw').textContent='fw '+st.fw+' | '+(drv.account||'-');
}
let oauthNavigated=false,oauthTimeout=null;
function closeOverlay(){$('omask').classList.remove('on');if(oauthWatch){clearInterval(oauthWatch);oauthWatch=null}if(oauthTimeout){clearTimeout(oauthTimeout);oauthTimeout=null}}
function oauthPopupAlive(){if(!oauthWin)return false;if(oauthNavigated)return true;try{return !oauthWin.closed}catch(e){return false}}
function oauthClosePopup(){if(oauthWin){try{oauthWin.close()}catch(e){}}oauthWin=null;oauthNavigated=false}
function focusPopup(){if(oauthPopupAlive()){try{oauthWin.focus()}catch(e){}}}
function cancelOAuth(){oauthClosePopup();closeOverlay()}
function openCenteredPopup(){
const w=520,h=660;
const left=Math.max(0,Math.round((window.screenX||0)+(window.outerWidth-w)/2));
const top=Math.max(0,Math.round((window.screenY||0)+(window.outerHeight-h)/2));
return window.open('about:blank','canalqb_oauth','popup=yes,width='+w+',height='+h+',left='+left+',top='+top+',resizable=yes,scrollbars=yes');
}
async function startOAuth(){
$('gAuthBtn').disabled=true;gMsg('gAuthMsg','',false);
oauthNavigated=false;oauthWin=openCenteredPopup();
try{
const r=await qFetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start',client_id:CID,return_url:location.origin+'/oauth-done'})});
const j=await r.json();
if(j.ok&&j.auth_url){
if(oauthPopupAlive()){
oauthNavigated=true;
try{oauthWin.location.href=j.auth_url;oauthWin.focus();}catch(e){}
$('omask').classList.add('on');
if(oauthWatch){clearInterval(oauthWatch);oauthWatch=null;}
if(oauthTimeout)clearTimeout(oauthTimeout);
// Nao consulta oauthWin.closed apos navegar para dominio externo (evita aviso COOP).
// O retorno chega por postMessage da pagina /oauth-done; este timeout e apenas fallback.
oauthTimeout=setTimeout(()=>{if(oauthWin){oauthClosePopup();closeOverlay();checkGate()}},300000);
}else{location.href=j.auth_url}
}else{
oauthClosePopup();closeOverlay();
gMsg('gAuthMsg','N\u00e3o foi poss\u00edvel iniciar o login: '+(j.error||'erro'),false);
}
}catch(e){
oauthClosePopup();closeOverlay();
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
h=h.replace(/!\[([^\]]*)\]\(((?:https?:\/\/|data:image\/|\/api\/knowledge\/image\?)[^)\s]+)\)/g,function(_,alt,url){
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
let qModStaged='';
function syncQuickModels(){
const lbl=$('qModLabel');if(!lbl)return;
const ms=st.models||[];
const cur=prefs.selected_model||st.selected_model||'';
if(!ms.length){lbl.textContent='Sem modelos';return}
lbl.textContent=cur||ms[0]||'Modelo...';
if($('qModPop')&&$('qModPop').classList.contains('on'))renderQModList();
}
function toggleQMod(){
const pop=$('qModPop'),btn=$('qMod');
if(!pop||!btn)return;
const open=!pop.classList.contains('on');
if(open){
qModStaged=prefs.selected_model||st.selected_model||(st.models&&st.models[0])||'';
const f=$('qModFilter');if(f)f.value='';
renderQModList();
pop.classList.add('on');
btn.setAttribute('aria-expanded','true');
setTimeout(()=>{if(f)f.focus();},20);
}else{
closeQMod();
}
}
function closeQMod(){
const pop=$('qModPop'),btn=$('qMod');
if(pop)pop.classList.remove('on');
if(btn)btn.setAttribute('aria-expanded','false');
qModStaged='';
}
function renderQModList(){
const list=$('qModList');if(!list)return;
const ms=st.models||[];
const cur=prefs.selected_model||st.selected_model||'';
const q=($('qModFilter')?$('qModFilter').value:'').trim().toLowerCase();
const filtered=q?ms.filter(m=>m.toLowerCase().includes(q)):ms;
if(!filtered.length){
list.innerHTML='<div class="hint" style="padding:8px;text-align:center">Nenhum modelo encontrado.</div>';
return;
}
list.innerHTML='';
filtered.forEach(m=>{
const b=document.createElement('button');
b.type='button';
const isStaged=m===(qModStaged||cur);
b.className='qmod-it'+(isStaged?' on':'');
const tag=m===cur?'ativo':(isStaged?'selecionado':'');
b.innerHTML='<span class="qm-nm">'+esc(m)+'</span>'+(tag?'<span class="qm-tag">'+tag+'</span>':'');
b.onclick=()=>{qModStaged=m;renderQModList();};
list.appendChild(b);
});
}
async function confirmQMod(){
const target=qModStaged||(prefs.selected_model||st.selected_model||'');
if(!target){closeQMod();return}
closeQMod();
if(target!==(prefs.selected_model||st.selected_model||'')){
await pickModel(target);
}else{
toast('Modelo mantido: '+target);
}
}
document.addEventListener('click',e=>{
const w=$('qModWrap');
if(w&&$('qModPop')&&$('qModPop').classList.contains('on')&&!w.contains(e.target))closeQMod();
});
document.addEventListener('keydown',e=>{
if(e.key==='Escape'&&$('qModPop')&&$('qModPop').classList.contains('on'))closeQMod();
});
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
if($('pTicketOn'))$('pTicketOn').checked=(prefs.ticket_on!==false);
if($('pKbUrl'))$('pKbUrl').value=prefs.kb_url||'';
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
instr:$('pInstr').value.trim(),ticket_on:$('pTicketOn')?!!$('pTicketOn').checked:true,kb_url:$('pKbUrl')?$('pKbUrl').value.trim():'',ext_url:$('pExtUrl').value.trim(),ext_mode:$('pExtMode').value,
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
s+=' REGRA OBRIGAT\u00d3RIA DE VALIDA\u00c7\u00c3O PR\u00c9VIA: antes de responder, valide sempre (1) os manuais locais (Knowledge API) e (2) o CanalQb (https://www.canalqb.com.br/search?q=<termo>). Use os contextos no final deste prompt como evid\u00eancia prim\u00e1ria; cite documento/p\u00e1gina dos manuais e o link do CanalQb quando usar. Se n\u00e3o houver trecho relevante ou a fonte estiver indispon\u00edvel, diga isso explicitamente e n\u00e3o invente procedimentos, c\u00f3digos, pe\u00e7as ou part numbers. Para pesquisa na internet, o CanalQb \u00e9 a primeira fonte; s\u00f3 use conhecimento geral depois de informar que a busca interna n\u00e3o trouxe resultado relevante.';
if(p.v_nicho)s+=' NICHO='+p.v_nicho+';';
if(p.v_yt)s+=' URL_YOUTUBE='+p.v_yt+';';
if(p.v_extra)s+=' Extras: '+p.v_extra+';';
if(p.instr)s+=' Instru\u00e7\u00f5es adicionais: '+p.instr;
if(p.ticket_on!==false)s+=' '+TICKET_PROMPT_SHORT;
s+=' '+TECHUB_PROMPT;
if(typeof portals!=='undefined'&&portals&&portals.length){
s+=' Portais cadastrados pelo administrador (senhas protegidas no banco, nunca exibidas): '+portals.map(x=>x.name+' ('+x.slug+') - '+x.url).join('; ')+'. Para acessar/consultar use os comandos do sistema: "acessar <portal>", "testar <portal>", "listar arquivos <portal>" ou "/portal <portal>". Nunca peca a senha do portal no chat.';
}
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
// ---------------------------------------------------------------------------
// Portais e credenciais compartilhadas (Edge Function portal-credentials)
// A senha fica criptografada no banco; nunca e salva em prefs/localStorage/Drive.
// ---------------------------------------------------------------------------
function portalMsg(txt,ok){
const e=$('ptMsg');if(!e)return;
e.textContent=txt||'';
e.style.color=ok?'':'#dc2626';
}
function resetPortalForm(){
portalEditId='';
if($('ptName'))$('ptName').value='';
if($('ptUrl'))$('ptUrl').value='';
if($('ptUser'))$('ptUser').value='';
if($('ptPass'))$('ptPass').value='';
if($('ptSelfSigned'))$('ptSelfSigned').checked=false;
if($('ptActive'))$('ptActive').checked=true;
if($('ptKind'))$('ptKind').value='auto';
portalMsg('',true);
}
function portalFmtSize(n){
n=Number(n||0);
if(!n)return '0 B';
const u=['B','KB','MB','GB','TB'];let i=0,v=n;
while(v>=1024&&i<u.length-1){v/=1024;i++}
return v.toFixed(v>=10||i===0?0:1)+' '+u[i];
}
function renderPortals(meta){
const el=$('ptList');if(!el)return;
const isAdmin=!!drv.is_admin;
let head='';
if(meta&&meta.has_key===false&&isAdmin)head+='<p class="hint" style="color:#b45309">Configure o segredo PORTAL_CREDENTIALS_KEY no Supabase para salvar e testar credenciais.</p>';
if(meta&&meta.error&&!portals.length){el.innerHTML=head+'<p class="hint">'+esc(meta.error)+'</p>';return}
if(!portals.length){el.innerHTML=head+'<p class="hint">Nenhum portal cadastrado ainda.'+(isAdmin?' Cadastre o primeiro acima.':' Pe&ccedil;a ao administrador para cadastrar.')+'</p>';return}
el.innerHTML=head;
portals.forEach(p=>{
const d=document.createElement('div');d.className='frow';
const passTxt=p.has_password?('senha: '+(p.password_hint||'********')):'sem senha cadastrada';
const kindTxt=p.kind==='nextcloud'?'Nextcloud/TECHUB':(p.kind==='generic'?'Gen&eacute;rico':'Autom&aacute;tico');
const flags=(p.allow_self_signed?'TLS autoassinado permitido':'TLS validado')+' &middot; '+kindTxt+(p.is_active?'':' &middot; inativo');
const openBtn='<button class="act" type="button" onclick="openPortal(\''+esc(p.id)+'\')">Abrir portal</button>';
const testBtn='<button class="act ghost" type="button" onclick="testPortal(\''+esc(p.id)+'\')">Testar acesso</button>';
const filesBtn=p.kind!=='generic'?'<button class="act ghost" type="button" onclick="portalFiles(\''+esc(p.id)+'\')">Listar arquivos</button>':'';
const editBtn=isAdmin?'<button class="act ghost" type="button" onclick="editPortal(\''+esc(p.id)+'\')">Editar</button>':'';
const delBtn=isAdmin?'<button class="act danger" type="button" onclick="deletePortal(\''+esc(p.id)+'\')">Excluir</button>':'';
d.innerHTML='<div class="fl"><b>'+esc(p.name)+'</b><span>'+esc(p.url)+'<br>login: '+esc(p.username||'-')+' &middot; '+passTxt+'<br>'+flags+'</span></div><div class="fc" style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">'+openBtn+testBtn+filesBtn+editBtn+delBtn+'</div>';
el.appendChild(d);
});
}
async function loadPortals(silent){
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list',client_id:CID,include_inactive:!!drv.is_admin})});
const j=await safeJson(r);
if(j.ok&&Array.isArray(j.portals)){
portals=j.portals;
portalsMeta={ok:true,error:'',has_key:j.has_key!==false};
renderPortals(j);
if(!silent&&$('ptMsg'))portalMsg('',true);
}else{
portals=[];
portalsMeta={ok:false,error:j.error||'falha ao consultar portais',has_key:j.has_key!==false};
renderPortals(j);
if(!silent)portalMsg('Erro: '+(j.error||'falha ao consultar portais'),false);
}
}catch(e){
portals=[];
portalsMeta={ok:false,error:'Falha ao consultar /api/portals',has_key:true};
renderPortals({error:'Falha ao consultar /api/portals'});
if(!silent)portalMsg('Falha ao consultar /api/portals',false);
}
}
async function savePortal(){
if(!drv.is_admin){toast('Acesso restrito ao administrador');return}
const name=$('ptName').value.trim();
const url=$('ptUrl').value.trim();
const username=$('ptUser').value.trim();
const password=$('ptPass').value;
const allow_self_signed=!!$('ptSelfSigned').checked;
const is_active=!!$('ptActive').checked;
const kind=$('ptKind').value||'auto';
if(!name){toast('Informe o nome do portal');return}
if(!url){toast('Informe o link de acesso do portal');return}
if(!portalEditId&&!password){toast('Informe a senha do portal');return}
const payload={action:'save',client_id:CID,name,url,username,password,allow_self_signed,is_active,kind};
if(portalEditId)payload.id=portalEditId;
portalMsg('Salvando no banco...',true);
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
const j=await safeJson(r);
if(j.ok){
$('ptPass').value='';
portalEditId='';
portalMsg(j.message||'Portal salvo com sucesso.',true);
toast('Portal salvo no banco (senha criptografada)');
await loadPortals(true);
}else{
portalMsg('Erro: '+(j.error||'falha ao salvar'),false);
toast('Erro: '+(j.error||'falha ao salvar'));
}
}catch(e){portalMsg('Falha: '+e,false);toast('Falha ao salvar portal')}
}
function editPortal(id){
if(!drv.is_admin){toast('Acesso restrito ao administrador');return}
const p=portals.find(x=>x.id===id);if(!p)return;
portalEditId=p.id;
$('ptName').value=p.name||'';
$('ptUrl').value=p.url||'';
$('ptUser').value=p.username||'';
$('ptPass').value='';
$('ptSelfSigned').checked=!!p.allow_self_signed;
$('ptActive').checked=p.is_active!==false;
$('ptKind').value=p.kind||'auto';
portalMsg('Editando "'+p.name+'". Deixe a senha em branco para manter a atual.',true);
$('ptName').focus();
}
async function deletePortal(id){
if(!drv.is_admin){toast('Acesso restrito ao administrador');return}
const p=portals.find(x=>x.id===id);
if(!await qConfirm('Excluir o portal "'+((p&&p.name)||id)+'" e a senha criptografada do banco?','Excluir portal',true))return;
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',client_id:CID,id})});
const j=await safeJson(r);
if(j.ok){toast('Portal excluido');if(portalEditId===id)resetPortalForm();await loadPortals(true)}
else toast('Erro: '+(j.error||'falha ao excluir'));
}catch(e){toast('Falha ao excluir: '+e)}
}
function openPortal(id){
const p=portals.find(x=>x.id===id);
if(!p||!p.url){toast('Portal nao encontrado');return}
window.open(p.url,'_blank','noopener');
}
async function testPortal(id){
const p=portals.find(x=>x.id===id);
if(!p)return;
toast('Testando acesso a '+p.name+'...');
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'test',client_id:CID,id})});
const j=await safeJson(r);
if(j.ok){
const parts=['acesso OK (HTTP '+j.status+')'];
if(j.title)parts.push('titulo: '+j.title);
if(j.kind==='nextcloud'&&j.user)parts.push('usuario: '+(j.user.displayname||j.user.id)+(j.user.email?' <'+j.user.email+'>':''));
if(j.kind==='nextcloud')parts.push('WebDAV: '+(j.dav_ok?('OK ('+(j.files_count||0)+' item(ns) na raiz)'):'indisponivel'));
if(j.authenticated===false)parts.push('atencao: a pagina abriu mas parece ser tela de login');
const msg='Portal "'+p.name+'": '+parts.join(' | ');
toast(msg);portalMsg(msg,true);
add('bot','**Teste de portal - '+p.name+'**\n- '+parts.join('\n- '));
}else{
const msg=j.error||('HTTP '+(j.status||'?'));
toast('Falha no portal '+p.name+': '+msg);portalMsg('Falha: '+msg,false);
add('bot','**Teste de portal - '+p.name+'**\n- Falha: '+msg+(j.tls_error?'\n- Dica: se o certificado for confiavel, marque "Permitir certificado TLS autoassinado" no cadastro do portal.':''));
}
}catch(e){toast('Falha ao testar portal: '+e)}
}
async function portalFiles(id,path){
const p=portals.find(x=>x.id===id);
if(!p)return;
toast('Listando arquivos de '+p.name+'...');
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_files',client_id:CID,id,path:path||''})});
const j=await safeJson(r);
if(j.ok){
const entries=j.entries||[];
const lines=entries.map(e=>'- '+(e.is_dir?'[Pasta] ':'[Arquivo] ')+e.name+(e.is_dir?'':' ('+portalFmtSize(e.size)+')'));
const head='**Arquivos de '+p.name+(path?' / '+path:'')+'** ('+(j.total||0)+' item(ns)'+(j.truncated?', exibindo os primeiros '+entries.length:'')+')';
add('bot',head+'\n'+(lines.length?lines.join('\n'):'- pasta vazia'));
toast('Listagem concluida ('+(j.total||0)+' itens)');
}else{
add('bot','**Arquivos de '+p.name+'**\n- Falha: '+(j.error||'erro'));
toast('Falha: '+(j.error||'erro'));
}
}catch(e){toast('Falha ao listar arquivos: '+e)}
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
try{localStorage.setItem('qb_tree',JSON.stringify({cid:CID,sessions:sessions||[],projects:projects||[],sharedProjects:sharedProjects||[],network:(typeof netCompactData==='function'?netCompactData():(netData||{consent:false,devices:[]})),ts:Date.now()}))}catch(e){}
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
netNormalize();
renderSessions();renderProjects();renderNetwork();renderBluetooth();
}
}catch(e){}
}
function toggleBranch(kind){
const btn=$('nav'+kind),box=$('branch'+kind);
if(!btn||!box)return;
const open=box.classList.toggle('open');
btn.classList.toggle('exp',open);
if(open){
if(kind==='Chamados'){loadTickets();return;}
if(drv.connected&&((kind==='Sess'&&!sessions.length)||(kind==='Proj'&&!projects.length)||(kind==='Net'&&!netActiveDevices().length)||(kind==='Bt'&&!((netData.bluetooth&&netData.bluetooth.devices)||[]).length))){
loadSessions();
}
}
}
function sbranchParts(box,longList){
if(!box)return null;
box.innerHTML='';
const head=document.createElement('div');head.className='sbranch-head';
const list=document.createElement('div');list.className='sbranch-list'+(longList?' long':'');
box.appendChild(head);box.appendChild(list);
return {head:head,list:list};
}
function sbranchList(box,longList){
if(!box)return null;
box.innerHTML='';
const list=document.createElement('div');list.className='sbranch-list'+(longList?' long':'');
box.appendChild(list);
return list;
}
function renderSessions(){
const box=$('branchSess'),cnt=$('cntSess'),list=$('sesList');
if(cnt)cnt.textContent=String(sessions.length);
if(box){
const blist=sbranchList(box,true);
if(!sessions.length){
blist.innerHTML='<div class="smeta" style="padding:6px 8px">Nenhuma sess\u00e3o salva</div>';
}else{
sessions.forEach(s=>{
const row=document.createElement('div');
row.className='sit'+(s.id===curSessId?' on':'');
row.title=s.title||s.name||'';
const sp=document.createElement('span');
sp.textContent=s.title||s.name||'Sess\u00e3o';
sp.onclick=()=>openSession(s.id);
const ed=document.createElement('button');
ed.className='sedit';ed.type='button';ed.title='Renomear sess\u00e3o';ed.innerHTML='&#9998;';
ed.onclick=(ev)=>{ev.stopPropagation();renameSession(s.id)};
const del=document.createElement('button');
del.className='sdel danger';del.type='button';del.title='Excluir sess\u00e3o';del.innerHTML='&#128465;';
del.onclick=(ev)=>{ev.stopPropagation();deleteSession(s.id)};
row.appendChild(sp);row.appendChild(ed);row.appendChild(del);
blist.appendChild(row);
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
+'<button class="act ghost" style="padding:6px 9px;font-size:11.5px" onclick="renameSession(\''+esc(s.id)+'\')" data-tip="Renomear">&#9998;</button>'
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
const parts=sbranchParts(box,true),head=parts.head,list=parts.list;
const addBtn=document.createElement('button');
addBtn.className='sadd';addBtn.type='button';addBtn.innerHTML='<span>+ Novo projeto</span>';
addBtn.onclick=createProjectPrompt;
head.appendChild(addBtn);
if(!total){
const emp=document.createElement('div');emp.className='smeta';emp.style.padding='4px 8px';
emp.textContent='Nenhum projeto no Drive';
list.appendChild(emp);
return;
}
(sharedProjects||[]).forEach(p=>{
const row=document.createElement('div');
row.className='sit'+(p.id===curSharedProjId?' on':'');
const mc=(p.members||[]).length;
row.title=(p.name||'')+' ('+mc+' conta(s))';
const sp=document.createElement('span');
sp.innerHTML='&#128101; '+esc(p.name||'Projeto')+' <small style="opacity:.7">('+mc+')</small>';
sp.onclick=()=>openSharedProject(p);
const ed=document.createElement('button');
ed.className='sedit';ed.type='button';ed.title='Editar nome/projeto';ed.innerHTML='&#9998;';
ed.onclick=(ev)=>{ev.stopPropagation();editProjectPrompt(p,true)};
const del=document.createElement('button');
del.className='sdel danger';del.type='button';del.title='Excluir projeto';del.innerHTML='&#128465;';
del.onclick=(ev)=>{ev.stopPropagation();deleteProjectPrompt(p,true)};
row.appendChild(sp);row.appendChild(ed);row.appendChild(del);
list.appendChild(row);
});
localOnly.forEach(p=>{
const row=document.createElement('div');
row.className='sit'+(p.id===curProjId&&!curSharedProjId?' on':'');
row.title=p.name||'';
const sp=document.createElement('span');
sp.textContent=p.name||'Projeto';
sp.onclick=()=>selectProject(p.id,p.name||'Projeto');
const ed=document.createElement('button');
ed.className='sedit';ed.type='button';ed.title='Editar nome/projeto';ed.innerHTML='&#9998;';
ed.onclick=(ev)=>{ev.stopPropagation();editProjectPrompt(p,false)};
const del=document.createElement('button');
del.className='sdel danger';del.type='button';del.title='Excluir projeto';del.innerHTML='&#128465;';
del.onclick=(ev)=>{ev.stopPropagation();deleteProjectPrompt(p,false)};
row.appendChild(sp);row.appendChild(ed);row.appendChild(del);
list.appendChild(row);
});
}
function projParseEmails(raw){
const out=[];
String(raw||'').split(/[,;\s]+/).forEach(x=>{
const e=x.trim().toLowerCase();
if(e&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)&&!out.includes(e))out.push(e);
});
return out;
}
function projCanEdit(p,isShared){
if(!isShared)return true;
const owner=String(p&&p.owner_email||'').trim().toLowerCase();
return String(p&&p.my_role||'')==='owner'||(!!owner&&owner===String(drv.account||'').trim().toLowerCase());
}
function editProjectPrompt(p,isShared){
if(!drv.connected){toast('Conecte o Google Drive primeiro');return}
if(!p){toast('Projeto nao encontrado');return}
projEditTarget=p;projEditShared=!!isShared;
const owner=String(p.owner_email||(isShared?'':(drv.account||''))).trim();
const ownerLc=owner.toLowerCase();
const members=Array.isArray(p.members)?p.members:[];
projEditMembers=members.map(m=>String(m.email||'').trim().toLowerCase()).filter(e=>e&&e!==ownerLc);
const canEdit=projCanEdit(p,!!isShared);
$('projEditTitle').textContent='Editar projeto';
$('projEditStTxt').textContent=(isShared?'Projeto compartilhado':'Projeto local (pasta no Drive)')+(p.name?' \u00b7 '+p.name:'');
$('projEditName').value=p.name||'';
$('projEditOwner').textContent=owner||(drv.account||'-');
$('projEditId').textContent=p.id||'-';
$('projEditFolder').textContent=p.drive_folder_id||p.id||'-';
$('projEditEmails').value=projEditMembers.join(', ');
$('projEditReadme').value=p.readme_md||'';
const hint=$('projEditHint');
if(!canEdit)hint.textContent='Somente o administrador do projeto pode editar nome, convidados e README.';
else if(isShared)hint.textContent='As alteracoes atualizam o projeto compartilhado e sincronizam readme.md/release.md na pasta do Drive.';
else hint.textContent='Projeto local (pasta no Drive). Alterar o nome renomeia a pasta; informar convidados cria o compartilhamento do projeto.';
['projEditName','projEditEmails','projEditReadme'].forEach(id=>{const el=$(id);if(el)el.disabled=!canEdit});
const sv=$('projEditSave');if(sv)sv.disabled=!canEdit;
openPanel('pProjEdit');
setTimeout(()=>{const el=$('projEditName');if(el&&!el.disabled){el.focus();el.select();}},60);
}
async function saveProjectEdit(){
const p=projEditTarget;
if(!p){toast('Projeto nao selecionado');return}
if(!projCanEdit(p,projEditShared)){toast('Somente o administrador pode editar');return}
const name=($('projEditName')?$('projEditName').value:'').trim();
if(!name){toast('Informe o nome do projeto');if($('projEditName'))$('projEditName').focus();return}
const owner=String(p.owner_email||(projEditShared?'':(drv.account||''))).trim().toLowerCase();
const emails=projParseEmails($('projEditEmails')?$('projEditEmails').value:'').filter(e=>e!==owner);
const readme=$('projEditReadme')?$('projEditReadme').value:'';
const btn=$('projEditSave');if(btn)btn.disabled=true;
try{
if(projEditShared){
const nameChanged=name!==(p.name||'');
const readmeChanged=readme!==(p.readme_md||'');
const before=projEditMembers.slice();
const added=emails.filter(e=>!before.includes(e));
const removed=before.filter(e=>!emails.includes(e));
if(!nameChanged&&!readmeChanged&&!added.length&&!removed.length){toast('Nenhuma alteracao');if(btn)btn.disabled=false;return}
if(nameChanged||readmeChanged){
const body={action:'project_edit',client_id:CID,project_id:p.id};
if(nameChanged)body.name=name;
if(readmeChanged)body.readme_md=readme;
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const j=await safeJson(r);
if(!j.ok)throw new Error(j.error||'falha ao editar projeto');
if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
}
if(added.length){
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'shared_project_invite',client_id:CID,project_id:p.id,emails:added.join(',')})});
const j=await safeJson(r);
if(!j.ok)throw new Error(j.error||'falha ao convidar');
if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
}
for(const em of removed){
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'project_remove_member',client_id:CID,project_id:p.id,email:em})});
const j=await safeJson(r);
if(!j.ok)throw new Error(j.error||'falha ao remover convidado');
if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
}
const cur=(sharedProjects||[]).find(x=>x.id===p.id);
if(curSharedProjId===p.id){
curProjName=cur?cur.name:name;
if($('sharedProjInfo'))$('sharedProjInfo').innerHTML='<b>&#128101; '+esc(curProjName)+'</b> &middot; <span style="font-size:11.5px;opacity:.85">'+esc(((cur&&cur.members)||[]).map(m=>m.email).join(', '))+'</span>';
}
saveLocalTree();renderProjects();closeModal();toast('Projeto atualizado: '+name);
}else{
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'project_edit',client_id:CID,drive_folder_id:p.id,name:name,readme_md:readme,collaborators:emails.join(',')})});
const j=await safeJson(r);
if(!j.ok)throw new Error(j.error||'falha ao editar projeto');
if(Array.isArray(j.projects))projects=j.projects;
if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
if(curProjId===p.id)curProjName=name;
saveLocalTree();renderProjects();closeModal();toast(j.shared_project?'Projeto atualizado e compartilhado: '+name:'Projeto atualizado: '+name);
}
}catch(e){
toast('Erro ao salvar: '+(e&&e.message?e.message:String(e)));
}finally{const b=$('projEditSave');if(b)b.disabled=false}
}
async function deleteProjectPrompt(p,isShared){
if(!drv.connected){toast('Conecte o Google Drive primeiro');return}
if(!await qConfirm('Excluir o projeto "'+(p.name||'Projeto')+'"?','Excluir',true))return;
try{
const body={action:'project_delete',client_id:CID};
if(isShared){body.project_id=p.id;if(p.drive_folder_id)body.drive_folder_id=p.drive_folder_id;}
else{body.drive_folder_id=p.id;}
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const j=await safeJson(r);
if(j.ok){
if(Array.isArray(j.projects))projects=j.projects;
else if(!isShared)projects=(projects||[]).filter(x=>x.id!==p.id);
if(Array.isArray(j.shared_projects))sharedProjects=j.shared_projects;
else if(isShared)sharedProjects=(sharedProjects||[]).filter(x=>x.id!==p.id);
if(curSharedProjId===p.id)exitSharedProject();
else if(curProjId===p.id){curProjId=null;curProjName='';}
saveLocalTree();renderProjects();toast('Projeto removido');
}else toast('Erro: '+(j.error||'falha ao excluir'));
}catch(e){toast('Falha ao excluir projeto')}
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
if(Array.isArray(j.tickets)){tickets=mergeTicketLists(tickets,j.tickets);saveLocalTickets(tickets);renderTickets();}
netNormalize();
saveLocalTree();renderSessions();renderProjects();renderNetwork();renderBluetooth();renderTickets();
}
}catch(e){}
}
function netNormalize(){
if(!netData||typeof netData!=='object')netData={consent:false,devices:[]};
if(!Array.isArray(netData.devices))netData.devices=[];
if(!Array.isArray(netData.client_devices))netData.client_devices=[];
if(!netData.bluetooth)netData.bluetooth={pin:'1234',devices:[]};
if(!Array.isArray(netData.bluetooth.devices))netData.bluetooth.devices=[];
return netData;
}
let netCtx=null,netStop=false,netViewScope='',netLocalAgent={online:false,checked:false,status:null,network:null,error:''};
const NET_AGENT_BASE='http://127.0.0.1:8775';
function netIsRemote(){return !!(netCtx&&netCtx.same_network===false);}
function netClientDevices(){return Array.isArray(netData.client_devices)?netData.client_devices:[];}
function netHomeDevices(){return Array.isArray(netData.devices)?netData.devices:[];}
function netCurrentScope(){if(!netIsRemote())return 'esp32';return netViewScope==='esp32'?'esp32':'client';}
function netActiveDevices(){return netCurrentScope()==='client'?netClientDevices():netHomeDevices();}
function netScopeLabel(scope){
const sc=scope||netCurrentScope();
if(!netIsRemote())return 'Rede do ESP32 (mesma rede)';
return sc==='client'?'Rede atual (dispositivo)':'Rede de casa (ESP32)';
}
function netActiveSubnet(){
if(netCurrentScope()==='client'){
const n=(netData.client_network&&netData.client_network.subnet)||(netLocalAgent.network&&netLocalAgent.network.subnet)||(netCtx&&netCtx.client_subnet)||'';
return n;
}
return (netCtx&&netCtx.esp_subnet)||(netData.subnets&&netData.subnets[0])||'';
}
function netActiveLastScan(){
if(netCurrentScope()==='client')return netData.client_last_scan_at||'';
return netData.last_scan_at||'';
}
function netSetDevices(scope,arr){
if(scope==='client')netData.client_devices=arr;
else netData.devices=arr;
}
function netSetScope(scope){
if(!netIsRemote())return;
netViewScope=scope==='esp32'?'esp32':'client';
if(niSelectedIp&&!netActiveDevices().some(d=>d.ip===niSelectedIp))niSelectedIp='';
renderNetwork();renderNetCtx();syncScannerUi();
if($('pNetIntel')&&$('pNetIntel').classList.contains('on'))renderNetIntel();
}
function netToggleScope(){
if(!netIsRemote())return;
netSetScope(netCurrentScope()==='client'?'esp32':'client');
}
async function netAgentFetch(path,opt,timeoutMs){
const ctrl=(typeof AbortController!=='undefined')?new AbortController():null;
const timer=ctrl?setTimeout(function(){try{ctrl.abort()}catch(e){}},timeoutMs||8000):null;
try{
const r=await fetch(NET_AGENT_BASE+path,Object.assign({method:'GET',cache:'no-store',signal:ctrl?ctrl.signal:undefined},opt||{}));
const j=await r.json().catch(function(){return null});
if(!r.ok)return {ok:false,error:(j&&j.error)||('HTTP '+r.status)};
return j||{ok:false,error:'resposta vazia'};
}catch(e){
return {ok:false,error:String((e&&e.message)||e||'falha ao conectar')};
}finally{if(timer)clearTimeout(timer);}
}
async function netCheckLocalAgent(showToast){
const j=await netAgentFetch('/status',null,2500);
netLocalAgent.checked=true;
if(j&&j.ok){
netLocalAgent.online=true;netLocalAgent.status=j;netLocalAgent.error='';
if(showToast)toast('Agente local de rede conectado ('+NET_AGENT_BASE+')');
}else{
netLocalAgent.online=false;netLocalAgent.status=null;
netLocalAgent.error=(j&&j.error)||'agente local offline';
if(showToast)toast('Agente local de rede nao encontrado em '+NET_AGENT_BASE);
}
return netLocalAgent.online;
}
async function netLoadAgentNetwork(){
if(!netLocalAgent.online)return null;
const j=await netAgentFetch('/network',null,8000);
if(j&&j.ok){
netLocalAgent.network=j;
if(netIsRemote())netData.client_network=j;
return j;
}
return null;
}
async function refreshNetAgent(){
await loadNetContext(true);
await netCheckLocalAgent(true);
if(netLocalAgent.online)await netLoadAgentNetwork();
renderNetCtx();syncScannerUi();renderNetwork();
if($('pNetIntel')&&$('pNetIntel').classList.contains('on'))renderNetIntel();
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
const devs=netActiveDevices();
if(cnt)cnt.textContent=String(devs.length);
if(!box)return;
const parts=sbranchParts(box,false),head=parts.head,list=parts.list;
const ctx=document.createElement('div');
ctx.className='smeta';ctx.style.padding='4px 8px';
const scope=netCurrentScope();
const tgt=netActiveSubnet()||(netData.subnets&&netData.subnets[0])||'';
const mobCnt=devs.filter(d=>d.type==='mobile'||d.mac_random).length;
let ctxTxt;
if(netIsRemote()){
if(scope==='client'){
ctxTxt='Rede atual (dispositivo): '+(tgt?tgt+'.x':'--')+' | Celulares: '+mobCnt+' | agente local: '+(netLocalAgent.online?'online':'offline');
}else{
ctxTxt='Rede de casa (ESP32): '+(tgt?tgt+'.x':'--')+' | Celulares: '+mobCnt+' | voce esta em outra rede';
}
}else{
ctxTxt=tgt?('Rede: '+tgt+'.x | Celulares: '+mobCnt+' | '+(netData.consent?'scanner autom\u00e1tico':'scanner manual')):'Scanner da rede do usu\u00e1rio';
}
ctx.textContent=ctxTxt;
head.appendChild(ctx);
const scanBtn=document.createElement('button');
scanBtn.className='sadd';scanBtn.type='button';
scanBtn.innerHTML='<span>'+(netScanning?'&#8987; Varredura em andamento...':(netIsRemote()?'&#128269; Gerenciar scanner ('+(scope==='client'?'rede atual':'rede de casa')+')':'&#128269; Gerenciar scanner da rede'))+'</span>';
scanBtn.onclick=()=>openNetDiscovery();
head.appendChild(scanBtn);
if(netIsRemote()){
const scBtn=document.createElement('button');
scBtn.className='sadd';scBtn.type='button';
scBtn.innerHTML='<span>&#128260; '+(scope==='client'?'Ver rede de casa (ESP32)':'Ver rede atual (dispositivo)')+'</span>';
scBtn.onclick=netToggleScope;
head.appendChild(scBtn);
}
if(netScanning){
const stopBtn=document.createElement('button');
stopBtn.className='sadd';stopBtn.type='button';
stopBtn.innerHTML='<span>&#9209; Parar varredura</span>';
stopBtn.onclick=stopScanner;
head.appendChild(stopBtn);
}
const dlnaBtn=document.createElement('button');
dlnaBtn.className='sadd';dlnaBtn.type='button';
dlnaBtn.innerHTML='<span>&#128250; Plug-and-Play DLNA/UPnP</span>';
dlnaBtn.onclick=runDlnaOnly;
head.appendChild(dlnaBtn);
const intelBtn=document.createElement('button');
intelBtn.className='sadd';intelBtn.type='button';
intelBtn.innerHTML='<span>&#129504; Intelig&ecirc;ncia de Rede</span>';
intelBtn.onclick=openNetIntel;
head.appendChild(intelBtn);
const addBtn=document.createElement('button');
addBtn.className='sadd';addBtn.type='button';
addBtn.innerHTML='<span>+ Adicionar IP manual</span>';
addBtn.onclick=()=>openManualDeviceModal();
head.appendChild(addBtn);
const wifiBtn=document.createElement('button');
wifiBtn.className='sadd';wifiBtn.type='button';
wifiBtn.innerHTML='<span>&#128225; Diagn&oacute;stico Wi-Fi (pot&ecirc;ncia / canal / WPA3)</span>';
wifiBtn.onclick=openWifiDiag;
head.appendChild(wifiBtn);
if(!devs.length){
const emp=document.createElement('div');emp.className='smeta';emp.style.padding='4px 8px';
emp.textContent=netIsRemote()?(scope==='client'?'Nenhum equipamento na rede atual. Inicie a varredura pelo dispositivo (agente local).':'Nenhum equipamento da rede de casa catalogado.'):'Nenhum equipamento encontrado na rede do usu\u00e1rio';
list.appendChild(emp);
return;
}
devs.forEach(d=>{
const row=document.createElement('div');
row.className='sit';
const extra=(d.os_guess?(' | '+d.os_guess+(d.confidence?' ('+d.confidence+'%)':'')):'')+(d.mac_random?' | MAC Privado':'');
row.title=(d.hostname||d.ip)+' ('+d.ip+(d.vendor?' | '+d.vendor:'')+(d.mac?' | '+d.mac:'')+extra+') - clique para auditar';
const ic=document.createElement('span');
ic.innerHTML=netIcon(d.type);ic.style.flex='0 0 15px';ic.style.fontSize='11px';
const sp=document.createElement('span');
sp.textContent=(d.hostname||d.ip)+(d.os_guess?' ['+d.os_guess+']':'');
sp.onclick=()=>inspectDevice(d.ip);
const ed=document.createElement('button');
ed.className='sdel';ed.type='button';ed.title='Editar IP / faixa de portas / credenciais';ed.innerHTML='&#9881;';
ed.onclick=(ev)=>{ev.stopPropagation();openManualDeviceModal(d)};
const del=document.createElement('button');
del.className='sdel danger';del.type='button';del.title='Remover dispositivo';del.innerHTML='&#128465;';
del.onclick=(ev)=>{ev.stopPropagation();removeNetDevice(d.ip)};
row.appendChild(ic);row.appendChild(sp);row.appendChild(ed);row.appendChild(del);
list.appendChild(row);
});
}
async function saveNetworkDrive(){
saveLocalTree();
if(!drv.connected)return;
try{
const payload={action:'save_network',client_id:CID,network:netCompactData()};
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
const j=await safeJson(r);
if(j&&j.ok===false)console.warn('save_network:',j.error||'falha ao salvar');
}catch(e){}
}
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
h+='<div class="frow"><div class="fl"><b>Rede de casa (ESP32)</b><span>ESP32 em '+esc(netCtx.esp_ip||'-')+' &middot; gateway '+esc(netCtx.gateway||'-')+' &middot; Wi-Fi '+esc(netCtx.ssid||'-')+'</span></div><div class="fc"><b>'+(netCtx.esp_subnet?esc(netCtx.esp_subnet)+'.x':'--')+'</b></div></div>';
if(same){
h+='<div class="pcard"><b>Scanner desta rede</b><span>Voc&ecirc; est&aacute; na mesma rede do ESP32: a varredura de LAN e o diagn&oacute;stico Wi-Fi usam o ESP32 normalmente.</span></div>';
}else{
if(netCtx.scanner_note)h+='<div class="pcard"><b>Onde cada an&aacute;lise acontece</b><span>'+esc(netCtx.scanner_note)+'</span></div>';
else h+='<div class="pcard"><b>Onde cada an&aacute;lise acontece</b><span>O scanner do ESP32 cobre apenas a rede de casa ('+(netCtx.esp_subnet?esc(netCtx.esp_subnet)+'.x':'rede local do ESP32')+'). Para analisar a rede onde voc&ecirc; est&aacute; ('+esc(cli)+'), use o agente local no dispositivo que est&aacute; acessando.</span></div>';
const ag=netLocalAgent;
if(ag.online){
const n=ag.network||{};
h+='<div class="pcard" style="border-left:3px solid #16a34a"><b>Agente local de rede: online</b><span>'+esc(NET_AGENT_BASE)+' &middot; '+esc((ag.status&&ag.status.hostname)||n.hostname||'este dispositivo')+' &middot; '+(n.interface?esc(n.interface):'interface nao informada')+'</span></div>';
h+='<div class="frow"><div class="fl"><b>Rede atual medida pelo dispositivo</b><span>IP '+esc(n.local_ip||'-')+' &middot; gateway '+esc(n.gateway||'-')+' &middot; m&aacute;scara '+esc(n.mask||'-')+' &middot; MAC '+esc(n.mac||'-')+'</span></div><div class="fc"><b>'+(n.subnet?esc(n.subnet)+'.x':'--')+'</b></div></div>';
if(n.ssid||n.wifi_connected)h+='<div class="frow"><div class="fl"><b>Wi-Fi atual do dispositivo</b><span>SSID '+esc(n.ssid||'-')+(n.wifi_error?' &middot; varredura Wi-Fi bloqueada: '+esc(n.wifi_error):'')+'</span></div><div class="fc"><b>'+(n.wifi_connected?'conectado':'sem Wi-Fi')+'</b></div></div>';
if(n.wifi_hint)h+='<div class="pcard"><b>Dica para o Windows</b><span>'+esc(n.wifi_hint)+'</span></div>';
h+='<div class="btnrow" style="margin:8px 0 0"><button class="act ghost" type="button" onclick="netSetScope(\'client\')">Ver rede atual (dispositivo)</button><button class="act ghost" type="button" onclick="netSetScope(\'esp32\')">Ver rede de casa (ESP32)</button><button class="act ghost" type="button" onclick="refreshNetAgent()">Atualizar agente local</button></div>';
}else{
h+='<div class="pcard" style="border-left:3px solid #d97706"><b>Agente local de rede: '+(ag.checked?'offline':'nao verificado')+'</b><span>O navegador n&atilde;o consegue varrer Wi-Fi nem ARP/portas da rede local sozinho. Execute o agente no dispositivo que est&aacute; acessando:<br><code>python ferramentas/network-local-agent.py --port 8775</code><br>ou, no Windows, <code>ferramentas/iniciar-network-local-agent.bat</code>. Depois clique em <b>Verificar agente local</b>. No Windows, ative Localiza&ccedil;&atilde;o e, se necess&aacute;rio, execute como administrador para o <code>netsh wlan</code>.</span></div>';
if(ag.error)h+='<div class="pcard"><b>Detalhe do erro</b><span>'+esc(ag.error)+'</span></div>';
h+='<div class="btnrow" style="margin:8px 0 0"><button class="act" type="button" onclick="refreshNetAgent()">Verificar agente local</button><button class="act ghost" type="button" onclick="netSetScope(\'esp32\')">Ver rede de casa (ESP32)</button></div>';
}
}
if(isV6&&!confirmed){
h+='<div class="pcard"><b>Por que n&atilde;o confirmo automaticamente</b><span>Seu navegador chega pelo IPv6 p&uacute;blico da operadora e este ESP32 s&oacute; reporta o IPv4 p&uacute;blico do roteador, ent&atilde;o a compara&ccedil;&atilde;o direta n&atilde;o fecha. Na pr&aacute;tica, a varredura cobre <b>'+esc(netCtx.esp_subnet||'')+'.x</b>, que &eacute; a rede onde este ESP32 est&aacute; &mdash; a sua rede local.</span></div>';
}
box.innerHTML=h;
}
function syncScannerUi(){
const t=$('netToggleBtn');
if(t)t.textContent=netData.consent?'Ativado':'Desativado';
const remote=netIsRemote(),scope=netCurrentScope();
const s=$('netStopBtn');if(s)s.disabled=!netScanning||(remote&&scope==='client');
const b=$('netConsentBtn');
if(b){
b.disabled=netScanning;
if(remote&&scope==='client'){
b.textContent=netScanning?'Varredura em andamento...':(netLocalAgent.online?'Iniciar varredura (rede atual)':'Verificar agente local');
}else if(remote&&scope==='esp32'){
b.textContent=netScanning?'Varredura em andamento...':'Escanear rede de casa (ESP32)';
}else{
b.textContent=netScanning?'Varredura em andamento...':'Iniciar varredura';
}
}
const d=$('netDepth');
if(d){d.value=netData.depth||'full';d.disabled=netScanning||(remote&&scope==='client');}
const sub=$('netSubnets');
if(sub){
sub.disabled=netScanning||(remote&&scope==='client');
if(remote&&scope==='client'){
const a=netAutoSubnets();
sub.value=a.join(', ');
}
}
const agBtn=$('netAgentBtn');if(agBtn)agBtn.style.display=remote?'':'none';
const homeBtn=$('netHomeScanBtn');if(homeBtn)homeBtn.style.display=remote?'':'none';
const hint=$('netSubnetsHint');
if(hint)hint.innerHTML=remote&&scope==='client'?'Rede atual detectada pelo agente local no dispositivo. A rede de casa do ESP32 fica separada.':'Rede atual medida pelo dispositivo (agente local) ou rede de casa do ESP32. Ex.: <code>192.168.0</code>';
}
function readSubnets(){
if(netIsRemote()&&netCurrentScope()==='client')return netAutoSubnets();
const raw=($('netSubnets')?$('netSubnets').value:'').split(/[,;\s]+/).map(s=>s.trim()).filter(Boolean);
return raw.length?raw:netAutoSubnets();
}
async function openNetDiscovery(){
if(netScanning){toast('Varredura j\u00e1 em andamento...');return}
gMsg('netScanProg','',false);
openPanel('pNetConsent');
renderNetCtx();syncScannerUi();
await loadNetContext(true);
if(netIsRemote()){
if(!netViewScope)netViewScope='client';
await netCheckLocalAgent(false);
if(netLocalAgent.online)await netLoadAgentNetwork();
}
renderNetCtx();renderNetwork();
const subEl=$('netSubnets');
if(subEl){
const auto=netIsRemote()?netAutoSubnets():((netData.subnets&&netData.subnets.length)?netData.subnets:netAutoSubnets());
subEl.value=auto.join(', ');
subEl.dataset.inited='1';
}
syncScannerUi();
}
async function toggleScanner(){
netData.consent=!netData.consent;
await saveNetworkDrive();syncScannerUi();
toast(netData.consent?'Scanner autom\u00e1tico ativado':'Scanner autom\u00e1tico desativado');
if(netData.consent){
await loadNetContext(false);
if(netIsRemote()){
const ok=await netCheckLocalAgent(false);
if(!ok){toast('Agente local offline: ative-o para escanear a rede atual');renderNetCtx();syncScannerUi();return}
await netLoadAgentNetwork();
runNetworkDiscovery(false,{target:'client'});
}else{
netData.subnets=readSubnets();runNetworkDiscovery(false,{target:'esp32'});
}
}
}
async function startScanner(){
await loadNetContext(false);
if(netIsRemote()){
if(!netViewScope)netViewScope='client';
if(netCurrentScope()==='client'){
if(!netLocalAgent.online){
await netCheckLocalAgent(false);
if(netLocalAgent.online)await netLoadAgentNetwork();
}
if(!netLocalAgent.online){
renderNetCtx();syncScannerUi();
toast('Agente local offline. Execute ferramentas/network-local-agent.py (porta 8775) neste dispositivo.');
return;
}
netData.consent=true;
netData.subnets=netAutoSubnets();
netData.depth='full';
await saveNetworkDrive();
runNetworkDiscovery(false,{target:'client'});
return;
}
netData.consent=true;
netData.subnets=readSubnets();
netData.depth=($('netDepth')?$('netDepth').value:'full');
await saveNetworkDrive();
runNetworkDiscovery(false,{target:'esp32'});
return;
}
netData.consent=true;
netData.subnets=readSubnets();
netData.depth=($('netDepth')?$('netDepth').value:'full');
await saveNetworkDrive();
runNetworkDiscovery(false,{target:'esp32'});
}
async function startHomeScan(){
if(netScanning){toast('Varredura j\u00e1 em andamento...');return}
await loadNetContext(true);
if(!netIsRemote()){netSetScope('esp32');return startScanner()}
const ok=await qConfirm('Escanear a rede de casa pelo ESP32 ('+((netCtx&&netCtx.esp_subnet)||'rede local do ESP32')+'.x)? Voc\u00ea est\u00e1 em outra rede; esta a\u00e7\u00e3o n\u00e3o mede a rede onde voc\u00ea est\u00e1.','Escanear rede de casa',false);
if(!ok)return;
netViewScope='esp32';
renderNetCtx();syncScannerUi();renderNetwork();
const subEl=$('netSubnets');
if(subEl)subEl.value=(netCtx&&netCtx.esp_subnet)?netCtx.esp_subnet:'';
netData.consent=true;
netData.subnets=readSubnets();
netData.depth=($('netDepth')?$('netDepth').value:'full');
await saveNetworkDrive();
runNetworkDiscovery(false,{target:'esp32'});
}
function stopScanner(){
if(!netScanning){toast('Nenhuma varredura em andamento');return}
netStop=true;
gMsg('netScanProg','Parando ap\u00f3s o bloco atual...',true);
}
async function runDlnaOnly(){
if(netScanning){toast('Aguarde a varredura atual');return}
await loadNetContext(false);
const remoteClient=netIsRemote()&&netCurrentScope()==='client';
netScanning=true;renderNetwork();syncScannerUi();
toast(remoteClient?'Buscando dispositivos DLNA / UPnP na rede atual (agente local)...':'Buscando dispositivos DLNA / UPnP (TVs, roteadores, m\u00eddia)...');
try{
if(remoteClient){
if(!netLocalAgent.online)await netCheckLocalAgent(false);
if(!netLocalAgent.online){
const msg='Agente local offline. Execute ferramentas/network-local-agent.py (porta 8775) neste dispositivo.';
gMsg('netScanProg',msg,false);toast(msg);
netScanning=false;renderNetwork();syncScannerUi();return;
}
const j=await netAgentFetch('/dlna',null,20000);
if(j&&j.ok&&Array.isArray(j.devices)){
const byIp=new Map(netClientDevices().map(d=>[d.ip,d]));
const prevByKey=new Map(netClientDevices().map(d=>[netDevKey(d),Object.assign({},d)]));
j.devices.forEach(d=>{
const m=netMergeFound(byIp,d,'dlna',prevByKey);
if(m){m.source='client-local-agent';m.network_scope='client';}
});
netData.client_devices=Array.from(byIp.values());
netData.client_last_scan_at=netNowIso();
netData.client_scan_count=netData.client_devices.length;
await saveNetworkDrive();renderNetwork();
const msg='DLNA/UPnP (rede atual): '+j.devices.length+' dispositivo(s) Plug-and-Play encontrado(s).';
gMsg('netScanProg',msg,true);toast(msg);
}else toast('DLNA (rede atual): '+((j&&j.error)||'nenhum dispositivo respondeu'));
}else{
const r=await qFetch('/api/net/dlna',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true})});
const j=await safeJson(r);
if(j.ok&&Array.isArray(j.devices)){
const byIp=new Map((netData.devices||[]).map(d=>[d.ip,d]));
const prevByKey=new Map((netData.devices||[]).map(d=>[netDevKey(d),Object.assign({},d)]));
j.devices.forEach(d=>{
const m=netMergeFound(byIp,d,'dlna',prevByKey);
if(m)m.network_scope='esp32';
});
netData.devices=Array.from(byIp.values());
await saveNetworkDrive();renderNetwork();
const msg='DLNA/UPnP'+(netIsRemote()?' (rede de casa)':'')+': '+j.devices.length+' dispositivo(s) Plug-and-Play encontrado(s).';
gMsg('netScanProg',msg,true);toast(msg);
}else toast('DLNA: '+(j.error||'nenhum dispositivo respondeu'));
}
}catch(e){toast('Falha DLNA: '+e)}
netScanning=false;renderNetwork();syncScannerUi();
}
function netAutoSubnets(){
const out=[];
if(netCtx){
if(netIsRemote()){
if(netCurrentScope()==='client'){
const n=(netData.client_network&&netData.client_network.subnet)||(netLocalAgent.network&&netLocalAgent.network.subnet)||netCtx.client_subnet||'';
if(n)out.push(n);
return out;
}
if(netCtx.esp_subnet)out.push(netCtx.esp_subnet);
return out;
}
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
if(netIsRemote()){
const ok=await netCheckLocalAgent(false);
if(!ok)return;
await netLoadAgentNetwork();
await runNetworkDiscovery(true,{target:'client'});
return;
}
const auto=netAutoSubnets();
if(auto.length&&(!netData.subnets||!netData.subnets.length)){
netData.subnets=auto;
if($('netSubnets')){$('netSubnets').value=auto.join(', ');$('netSubnets').dataset.inited='1'}
}
await runNetworkDiscovery(true,{target:'esp32'});
}
async function runClientNetworkDiscovery(silent){
if(netScanning)return;
netScanning=true;netStop=false;renderNetwork();syncScannerUi();
if(!silent&&$('netConsentBtn'))$('netConsentBtn').disabled=true;
try{
if(!netLocalAgent.online)await netCheckLocalAgent(false);
if(!netLocalAgent.online){
const msg='Agente local offline. Execute ferramentas/network-local-agent.py (porta 8775) no dispositivo que esta acessando.';
if(!silent){gMsg('netScanProg',msg,false);toast(msg);}
netScanning=false;renderNetwork();syncScannerUi();return;
}
if(!silent)gMsg('netScanProg','Consultando o agente local na rede atual (DLNA/UPnP + ARP/ping sweep)...',true);
const res=await Promise.all([
netAgentFetch('/dlna',null,20000),
netAgentFetch('/lan/scan',null,45000)
]);
const dj=res[0]||{},lj=res[1]||{};
if(!lj.ok){
const msg='Falha no agente local (/lan/scan): '+((lj&&lj.error)||'erro');
if(!silent){gMsg('netScanProg',msg,false);toast(msg);}
netScanning=false;renderNetwork();syncScannerUi();return;
}
const byIp=new Map(netClientDevices().map(d=>[d.ip,d]));
const prevByKey=new Map(netClientDevices().map(d=>[netDevKey(d),Object.assign({},d)]));
const foundKeys=new Set();
const scanStartIso=netNowIso();
if(dj.ok&&Array.isArray(dj.devices)){
dj.devices.forEach(d=>{
const m=netMergeFound(byIp,d,'dlna',prevByKey);
if(m){m.source='client-local-agent';m.network_scope='client';foundKeys.add(netDevKey(m));}
});
}
if(Array.isArray(lj.devices)){
lj.devices.forEach(d=>{
const m=netMergeFound(byIp,d,'scan',prevByKey);
if(m){m.source='client-local-agent';m.network_scope='client';foundKeys.add(netDevKey(m));}
});
}
const netInfo=lj.network||netLocalAgent.network||netData.client_network||null;
const subnet=(netInfo&&netInfo.subnet)||(netCtx&&netCtx.client_subnet)||'';
const subs=subnet?[subnet]:[];
Array.from(byIp.values()).forEach(d=>{
if(foundKeys.has(netDevKey(d)))return;
if(subs.length&&!netIpInSubnets(d.ip,subs))return;
if(d.online!==false){
d.online=false;d.status='offline';
netPushEvent(d,'offline','Dispositivo nao respondeu na varredura da rede atual','IP '+d.ip);
}
});
const list=Array.from(byIp.values()).sort((a,b)=>{
const pa=String(a.ip||'').split('.').map(Number),pb=String(b.ip||'').split('.').map(Number);
return ((pa[2]||0)-(pb[2]||0))||((pa[3]||0)-(pb[3]||0));
});
netData.client_devices=list;
if(netInfo)netData.client_network=netInfo;
netData.client_last_scan_at=netNowIso();
netData.client_scan_count=list.length;
netData.client_last_scan_new=list.filter(d=>Array.isArray(d.events)&&d.events.some(e=>e.type==='new_device'&&String(e.ts||'')>=scanStartIso)).length;
await saveNetworkDrive();
renderNetwork();
const fim=netStop?'Varredura interrompida.':'Concluido!';
const msg=fim+' '+list.length+' equipamento(s) na rede atual ('+(subnet?subnet+'.x':'rede do dispositivo')+') medido(s) pelo agente local. Salvo no Google Drive.';
if(!silent){gMsg('netScanProg',msg,true);toast(fim+' '+list.length+' equipamento(s) na rede atual');}
}catch(err){
if(!silent)gMsg('netScanProg','Falha durante a varredura da rede atual: '+err,false);
}
netScanning=false;netStop=false;
if($('netConsentBtn'))$('netConsentBtn').disabled=false;
renderNetwork();syncScannerUi();
}
async function runNetworkDiscovery(silent,opts){
if(netScanning)return;
await loadNetContext(false);
const target=(opts&&opts.target)||(netIsRemote()?netCurrentScope():'esp32');
if(netIsRemote()&&target==='client')return runClientNetworkDiscovery(silent);
if(netIsRemote()&&!(opts&&opts.target==='esp32')){
if(!silent)toast('Voce esta em outra rede: use o agente local para a rede atual ou escolha explicitamente a rede de casa.');
return;
}
netScanning=true;netStop=false;renderNetwork();syncScannerUi();
if(!silent&&$('netConsentBtn'))$('netConsentBtn').disabled=true;
const subs=readSubnets();
const depth=(!silent&&$('netDepth')?$('netDepth').value:(netData.depth||'full'));
netData.subnets=subs;netData.depth=depth;
const byIp=new Map((netData.devices||[]).map(d=>[d.ip,d]));
const prevByKey=new Map((netData.devices||[]).map(d=>[netDevKey(d),Object.assign({},d)]));
const foundKeys=new Set();
const scanStartIso=netNowIso();
let foundNow=0;
try{
{
if(!silent)gMsg('netScanProg','Buscando dispositivos Plug-and-Play DLNA / UPnP (SSDP)...',true);
const dr=await qFetch('/api/net/dlna',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true})});
const dj=await safeJson(dr);
if(dj.ok&&Array.isArray(dj.devices)){
dj.devices.forEach(d=>{
const m=netMergeFound(byIp,d,'dlna',prevByKey);
if(m){m.network_scope='esp32';foundKeys.add(netDevKey(m));}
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
const m=netMergeFound(byIp,d,'scan',prevByKey);
if(m){m.network_scope='esp32';foundKeys.add(netDevKey(m));}
foundNow++;
});
netData.devices=Array.from(byIp.values());
renderNetwork();
}
}
}
// Dispositivos conhecidos que nao responderam nesta varredura ficam offline
// (nao sao excluidos) e geram evento para analise de alteracoes.
Array.from(byIp.values()).forEach(d=>{
if(foundKeys.has(netDevKey(d)))return;
if(!netIpInSubnets(d.ip,subs))return;
if(d.online!==false){
d.online=false;d.status='offline';
netPushEvent(d,'offline','Dispositivo n\u00e3o respondeu na varredura','IP '+d.ip);
}
});
netData.devices=Array.from(byIp.values()).sort((a,b)=>{
const pa=String(a.ip||'').split('.').map(Number),pb=String(b.ip||'').split('.').map(Number);
return ((pa[2]||0)-(pb[2]||0))||((pa[3]||0)-(pb[3]||0));
});
netData.last_scan_at=netNowIso();
netData.last_scan_count=netData.devices.length;
netData.last_scan_new=netData.devices.filter(d=>Array.isArray(d.events)&&d.events.some(e=>e.type==='new_device'&&String(e.ts||'')>=scanStartIso)).length;
await saveNetworkDrive();
renderNetwork();
const fim=netStop?'Varredura interrompida.':'Conclu\u00eddo!';
const scopeMsg=netIsRemote()?' na rede de casa (ESP32)':' na rede do usu\u00e1rio';
gMsg('netScanProg',fim+' '+netData.devices.length+' equipamento(s)'+scopeMsg+' ('+subs.map(s=>s+'.x').join(', ')+'). Salvo no Google Drive.',true);
toast(fim+' '+netData.devices.length+' equipamento(s)'+scopeMsg);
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
const devs=netActiveDevices().slice();
const scope=netCurrentScope();
const idx=devs.findIndex(x=>x.ip===ip);
const obj=Object.assign({},idx>=0?devs[idx]:{},{ip,hostname:hn,snmp_community:snmp,port_range,user,pass,manual:true,online:true,network_scope:scope});
if(idx>=0)devs[idx]=obj;else devs.push(obj);
netSetDevices(scope,devs);
await saveNetworkDrive();
renderNetwork();closeModal();
toast('Hardware salvo no Drive: '+hn);
if(andInspect)inspectDevice(ip);
}
async function removeNetDevice(ip){
if(!await qConfirm('Remover '+ip+' da lista de rede?','Remover',true))return;
const scope=netCurrentScope();
netSetDevices(scope,netActiveDevices().filter(d=>d.ip!==ip));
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
await loadNetContext(false);
const scope=netCurrentScope();
const dev=netActiveDevices().find(d=>d.ip===ip)||{ip,hostname:ip,snmp_community:'public'};
const label=dev.hostname||dev.ip;
let rStart=0,rEnd=0;
const rm=String(dev.port_range||'').match(/^(\d+)\s*[-:]\s*(\d+)$/);
if(rm){rStart=parseInt(rm[1],10);rEnd=parseInt(rm[2],10);}
const collector=scope==='client'?'agente local (rede atual)':'ESP32-S3';
const t=add('bot typing','Nova sess\u00e3o criada! Auditando profundamente '+label+' ('+ip+') via '+collector+': 60 portas TCP, UDP, SNMP, Windows Update/desempenho e seguran\u00e7a...');
busy=true;$('btn').disabled=true;
try{
let info;
if(scope==='client'){
if(!netLocalAgent.online)await netCheckLocalAgent(false);
if(!netLocalAgent.online){
t.remove();add('err','Agente local offline. Execute ferramentas/network-local-agent.py (porta 8775) no dispositivo que esta acessando para auditar '+ip+'.');
busy=false;$('btn').disabled=false;return;
}
info=await netAgentFetch('/inspect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ip:ip})},30000);
}else{
const r=await qFetch('/api/net/inspect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
ip:ip,snmp_community:dev.snmp_community||'public',user:dev.user||'',pass:dev.pass||'',range_start:rStart,range_end:rEnd
})});
info=await safeJson(r);
}
if(!info||!info.ok){
t.remove();add('err','Falha ao inspecionar '+ip+': '+((info&&info.error)||'erro'));
busy=false;$('btn').disabled=false;return;
}
const merged=niApplyAudit(ip,dev,info,scope);
saveNetworkDrive();renderNetwork();
if(info.auth_required&&!dev.user){
toast(merged.hostname+' solicita login/senha (clique na engrenagem para salvar no Drive)');
}
t.textContent='Coleta conclu\u00edda! Gerando relat\u00f3rio com gr\u00e1ficos, desempenho, Windows Update e seguran\u00e7a...';
const fullContext={device:merged,audit:info};
const auditPrompt='Elabore um RELAT\u00d3RIO T\u00c9CNICO DE AUDITORIA DE REDE, DESEMPENHO E SEGURAN\u00c7A (defensivo, profundo e em portugu\u00eas UTF-8 impec\u00e1vel) para o hardware @'+netSlug(merged)+' ('+merged.ip+'). Inclua obrigatoriamente:\n1. Identifica\u00e7\u00e3o e Apresenta\u00e7\u00e3o de Desempenho do Equipamento (Hostname, IP, MAC, Fabricante, Tipo, tempo de varredura scan_ms, SNMP sysUpTime; se audit.windows.agent_available=true informe OS/build, uptime_hours, CPU %, RAM usada/total e uso de discos).\n2. Status do Windows Update (se is_windows=true ou audit.windows existir: informe claramente se est\u00e1 100% atualizado ou liste TODOS os updates pendentes com KB, t\u00edtulo, severidade e rein\u00edcio; se agent_available=false, explique como ativar ferramentas/win-update-agent.ps1 na porta 8768).\n3. Gr\u00e1ficos obrigat\u00f3rios usando blocos ```chart com JSON {"type":"bar"|"doughnut","title":"...","labels":[...],"values":[...]} (um gr\u00e1fico de Seguran\u00e7a/Portas/Alertas e um de Desempenho se houver m\u00e9tricas).\n4. Tabela Markdown de TODAS as portas abertas TCP/UDP, servi\u00e7os expostos, cabe\u00e7alhos HTTP e Problemas Consultados.\n5. Plano pr\u00e1tico de corre\u00e7\u00e3o e seguran\u00e7a de rede (ALTO/M\u00c9DIO/BAIXO).\nDados reais coletados pelo '+collector+':\n'+JSON.stringify(fullContext);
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
let lastWifiDiag=null,lastWifiDiagSource='',clientWifiDiag=null,clientWifiAt=0;
async function openWifiDiag(){
openPanel('pWifiDiag');
await loadNetContext(true);
if(netIsRemote()&&!netLocalAgent.checked)await netCheckLocalAgent(false);
const need=!lastWifiDiag||(netIsRemote()&&lastWifiDiagSource!=='client-local-agent')||(!netIsRemote()&&lastWifiDiagSource==='client-local-agent');
if(need)runWifiDiag(false);else $('wifiDiagBody').innerHTML=renderWifiDiagBody(lastWifiDiag,lastWifiDiagSource);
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
if(netCtx){
if(netIsRemote()){
const n=netLocalAgent.network||{};
h+='<div class="frow"><div class="fl"><b>Onde voce esta (contexto)</b><span>Acesso remoto: sua rede atual e '+(netCtx.client_subnet?esc(netCtx.client_subnet)+'.x':esc(netCtx.client_ip||'nao identificada'))+'; o ESP32 esta na rede de casa '+(netCtx.esp_subnet?esc(netCtx.esp_subnet)+'.x':'-')+'.</span></div><div class="fc"><b>'+(netLocalAgent.online?'agente local online':'agente local offline')+'</b></div></div>';
if(netLocalAgent.online&&(n.local_ip||n.ssid))h+='<div class="frow"><div class="fl"><b>Dispositivo que esta acessando</b><span>IP '+esc(n.local_ip||'-')+' | gateway '+esc(n.gateway||'-')+' | SSID '+esc(n.ssid||'-')+' | '+esc(n.interface||'')+'</span></div><div class="fc"><b>'+(n.subnet?esc(n.subnet)+'.x':'--')+'</b></div></div>';
}else{
h+='<div class="frow"><div class="fl"><b>Contexto de rede</b><span>Voce esta na mesma rede do ESP32 ('+(netCtx.esp_subnet?esc(netCtx.esp_subnet)+'.x':'-')+'). O ESP32 pode medir o espectro Wi-Fi desta rede.</span></div><div class="fc"><b>Mesma rede</b></div></div>';
}
}
return h;
}
function renderNetAgentMissing(kind,err){
const winHint=(netLocalAgent.network&&netLocalAgent.network.wifi_hint)||'';
const cli=(netCtx&&netCtx.client_subnet)?(netCtx.client_subnet+'.x'):((netCtx&&netCtx.client_ip)||'remota');
const esp=(netCtx&&netCtx.esp_subnet)?(netCtx.esp_subnet+'.x'):'-';
let h='<div class="pcard" style="border-left:3px solid #d97706"><b>Agente local de rede offline</b><span>Voce esta em outra rede ('+esc(cli)+'); o ESP32 esta na rede de casa ('+esc(esp)+'). O navegador nao consegue varrer Wi-Fi nem ARP/portas da rede local sozinho. Execute o agente no dispositivo que esta acessando:<br><code>python ferramentas/network-local-agent.py --port 8775</code><br>ou, no Windows, <code>ferramentas/iniciar-network-local-agent.bat</code>.<br>Depois clique em <b>Escanear agora</b> novamente.</span></div>';
if(winHint)h+='<div class="pcard"><b>Dica para o Windows</b><span>'+esc(winHint)+'</span></div>';
if(err)h+='<div class="pcard"><b>Detalhe</b><span>'+esc(err)+'</span></div>';
h+='<div class="btnrow" style="margin:8px 0 0"><button class="act" type="button" onclick="refreshNetAgent()">Verificar agente local</button><button class="act ghost" type="button" onclick="runWifiDiag(true)">Tentar novamente</button></div>';
return h;
}
function renderWifiDiagBody(j,source){
const own=j.own||{},cnt=j.counts||{},loads=Array.isArray(j.channel_load)?j.channel_load:[],loads5=Array.isArray(j.channel_load_5g)?j.channel_load_5g:[],aps=Array.isArray(j.aps)?j.aps:[],al=Array.isArray(j.alerts)?j.alerts:[];
const groups=Array.isArray(j.ssid_groups)?j.ssid_groups:[];
const isClient=source==='client-local-agent'||j.source==='client-local-agent';
const srcLabel=isClient?'Dispositivo que esta acessando (agente local)':'ESP32-S3 (rede de casa)';
const maxSc=Math.max(1,...loads.map(x=>Number(x.score||0)));
let h=renderPcNet();
h+='<div class="grp" style="margin:10px 0">';
const ownMeasured=own.measured!==false&&own.rssi!==null&&own.rssi!==undefined&&!!own.channel;
const ownTitle='Sua rede ('+srcLabel+'): '+esc(own.ssid||(isClient?((netLocalAgent.network&&netLocalAgent.network.ssid)||'-'):(st.ssid||'-')));
const ownSub='BSSID '+esc(own.bssid||'-')+' | Canal '+(own.channel||'-')+' | Criptografia <b>'+esc(own.enc||'-')+'</b>'+(ownMeasured?(' | ~'+(own.distance_m||1)+' m'):'');
const ownVal=ownMeasured?((own.rssi!==null&&own.rssi!==undefined?own.rssi:'-')+' dBm ('+(own.quality||0)+'% - '+esc(own.quality_label||'')+')'):'Nao medido';
h+='<div class="frow"><div class="fl"><b>'+ownTitle+'</b><span>'+ownSub+'</span></div><div class="fc"><b>'+ownVal+'</b></div></div>';
const scoreTxt=(j.score===null||j.score===undefined)?'Nao medido':(j.score+'/100');
h+='<div class="frow"><div class="fl"><b>Nota de saude &amp; seguranca Wi-Fi</b><span>'+esc(j.recommended_reason||'')+'</span></div><div class="fc"><b>'+scoreTxt+' | Canal ideal: '+(j.recommended_channel||'-')+(j.recommended_channel_5g?' / 5G '+(j.recommended_channel_5g):'')+'</b></div></div>';
h+='<div class="frow"><div class="fl"><b>Ambiente Wi-Fi ('+(j.aps_total||aps.length)+' redes detectadas)</b><span>WPA3: '+(cnt.wpa3||0)+' | WPA2: '+(cnt.wpa2||0)+' | Abertas: '+(cnt.open||0)+' | Ocultas: '+(cnt.hidden||0)+'</span></div><div class="fc"><span class="sub">'+(j.scan_ms||0)+' ms</span></div></div>';
h+='</div>';
if(j.wifi_error)h+='<div class="pcard" style="border-left:3px solid #d97706"><b>Varredura Wi-Fi indisponivel</b><span>'+esc(j.wifi_error)+(j.wifi_hint?'<br>'+esc(j.wifi_hint):'')+'</span></div>';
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
if(loads5.length){
h+='<div class="pcard"><b>Ocupacao por canal (5 GHz)</b><div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:8px">'+loads5.map(c=>'<span class="pill">Canal '+c.ch+': '+c.aps+' AP(s), carga '+c.score+(c.own?' (atual)':'')+(c.recommended?' (recomendado)':'')+'</span>').join('')+'</div></div>';
}
if(groups.length){
h+='<div class="pcard"><b>SSIDs ao alcance ('+groups.length+')</b><span>Todos os SSIDs vistos na rede atual do dispositivo, inclusive os que nao estao configurados neste computador. "BSSIDs" maior que 1 indica mesh, repetidor ou varios pontos do mesmo nome.</span></div>';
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
const bandTxt=a.band?(' ('+esc(a.band)+')'):'';
h+='<tr'+(a.own?' style="font-weight:700"':'')+'><td>'+esc(a.ssid)+(a.own?' (sua rede)':'')+'<br><span style="font-family:monospace;font-size:10px;opacity:.7">'+esc(a.bssid)+'</span></td><td>'+a.ch+bandTxt+'</td><td>'+a.rssi+' dBm ('+a.quality+'%)</td><td>'+esc(a.enc)+'</td><td style="font-size:11px">'+esc(tech)+'</td></tr>';
});
h+='</tbody></table></div>';
}
return h;
}
async function runWifiDiag(force){
const box=$('wifiDiagBody');if(!box)return;
await loadNetContext(false);
const remote=netIsRemote();
box.innerHTML='<p class="hint"><span class="spin"></span>'+(remote?'Consultando o agente local no dispositivo que esta acessando...':'Medindo canais 1 a 13 (2,4 GHz), potencia (RSSI), criptografia (WPA2/WPA3) e todos os SSIDs ao alcance...')+'</p>';
try{
if(remote){
if(!netLocalAgent.online)await netCheckLocalAgent(false);
if(!netLocalAgent.online){
lastWifiDiag=null;lastWifiDiagSource='';
box.innerHTML=renderPcNet()+renderNetAgentMissing('wifi',netLocalAgent.error);
return;
}
if(!force&&clientWifiDiag&&(Date.now()-clientWifiAt)<60000){
lastWifiDiag=clientWifiDiag;lastWifiDiagSource='client-local-agent';
box.innerHTML=renderWifiDiagBody(lastWifiDiag,'client-local-agent');
return;
}
const j=await netAgentFetch('/wifi/scan',null,30000);
if(!j||!j.ok){
lastWifiDiag=null;lastWifiDiagSource='';
box.innerHTML=renderPcNet()+renderNetAgentMissing('wifi',(j&&j.error)||'falha no agente local');
return;
}
clientWifiDiag=j;clientWifiAt=Date.now();
lastWifiDiag=j;lastWifiDiagSource='client-local-agent';
box.innerHTML=renderWifiDiagBody(j,'client-local-agent');
return;
}
const r=await qFetch('/api/wifi/diag?refresh='+(force?'1':'0'));
const j=await safeJson(r);
if(!j.ok){
lastWifiDiag=null;lastWifiDiagSource='';
box.innerHTML=renderPcNet()+'<div class="pcard"><b>Falha no diagnostico do espectro</b><span>'+esc(j.error||'erro ao escanear')+'</span></div>';
return;
}
lastWifiDiag=j;lastWifiDiagSource='esp32';
box.innerHTML=renderWifiDiagBody(j,'esp32');
}catch(e){
box.innerHTML='<div class="pcard"><b>Erro</b><span>'+esc(String(e))+'</span></div>';
}
}
async function analyzeWifiWithAI(){
if(busy){toast('Aguarde a resposta atual terminar');return}
await loadNetContext(false);
const remote=netIsRemote();
const need=!lastWifiDiag||(remote&&lastWifiDiagSource!=='client-local-agent')||(!remote&&lastWifiDiagSource!=='esp32');
if(need){await runWifiDiag(false);if(!lastWifiDiag)return;}
closeModal();
const pc=pcNetInfo();
const isClient=lastWifiDiagSource==='client-local-agent'||lastWifiDiag.source==='client-local-agent';
const aps=Array.isArray(lastWifiDiag.aps)?lastWifiDiag.aps:[];
const groups=Array.isArray(lastWifiDiag.ssid_groups)?lastWifiDiag.ssid_groups:[];
const resumo=aps.map(a=>({
ssid:a.ssid,bssid:a.bssid,rssi:a.rssi,sinal_pct:a.quality,canal:a.ch,banda:a.band||'',criptografia:a.enc,
oculta:!!a.hidden,distancia_m:a.distance_m,mesmo_ssid_em_bssids:a.same_ssid_bssids,
tecnologias:Array.isArray(a.tech)?a.tech:[]
}));
const sourceCtx=isClient
? 'Contexto importante: o espectro Wi-Fi foi medido pelo AGENTE LOCAL no dispositivo que esta acessando a pagina, ou seja, na REDE ATUAL onde o usuario esta (rede do dispositivo, com IP/gateway/SSID em rede_dispositivo). O ESP32-S3 esta em outra rede (rede de casa) e NAO foi usado nesta medicao. Deixe explicito que a analise vale para a rede atual do dispositivo.'
: 'Contexto importante: o espectro Wi-Fi foi medido pela antena do ESP32-S3 na rede de casa; a conexao do computador foi medida pelo navegador. Deixe essa diferenca explicita.';
const prompt='Elabore um RELATORIO DEFENSIVO DE DIAGNOSTICO E HARDENING WI-FI (Master Rules 9.6, portugues UTF-8 impecavel) usando TODAS as medicoes reais abaixo.\n'
+sourceCtx+'\n'
+'1. Conexao deste computador (navegador): status, tipo efetivo, latencia e velocidade estimada.\n'
+'2. Rede em uso: potencia (RSSI), qualidade, distancia estimada, criptografia atual e nota de saude.\n'
+'3. Analise de TODOS os '+resumo.length+' SSIDs medidos (inclusive os que NAO estao configurados neste computador), um por um, com: nome, sinal em dBm e %, canal, criptografia, e quais tecnologias adicionais o beacon sugere (WPA3/PMF 802.11w, roaming rapido 802.11r/k/v, mesh/repetidor quando o mesmo SSID aparece em varios BSSIDs, band steering quando aparece em canais diferentes, Wi-Fi 6/AX quando aplicavel, canais fora de 1/6/11).\n'
+'4. Interferencia e sobreposicao de canais 1-13 e o canal exato a fixar no roteador do usuario.\n'
+'5. Riscos por SSID (aberta, WEP, WPA legado, WPS, PMF desligado) e o que fazer, sem qualquer instrucao ofensiva.\n'
+'6. Recomendacoes praticas de seguranca e desempenho para o roteador do usuario (WPA2/WPA3 misto, PMF, desativar WPS, largura 20 MHz em 2,4 GHz, rede de visitantes isolada, DNS seguro, firmware atualizado).\n'
+'Dados reais medidos:\n'+JSON.stringify({
fonte:lastWifiDiagSource||lastWifiDiag.source||'',
contexto_rede:netCtx||null,
rede_dispositivo:lastWifiDiag.network||null,
wifi_disponivel:lastWifiDiag.wifi_available,
wifi_erro:lastWifiDiag.wifi_error||'',
wifi_dica:lastWifiDiag.wifi_hint||'',
banda:lastWifiDiag.band||'',
conexao_computador:pc,
rede_em_uso:lastWifiDiag.own,
nota_saude:lastWifiDiag.score,
canal_recomendado:lastWifiDiag.recommended_channel,
canal_recomendado_5g:lastWifiDiag.recommended_channel_5g,
motivo:lastWifiDiag.recommended_reason,
contagens:lastWifiDiag.counts,
carga_por_canal:lastWifiDiag.channel_load,
carga_por_canal_5g:lastWifiDiag.channel_load_5g,
alertas:lastWifiDiag.alerts,
ssids_agrupados:groups,
aps:resumo
});
const title=isClient?'Diagnostico Wi-Fi da rede atual (dispositivo)':'Diagnostico Wi-Fi da rede de casa (ESP32)';
add('user',title+' ('+((lastWifiDiag.own&&lastWifiDiag.own.ssid)||(isClient?((netLocalAgent.network&&netLocalAgent.network.ssid)||'rede atual'):'2,4 GHz'))+') - '+resumo.length+' SSIDs analisados');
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
saveTurnToSession(title,lastBotReply,j.model||'');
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
try{btReclassifyAll()}catch(e){}
const devs=btList();
if(cnt)cnt.textContent=String(devs.length);
if(!box)return;
const parts=sbranchParts(box,false),head=parts.head,list=parts.list;
const dBtn=document.createElement('button');
dBtn.className='sadd';dBtn.type='button';
dBtn.innerHTML='<span>&#128269; Discovery Bluetooth</span>';
dBtn.onclick=discoverBluetooth;
head.appendChild(dBtn);
const aBtn=document.createElement('button');
aBtn.className='sadd';aBtn.type='button';
aBtn.innerHTML='<span>+ Parear manual</span>';
aBtn.onclick=()=>openBtModal();
head.appendChild(aBtn);
const cBtn=document.createElement('button');
cBtn.className='sadd';cBtn.type='button';
cBtn.innerHTML='<span>&#128279; Autoconectar pareados</span>';
cBtn.onclick=autoConnectBt;
head.appendChild(cBtn);
const eBtn=document.createElement('button');
eBtn.className='sadd';eBtn.type='button';
eBtn.innerHTML='<span>&#128269; Explorador GATT / Dispositivos</span>';
eBtn.onclick=()=>openBtExplorer('devices');
head.appendChild(eBtn);
const mBtn=document.createElement('button');
mBtn.className='sadd';mBtn.type='button';
mBtn.innerHTML='<span>&#129513; M&oacute;dulos e perif&eacute;ricos</span>';
mBtn.onclick=()=>openBtExplorer('modules');
head.appendChild(mBtn);
if(!devs.length){
const emp=document.createElement('div');emp.className='smeta';emp.style.padding='4px 8px';
emp.textContent='Nenhum pareado ainda';
list.appendChild(emp);
return;
}
devs.forEach(d=>{
const row=document.createElement('div');
row.className='sit';
row.title=(d.name||d.id)+' | '+(d.paired===false?'Descoberto (nao pareado)':btPinLabel(d))+(d.battery!==undefined?' | Bateria: '+d.battery+'%':'')+(d.paired===false?'':(d.auto_connect?' | Autoconectar: ativo':''))+' - clique para analisar';
const dot=document.createElement('span');
dot.className='ndot'+(d.connected?'':' off');dot.style.flex='0 0 7px';
const sp=document.createElement('span');
sp.textContent=(d.name||d.id)+(d.battery!==undefined?' ('+d.battery+'%)':'')+(d.paired===false?' [descoberto]':'');
sp.onclick=()=>inspectBtDevice(d.id);
const ed=document.createElement('button');
ed.className='sdel';ed.type='button';ed.title='Editar equipamento / PIN';ed.innerHTML='&#9881;';
ed.onclick=(ev)=>{ev.stopPropagation();openBtModal(d)};
const del=document.createElement('button');
del.className='sdel danger';del.type='button';del.title='Desparear / remover';del.innerHTML='&#128465;';
del.onclick=(ev)=>{ev.stopPropagation();removeBtDevice(d.id)};
row.appendChild(dot);row.appendChild(sp);row.appendChild(ed);row.appendChild(del);
list.appendChild(row);
});
}
function openBtModal(dev){
$('btAddTitle').textContent=dev?'Editar Bluetooth ('+(dev.name||dev.id)+')':'Parear / Adicionar Bluetooth';
$('btName').value=dev?(dev.name||''):'';
$('btId').value=dev?(dev.id||''):'';
$('btPin').value=(dev&&dev.pin)?dev.pin:'';
$('btPin').placeholder='PIN enviado pelo dispositivo (ex.: 0000, 1234)';
openPanel('pBtAdd');
btInitAvailability();
btRenderDiag();
btRefreshDiag(false);
}
async function saveManualBt(){
const name=$('btName').value.trim();
const id=$('btId').value.trim()||('bt-'+Date.now().toString(36));
const pinRaw=($('btPin').value||'').trim();
const pin=pinRaw?pinRaw:null;
if(!name){toast('Informe o nome do equipamento Bluetooth');return}
const devs=btList();
const idx=devs.findIndex(x=>x.id===id);
const isNew=idx<0;
const obj=Object.assign({},idx>=0?devs[idx]:{},{id,name,pin,paired:true,connected:false,auto_connect:true,updated_at:new Date().toISOString()});
if(idx>=0)devs[idx]=obj;else devs.push(obj);
await saveNetworkDrive();renderBluetooth();closeModal();
toast('Bluetooth salvo no Drive: '+name+' ('+(pin?'PIN '+pin:'PIN automatico')+')');
if(isNew)scheduleBtAudit(id);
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
btInitAvailability();
btDiscoveryState.lastError='';btDiscoveryState.lastHint='';btDiscoveryState.ts='';
let avail=null;
if(typeof navigator.bluetooth.getAvailability==='function'){
try{avail=await navigator.bluetooth.getAvailability();btDiscoveryState.availability=!!avail;btDiscoveryState.availabilityChecked=true;}catch(e){}
}
if(avail===false){
btDiscoveryState.lastError='BluetoothAdapterUnavailable: getAvailability() retornou false';
btDiscoveryState.lastHint='O sistema informou que o adaptador Bluetooth esta indisponivel/desligado. Ligue o Bluetooth nas configuracoes do Windows, verifique permissoes do Chrome/Edge e o adaptador em chrome://bluetooth-internals/#devices. Tentando abrir o seletor mesmo assim...';
btDiscoveryState.ts=netNowIso();
btRenderDiag();
toast('Aviso: Bluetooth parece indisponivel/desligado (getAvailability=false). Tentando abrir o seletor mesmo assim...');
}
const typed=($('btPin')&&$('btPin').value||'').trim();
const useFilter=!!($('btSvcFilter')&&$('btSvcFilter').checked);
toast('Abrindo discovery Bluetooth'+(useFilter?' (filtro de servicos ativo)':'')+'. No seletor do Chrome/Edge, aparelhos sem nome aparecem como "Dispositivo desconhecido ou nao suportado"; selecione o aparelho para identificar via GATT'+(typed?(' (PIN: '+typed+')'):'')+'...');
try{
const optionalServices=['battery_service','device_information','generic_access','generic_attribute','heart_rate','human_interface_device','current_time','environmental_sensing','health_thermometer','glucose','pulse_oximeter','weight_scale','body_composition','user_data','cycling_speed_and_cadence','running_speed_and_cadence','fitness_machine','automation_io','object_transfer','scan_parameters','tx_power','link_loss','immediate_alert','location_and_navigation','indoor_positioning','0000ffe0-0000-1000-8000-00805f9b34fb','0000ffe1-0000-1000-8000-00805f9b34fb','0000ff00-0000-1000-8000-00805f9b34fb','0000ff02-0000-1000-8000-00805f9b34fb','0000fff0-0000-1000-8000-00805f9b34fb','0000fff1-0000-1000-8000-00805f9b34fb','0000fff2-0000-1000-8000-00805f9b34fb','000018f0-0000-1000-8000-00805f9b34fb','49535343-fe7d-4ae5-8fa9-9fafd205e455','e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
const reqOpts=useFilter?{filters:[{services:BT_FILTER_SERVICES}],optionalServices:optionalServices}:{acceptAllDevices:true,optionalServices:optionalServices};
const device=await navigator.bluetooth.requestDevice(reqOpts);
const prev=btList().find(x=>x.id===device.id)||{};
const info=Object.assign({},prev,{
id:device.id||('bt-'+Date.now().toString(36)),
name:device.name||((prev.name&&prev.name!=='Dispositivo Bluetooth')?prev.name:('BLE '+(device.id||'sem-nome'))),
// PIN: prioriza o que o proprio dispositivo informou; o digitado e so fallback.
pin:prev.pin||(typed?typed:null),
paired:true,
connected:false,
auto_connect:true,
manufacturer:prev.manufacturer||'',
model:prev.model||'',
firmware:prev.firmware||'',
updated_at:new Date().toISOString()
});
if(!info.first_seen)info.first_seen=netNowIso();
info.last_seen=netNowIso();
try{
if(device.gatt){
const srv=await device.gatt.connect();
info.connected=true;
await btReadIdentity(srv,info);
await btEnumerateGatt(srv,info);
btPushHistory(info,'discovered','Descoberto e conectado via Web Bluetooth ('+(info.services||[]).length+' servi\u00e7os)');
}
}catch(e){
const raw=String((e&&e.message)||e||'').slice(0,240);
info.gatt_error=raw;
info.gatt_hint=btGattHint(e);
btPushHistory(info,'error','Falha ao conectar/enumerar: '+info.gatt_hint);
if(raw.toLowerCase().indexOf('gatt error unknown')>=0)toast('GATT Error unknown: firmware do aparelho/Windows (whatwg/bluetooth#532); veja o historico do dispositivo.');
}
btApplyClassification(info);
const devs=btList();
const idx=devs.findIndex(x=>x.id===info.id);
if(idx>=0)devs[idx]=Object.assign({},devs[idx],info);else devs.push(info);
await saveNetworkDrive();renderBluetooth();closeModal();
if($('pBtExplorer')&&$('pBtExplorer').classList.contains('on')){btExplorerDeviceId=info.id;renderBtExplorer();}
btWatchAdvertisements(device,info);
toast('Pareado e salvo no Drive: '+info.name+(info.battery!==undefined?' ('+info.battery+'%)':'')+' \u2014 '+info.category+(info.gatt_error?' (aviso GATT no historico)':''));
btDiscoveryState.lastError='';btDiscoveryState.lastHint='';btDiscoveryState.ts='';
btRefreshDiag(false);
scheduleBtAudit(info.id);
}catch(e){
const raw=String((e&&e.message)||e||'').slice(0,240);
const hint=btDiscoveryHint(e);
btDiscoveryState.lastError=(e&&e.name?e.name+': ':'')+raw;
btDiscoveryState.lastHint=hint;
btDiscoveryState.ts=netNowIso();
btRenderDiag();
if(e&&e.name==='NotFoundError'&&hint.indexOf('cancelado')>=0)toast('Discovery Bluetooth cancelado');
else toast((e&&e.name==='NotFoundError'?'Discovery Bluetooth: ':'Bluetooth: ')+hint.slice(0,260));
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
let rec=devs.find(x=>x.id===g.id);
if(rec&&rec.auto_connect===false)continue;
if(!rec){
rec={id:g.id,name:g.name||('BLE '+(g.id||'sem-nome')),pin:null,paired:true,connected:false,auto_connect:true,first_seen:netNowIso(),updated_at:new Date().toISOString()};
devs.push(rec);
}
let connected=false;
try{
if(g.gatt){
const srv=await g.gatt.connect();
connected=true;
await btReadIdentity(srv,rec);
await btEnumerateGatt(srv,rec);
btApplyClassification(rec);
btPushHistory(rec,'connected','Autoconectado');
}
}catch(e){
rec.gatt_error=String((e&&e.message)||e||'').slice(0,240);
rec.gatt_hint=btGattHint(e);
btPushHistory(rec,'error','Falha ao autoconectar: '+rec.gatt_hint);
}
rec.connected=connected;
rec.auto_connect=true;
rec.last_seen=netNowIso();
rec.updated_at=new Date().toISOString();
if(!connected){btApplyClassification(rec);btPushHistory(rec,'discovered','Dispositivo autorizado sem conexao');}
if(connected)okCount++;
}
await saveNetworkDrive();renderBluetooth();
toast('Autoconexao: '+okCount+' de '+granted.length+' dispositivo(s) conectado(s)');
}
async function btAuditSummary(d){
if(!d)return '{}';
const svcs=(d.services||[]).slice(0,10).map(s=>{
if(!s)return '';
const su=typeof s==='string'?s:(s.uuid||s.norm||'');
const sn=typeof s==='string'?btUuidName(s):(s.name||btUuidName(su));
const chars=((typeof s==='object'&&s.chars)||[]).slice(0,8).map(c=>{
if(!c)return '';
const cu=typeof c==='string'?c:(c.uuid||c.norm||'');
const cn=typeof c==='string'?btUuidName(c):(c.name||btUuidName(cu));
const p=(typeof c==='object'&&c.properties)||{};
const fl=['read','write','writeWithoutResponse','notify','indicate'].filter(k=>p[k]).join('/');
return cn+(fl?'('+fl+')':'');
}).filter(Boolean).join(',');
return sn+' ['+btNormUuid(su)+']'+(chars?' {'+chars+'}':'');
}).filter(Boolean).join('; ');
const adv=d.advertisement||null;
const out={
id:d.id||'',name:d.name||'',pin:d.pin?String(d.pin):null,paired:!!d.paired,connected:!!d.connected,auto_connect:!!d.auto_connect,
battery:(d.battery!==undefined?d.battery:null),manufacturer:d.manufacturer||'',model:d.model||'',firmware:d.firmware||'',hardware:d.hardware||'',serial:d.serial||'',software:d.software||'',generic_name:d.generic_name||'',
category:d.category||'',confidence:d.confidence||0,unknown:!!d.unknown,manual_category:d.manual_category||'',reasons:(d.reasons||[]).slice(0,6),
first_seen:d.first_seen||'',last_seen:d.last_seen||'',
gatt_error:String(d.gatt_error||'').slice(0,120),gatt_hint:String(d.gatt_hint||'').slice(0,260),
services_count:(d.services||[]).length,services:svcs.slice(0,1400),
advertisement:adv?{name:adv.name||'',appearance:(adv.appearance!==undefined?adv.appearance:null),rssi:adv.rssi,txPower:adv.txPower,uuids:(adv.uuids||[]).slice(0,10),manufacturer:(adv.manufacturerData||[]).slice(0,4).map(x=>({company:x.company||btCompanyName(x.company_id),hex:String(x.hex||'').slice(0,24)}))}:null,
history:(d.history||[]).slice(0,6).map(x=>String(x.ts||'').slice(0,19)+' '+String(x.event||'')+': '+String(x.detail||'').slice(0,100))
};
return JSON.stringify(out);
}
let btAutoAuditTimer=null,btAutoAuditId='',btAutoAuditTries=0;
function scheduleBtAudit(id){
if(!id)return;
btAutoAuditId=id;btAutoAuditTries=0;
if(btAutoAuditTimer){clearTimeout(btAutoAuditTimer);btAutoAuditTimer=null;}
const run=()=>{
btAutoAuditTimer=null;
if(btAutoAuditId!==id)return;
if(!btList().find(x=>x.id===id))return;
if(busy){
btAutoAuditTries++;
if(btAutoAuditTries>20){toast('Pareado. Auditoria automatica aguardando a resposta atual; clique no dispositivo para auditar depois.');return;}
btAutoAuditTimer=setTimeout(run,1500);return;
}
inspectBtDevice(id,true);
};
btAutoAuditTimer=setTimeout(run,350);
}
async function inspectBtDevice(id,auto){
if(busy){toast('Aguarde a resposta atual terminar');return}
closeSide();closeModal();
const d=btList().find(x=>x.id===id);if(!d)return;
if(auto)toast('Pareado! Gerando auditoria autom\u00e1tica de '+(d.name||d.id)+'...');
await startAuditSession();
const t=add('bot typing','Nova sess\u00e3o criada! Auditando equipamento Bluetooth '+(d.name||d.id)+(auto?' (auditoria autom\u00e1tica ap\u00f3s pareamento)':'')+' (desempenho, problemas e seguran\u00e7a)...');
busy=true;$('btn').disabled=true;
try{
const pinTxt=d.pin?String(d.pin):'automatico (informado pelo equipamento)';
const prompt='Elabore uma AUDITORIA DEFENSIVA DE EQUIPAMENTO BLUETOOTH em portugu\u00eas UTF-8 impec\u00e1vel para @'+netSlug({hostname:d.name,ip:d.id})+'. Inclua obrigatoriamente:\n1. Identifica\u00e7\u00e3o e Apresenta\u00e7\u00e3o de Desempenho (bateria, conectividade, lat\u00eancia/codec, firmware se dispon\u00edvel).\n2. Problemas Consultados e Seguran\u00e7a Bluetooth (risco de PIN '+pinTxt+', pareamento, exposi\u00e7\u00e3o BLE/Classic).\n3. Pelo menos 1 gr\u00e1fico em bloco ```chart com JSON {"type":"bar","title":"...","labels":[...],"values":[...]} resumindo os indicadores de seguran\u00e7a/desempenho.\n4. Plano pr\u00e1tico de prote\u00e7\u00e3o e atualiza\u00e7\u00e3o.\nDados do equipamento (JSON resumido):\n'+btAuditSummary(d);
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
d.last_audit_at=netNowIso();
btPushHistory(d,'audit','Auditoria gerada ('+(j.model||'modelo')+')');
saveNetworkDrive();
}
else add('err','Erro: '+(j.error||'falha'));
}catch(e){t.remove();add('err','Falha: '+e)}
busy=false;$('btn').disabled=false;
}
/* ===================== INTELIGENCIA DE REDE ===================== */
let niTabName='overview',niSelectedIp='',niAiBusy=false,niAiOutHtml='',niDevFilter='';
function netNowIso(){return new Date().toISOString()}
function netIsMac(m){return /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(String(m||''))}
function netDevKey(d){return (d&&d.mac&&netIsMac(d.mac))?('mac:'+String(d.mac).toUpperCase()):('ip:'+String((d&&d.ip)||''))}
function netSafeDevice(d){
if(!d)return {};
const c=Object.assign({},d);
delete c.pass;delete c.user;delete c.snmp_community;delete c.last_audit;
return c;
}
function netPushEvent(d,type,desc,details){
if(!d)return;
if(!Array.isArray(d.events))d.events=[];
d.events.unshift({ts:netNowIso(),type:type,description:desc,details:details||''});
if(d.events.length>30)d.events.length=30;
}
function netPushMetric(d,perf,online){
if(!d)return;
if(!Array.isArray(d.metrics_history))d.metrics_history=[];
const p=perf||{};
d.metrics_history.push({
ts:netNowIso(),
cpu_pct:p.cpu_pct!==undefined&&p.cpu_pct!==null?Number(p.cpu_pct):null,
ram_pct:p.ram_pct!==undefined&&p.ram_pct!==null?Number(p.ram_pct):null,
disk_max_pct:p.disk_max_pct!==undefined&&p.disk_max_pct!==null?Number(p.disk_max_pct):null,
online:online!==false
});
if(d.metrics_history.length>20)d.metrics_history=d.metrics_history.slice(-20);
}
function netRecordIp(d,ip){
if(!d||!ip)return;
if(!Array.isArray(d.ip_history))d.ip_history=[];
const now=netNowIso();
const last=d.ip_history[d.ip_history.length-1];
if(last&&last.ip===ip){last.last_seen=now}
else{d.ip_history.push({ip:ip,first_seen:now,last_seen:now});if(d.ip_history.length>8)d.ip_history=d.ip_history.slice(-8)}
}
function netEnsureDevice(d,src){
if(!d)return d;
const now=netNowIso();
if(!d.first_seen)d.first_seen=now;
d.last_seen=now;
if(!d.status)d.status=(d.online===false?'offline':'online');
d.manufacturer=d.manufacturer||d.vendor||'';
d.operating_system=d.operating_system||d.os_guess||(d.last_audit&&d.last_audit.windows&&d.last_audit.windows.os_name)||'';
d.device_type=d.device_type||d.type||'device';
d.id=netDevKey(d);
if(src)d.source=src;
netRecordIp(d,d.ip);
return d;
}
function netIpInSubnets(ip,subs){
if(!ip||!Array.isArray(subs)||!subs.length)return true;
const p=String(ip).split('.');
if(p.length!==4)return false;
const pref=p[0]+'.'+p[1]+'.'+p[2];
return subs.some(s=>{const t=String(s||'').trim();return t===pref||t===p.slice(0,3).join('.')||t===p.slice(0,2).join('.')||t===p[0]});
}
function netClassifyDevice(d){
const ev=[];
const w=(d&&d.last_audit&&d.last_audit.windows)?d.last_audit.windows:((d&&d.windows)||null);
const ports=((d&&((d.last_audit&&d.last_audit.open_ports)||(d.audit_summary&&d.audit_summary.open_ports)))||[]).map(p=>Number(p.port||p));
const type=String((d&&(d.type||d.device_type))||'').toLowerCase();
const os=String((d&&(d.os_guess||d.operating_system))||'');
const host=String((d&&d.hostname)||'');
const vendor=String((d&&(d.vendor||d.manufacturer))||'');
const has=(p)=>ports.indexOf(p)>=0;
let label='Desconhecido',conf=30;
if(w&&w.agent_available){label='Esta\u00e7\u00e3o Windows';conf=95;ev.push('Agente local Windows respondeu (TCP 8768)');if(w.os_name)ev.push('SO: '+w.os_name);}
else if(type==='router'||(d&&d.is_gateway)){label='Roteador / Gateway';conf=90;ev.push('Gateway da rede ou tipo identificado como roteador');}
else if(type==='printer'||has(9100)||has(631)){label='Impressora';conf=90;ev.push('Servi\u00e7o de impress\u00e3o (IPP/JetDirect) ou tipo impressora');}
else if(type==='camera'||has(554)){label='C\u00e2mera IP';conf=85;ev.push('RTSP (554) ou tipo c\u00e2mera');}
else if(type==='tv'||(d&&d.dlna)){label='TV / M\u00eddia (DLNA/UPnP)';conf=85;ev.push('DLNA/UPnP ou tipo TV');}
else if(type==='mobile'||(d&&d.mac_random)||/android|ios|iphone|ipad/i.test(os)){label='Celular / Tablet';conf=(d&&d.confidence)?Math.max(70,Number(d.confidence)):80;ev.push('Tipo mobile, MAC privado ou SO m\u00f3vel prov\u00e1vel');if(os)ev.push('SO prov\u00e1vel: '+os);}
else if(type==='server'||has(22)||has(3389)||has(3306)||has(5432)||has(1433)){label='Servidor';conf=75;ev.push('Tipo servidor ou portas de administra\u00e7\u00e3o/banco abertas');}
else if(/linux|ubuntu|debian|fedora|centos/i.test(os)){label='Esta\u00e7\u00e3o Linux';conf=75;ev.push('SO prov\u00e1vel: '+os);}
else if(type==='pc'){label='Esta\u00e7\u00e3o de trabalho';conf=70;ev.push('Tipo PC identificado pelo scanner');}
else if(type==='iot'){label='Dispositivo IoT';conf=70;ev.push('Tipo IoT identificado pelo scanner');}
else {ev.push('Sem assinatura suficiente; requer inspe\u00e7\u00e3o ou classifica\u00e7\u00e3o manual');}
if(vendor)ev.push('Fabricante: '+vendor);
if(host&&d&&host!==d.ip)ev.push('Hostname: '+host);
return {label:label,confidence:conf,evidence:ev.slice(0,8)};
}
function netMergeFound(byIp,raw,src,prevByKey){
if(!raw||!raw.ip)return null;
let existing=byIp.get(raw.ip)||null;
if(!existing&&raw.mac&&netIsMac(raw.mac)){
const mk=String(raw.mac).toUpperCase();
for(const v of byIp.values()){if(v&&v.mac&&String(v.mac).toUpperCase()===mk){existing=v;break}}
}
const prevKey=existing?netDevKey(existing):null;
const prevSnap=prevKey&&prevByKey?prevByKey.get(prevKey):null;
if(existing&&existing.ip&&raw.ip&&existing.ip!==raw.ip){
netPushEvent(existing,'ip_change','IP alterado de '+existing.ip+' para '+raw.ip,'MAC '+(raw.mac||existing.mac||''));
if(byIp.get(existing.ip)===existing)byIp.delete(existing.ip);
}
const prevHost=(existing&&existing.hostname&&existing.hostname!==existing.ip)?existing.hostname:'';
const rawHost=(raw.hostname&&raw.hostname!==raw.ip)?raw.hostname:'';
const hn=rawHost||prevHost||raw.ip;
const merged=Object.assign({},existing||{},raw,{hostname:hn,online:true,status:'online',last_seen:netNowIso()});
if(!merged.first_seen)merged.first_seen=(existing&&existing.first_seen)||(prevSnap&&prevSnap.first_seen)||netNowIso();
if(existing){
if(prevHost&&rawHost&&prevHost!==rawHost)netPushEvent(merged,'hostname_change','Hostname alterado de '+prevHost+' para '+rawHost,'');
const oldOs=(existing.os_guess||existing.operating_system||'');
const newOs=(raw.os_guess||merged.os_guess||'');
if(oldOs&&newOs&&oldOs!==newOs)netPushEvent(merged,'os_change','Sistema operacional alterado de '+oldOs+' para '+newOs,'');
if(existing.online===false)netPushEvent(merged,'online','Dispositivo voltou a responder','');
}else{
netPushEvent(merged,'new_device','Novo dispositivo detectado: '+hn+' ('+raw.ip+')',src||'scan');
}
netEnsureDevice(merged,src||'scan');
merged.classification=netClassifyDevice(merged);
byIp.set(merged.ip,merged);
return merged;
}
function netCompactDevices(list){
const out=[];
(Array.isArray(list)?list:[]).forEach(d=>{
if(!d)return;
const c={};
['id','ip','mac','hostname','vendor','manufacturer','os_guess','operating_system','type','device_type','online','status','is_gateway','is_self','mac_random','confidence','signals','first_seen','last_seen','source','agent_installed','last_audit_at','dlna','manual','snmp_community','port_range','user','classification','network_scope'].forEach(k=>{if(d[k]!==undefined)c[k]=d[k]});
c.events=Array.isArray(d.events)?d.events.slice(0,12):[];
c.ip_history=Array.isArray(d.ip_history)?d.ip_history.slice(-8):[];
c.metrics_history=Array.isArray(d.metrics_history)?d.metrics_history.slice(-12):[];
if(d.audit_summary)c.audit_summary=d.audit_summary;
if(d.inventory){
const inv=d.inventory;
c.inventory={cpu_model:inv.cpu_model||'',ram_total_gb:inv.ram_total_gb||0,disk_total_gb:inv.disk_total_gb||0,disks:(inv.disks||[]).slice(0,8),nics:(inv.nics||[]).slice(0,6),software:(inv.software||[]).slice(0,40),hardware:inv.hardware||{},os:inv.os||{},collected_at:inv.collected_at||''};
}
if(d.last_audit&&!c.audit_summary){
const a=d.last_audit;
c.audit_summary={ts:netNowIso(),tcp_ports:(a.open_ports||[]).length,udp_ports:(a.udp_ports||[]).length,alerts:(a.alerts||[]).slice(0,20),open_ports:(a.open_ports||[]).slice(0,40),http:a.http||null,snmp:a.snmp||null,windows:a.windows||null,scan_ms:a.scan_ms||0};
}
out.push(c);
});
return out;
}
function netCompactData(){
const src=netData||{};
const cn=src.client_network||null;
const out={
consent:!!src.consent,
subnets:Array.isArray(src.subnets)?src.subnets.slice(0,6):[],
depth:src.depth||'full',
last_scan_at:src.last_scan_at||'',
last_scan_count:src.last_scan_count||0,
last_scan_new:src.last_scan_new||0,
client_network:cn?{local_ip:cn.local_ip||cn.ip||'',gateway:cn.gateway||'',mask:cn.mask||'',dns:cn.dns||'',mac:cn.mac||'',interface:cn.interface||'',subnet:cn.subnet||'',hostname:cn.hostname||'',ssid:cn.ssid||'',wifi_connected:!!cn.wifi_connected}:null,
client_last_scan_at:src.client_last_scan_at||'',
client_scan_count:src.client_scan_count||0,
client_last_scan_new:src.client_last_scan_new||0,
inventory_updated_at:src.inventory_updated_at||'',
integrations:src.integrations||{},
updated_at:src.updated_at||'',
devices:netCompactDevices(src.devices),
client_devices:netCompactDevices(src.client_devices),
bluetooth:{pin:(src.bluetooth&&src.bluetooth.pin)||'1234',devices:[]}
};
(src.bluetooth&&Array.isArray(src.bluetooth.devices)?src.bluetooth.devices:[]).forEach(b=>{
if(!b)return;
const c={};
['id','name','pin','paired','connected','auto_connect','battery','manufacturer','model','firmware','hardware','serial','software','generic_name','category','confidence','reasons','unknown','manual_category','first_seen','last_seen','updated_at','last_values'].forEach(k=>{if(b[k]!==undefined)c[k]=b[k]});
c.services=(b.services||[]).slice(0,20).map(s=>({uuid:s.uuid,norm:s.norm,name:s.name,chars:(s.chars||[]).slice(0,20).map(ch=>({uuid:ch.uuid,norm:ch.norm,name:ch.name,properties:ch.properties||{}}))}));
c.history=(b.history||[]).slice(0,12);
if(b.advertisement)c.advertisement=b.advertisement;
out.bluetooth.devices.push(c);
});
return out;
}
function niApplyAudit(ip,dev,info,scope){
const sc=scope||netCurrentScope();
const devs=(sc==='client'?netClientDevices():netHomeDevices()).slice();
let idx=devs.findIndex(x=>x.ip===ip);
if(idx<0&&info.mac&&netIsMac(info.mac)){const mk=String(info.mac).toUpperCase();idx=devs.findIndex(x=>x.mac&&String(x.mac).toUpperCase()===mk);}
const prev=idx>=0?devs[idx]:(dev||{ip:ip,hostname:ip,snmp_community:'public'});
const w=(info.windows&&typeof info.windows==='object')?info.windows:{};
const perf=(w.perf&&typeof w.perf==='object')?w.perf:{};
const prevInv=(prev&&prev.inventory&&typeof prev.inventory==='object')?prev.inventory:{};
let diskTotal=0;
(Array.isArray(perf.disks)?perf.disks:[]).forEach(x=>{diskTotal+=Number(x.total_gb||0)});
const prevOs=prevInv.os||{};
const inventory={
cpu_model:w.cpu_model||prevInv.cpu_model||'',
ram_total_gb:Number(perf.ram_total_gb||w.ram_total_gb||prevInv.ram_total_gb||0),
disk_total_gb:Math.round(diskTotal*10)/10||Number(w.disk_total_gb||prevInv.disk_total_gb||0),
disks:(Array.isArray(perf.disks)&&perf.disks.length)?perf.disks:(Array.isArray(w.disks)?w.disks:(prevInv.disks||[])),
nics:Array.isArray(w.nics)?w.nics:(prevInv.nics||[]),
software:Array.isArray(w.software)?w.software:(prevInv.software||[]),
hardware:(w.hardware&&typeof w.hardware==='object')?w.hardware:(prevInv.hardware||{}),
os:{name:w.os_name||prevOs.name||'',version:w.os_version||prevOs.version||'',build:w.os_build||prevOs.build||''},
collected_at:w.agent_available?netNowIso():(prevInv.collected_at||'')
};
const auditSummary={
ts:netNowIso(),
tcp_ports:(info.open_ports||[]).length,
udp_ports:(info.udp_ports||[]).length,
alerts:(info.alerts||[]).slice(0,20),
open_ports:(info.open_ports||[]).slice(0,40),
http:{status:(info.http&&info.http.status)||0,server:(info.http&&info.http.server)||'',title:(info.http&&info.http.title)||''},
snmp:{active:!!(info.snmp&&info.snmp.active),sysDescr:(info.snmp&&info.snmp.sysDescr)||'',sysName:(info.snmp&&info.snmp.sysName)||''},
windows:{agent_available:!!w.agent_available,pending_count:w.pending_count,reboot_pending:!!w.reboot_pending,up_to_date:!!w.up_to_date,perf:perf},
scan_ms:info.scan_ms||0
};
const merged=Object.assign({},prev,{
hostname:(prev&&prev.hostname&&prev.hostname!==prev.ip)?prev.hostname:(info.hostname||ip),
mac:info.mac||prev.mac||'',
vendor:info.vendor||prev.vendor||'',
manufacturer:info.vendor||prev.manufacturer||prev.vendor||'',
type:info.type||prev.type||'device',
device_type:info.type||prev.device_type||prev.type||'device',
operating_system:info.os_guess||w.os_name||prev.operating_system||prev.os_guess||'',
os_guess:info.os_guess||prev.os_guess||'',
online:!!info.online,
status:info.online?'online':'offline',
agent_installed:!!w.agent_available,
inventory:inventory,
audit_summary:auditSummary,
last_audit:info,
last_audit_at:netNowIso(),
last_seen:netNowIso()
});
if(prev&&prev.hostname&&merged.hostname&&prev.hostname!==prev.ip&&merged.hostname!==prev.hostname)netPushEvent(merged,'hostname_change','Hostname alterado de '+prev.hostname+' para '+merged.hostname,'');
if(prev&&prev.operating_system&&merged.operating_system&&prev.operating_system!==merged.operating_system)netPushEvent(merged,'os_change','Sistema operacional alterado de '+prev.operating_system+' para '+merged.operating_system,'');
if(prev&&prev.online===false&&merged.online)netPushEvent(merged,'online','Dispositivo voltou a responder','');
netEnsureDevice(merged,'inspect');
netPushMetric(merged,perf,!!info.online);
merged.classification=netClassifyDevice(merged);
merged.network_scope=sc;
if(idx>=0)devs[idx]=merged;else devs.push(merged);
netSetDevices(sc,devs);
if(w.agent_available)netData.inventory_updated_at=netNowIso();
return merged;
}
function niFindDev(ip){return netActiveDevices().find(d=>d.ip===ip)||null}
function niStatusBadge(d){return d&&d.online?'<span class="ni-badge on">online</span>':'<span class="ni-badge off">offline</span>'}
function niBars(items){
const max=Math.max(1,...items.map(x=>x.value));
return '<div style="display:flex;flex-direction:column;gap:5px;margin:8px 0">'+items.map(x=>'<div style="display:flex;align-items:center;gap:8px;font-size:11.5px"><span style="flex:0 0 130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(x.label)+'</span><span style="flex:1;height:9px;background:var(--bg);border:1px solid var(--line);border-radius:999px;overflow:hidden"><i style="display:block;height:100%;width:'+Math.round((x.value/max)*100)+'%;background:'+(x.color||'var(--ac)')+'"></i></span><b style="flex:0 0 34px;text-align:right">'+esc(String(x.value))+'</b></div>').join('')+'</div>';
}
function netIntegrationStatus(){
const devs=netActiveDevices();
const portsOf=(d)=>{const a=(d.last_audit&&d.last_audit.open_ports)||(d.audit_summary&&d.audit_summary.open_ports)||[];return a.map(x=>Number(x.port||x))};
const findPort=(p)=>devs.filter(d=>portsOf(d).indexOf(p)>=0).map(d=>d.hostname||d.ip);
const findText=(re)=>devs.filter(d=>{
const a=d.last_audit||{};const s=d.audit_summary||{};
const txt=[(a.http&&a.http.title)||(s.http&&s.http.title)||'',(a.snmp&&a.snmp.sysDescr)||(s.snmp&&s.snmp.sysDescr)||'',(d.inventory&&Array.isArray(d.inventory.software)?d.inventory.software.map(x=>x.name||'').join(' '):'')].join(' ');
return re.test(txt);
}).map(d=>d.hostname||d.ip);
const winrm=Array.from(new Set(findPort(5985).concat(findPort(5986))));
const zabbix=Array.from(new Set(findPort(10050).concat(findPort(10051))));
const glpi=Array.from(new Set(findText(/glpi/i)));
const mesh=Array.from(new Set(findText(/meshcentral/i)));
const winAgent=devs.filter(d=>d.agent_installed).map(d=>d.hostname||d.ip);
const cfg=netData.integrations||{};
const mk=(name,found,url,note)=>({name:name,status:found.length?'detectado':(url?'configurado (sem evid\u00eancia na rede)':'n\u00e3o detectado'),detail:found.length?('Evid\u00eancia em: '+found.slice(0,5).join(', ')+(found.length>5?' +'+(found.length-5):'')):'Nenhuma evid\u00eancia coletada at\u00e9 agora',url:url||'',note:note||''});
return [
mk('GLPI Agent',glpi,cfg.glpi_url,'Invent\u00e1rio via agente GLPI; detec\u00e7\u00e3o por t\u00edtulo HTTP/SNMP/softwares.'),
mk('MeshCentral',mesh,cfg.meshcentral_url,'Administra\u00e7\u00e3o remota autorizada; a IA n\u00e3o executa comandos administrativos.'),
mk('Zabbix',zabbix,cfg.zabbix_url,'Monitoramento via Zabbix Agent/Server (TCP 10050/10051).'),
mk('WinRM',winrm,cfg.winrm_url,'Acesso remoto Windows (TCP 5985/5986); use HTTPS e credenciais dedicadas.'),
mk('Agente Windows local (TCP 8768)',winAgent,'','Coleta Windows Update, desempenho e invent\u00e1rio b\u00e1sico.')
];
}
function buildNetIntelContext(){
const devs=netActiveDevices().map(d=>{
const a=d.audit_summary||{};
return {
ip:d.ip,mac:d.mac||'',hostname:d.hostname||'',manufacturer:d.manufacturer||d.vendor||'',operating_system:d.operating_system||d.os_guess||'',device_type:d.device_type||d.type||'',status:d.status||(d.online?'online':'offline'),online:!!d.online,first_seen:d.first_seen||'',last_seen:d.last_seen||'',agent_installed:!!d.agent_installed,classification:d.classification||null,
inventory:d.inventory?{cpu_model:d.inventory.cpu_model,ram_total_gb:d.inventory.ram_total_gb,disk_total_gb:d.inventory.disk_total_gb,disks:d.inventory.disks,nics:d.inventory.nics,software:(d.inventory.software||[]).slice(0,20),os:d.inventory.os,collected_at:d.inventory.collected_at}:null,
metrics_latest:(d.metrics_history&&d.metrics_history.length)?d.metrics_history[d.metrics_history.length-1]:null,metrics_count:(d.metrics_history||[]).length,
events:(d.events||[]).slice(0,8),ip_history:(d.ip_history||[]).slice(-4),
audit_summary:a?{tcp_ports:a.tcp_ports,udp_ports:a.udp_ports,alerts:(a.alerts||[]).slice(0,10),http:a.http,snmp:a.snmp,windows:a.windows}:null
};
});
return {generated_at:netNowIso(),escopo:netScopeLabel(),last_scan_at:netActiveLastScan()||'',contexto_rede:netCtx?{same_network:netCtx.same_network,client_ip:netCtx.client_ip||'',client_subnet:netCtx.client_subnet||'',esp_subnet:netCtx.esp_subnet||''}:null,rede_dispositivo:netCurrentScope()==='client'?(netData.client_network||netLocalAgent.network||null):null,total:devs.length,online:devs.filter(d=>d.online).length,offline:devs.filter(d=>!d.online).length,devices:devs,integrations:netIntegrationStatus().map(x=>({name:x.name,status:x.status,detail:x.detail}))};
}
function buildLocalNetReport(){
const devs=netActiveDevices();
const online=devs.filter(d=>d.online),offline=devs.filter(d=>!d.online);
const unknown=devs.filter(d=>!d.classification||d.classification.label==='Desconhecido');
const byOs={};
devs.forEach(d=>{const k=d.operating_system||d.os_guess||'N\u00e3o identificado';byOs[k]=(byOs[k]||0)+1});
const invComplete=devs.filter(d=>d.inventory&&d.inventory.collected_at&&(d.inventory.cpu_model||(d.inventory.os&&d.inventory.os.name)));
const invStale=devs.filter(d=>d.inventory&&d.inventory.collected_at&&(Date.now()-Date.parse(d.inventory.collected_at))>7*86400000);
const noAgent=devs.filter(d=>!d.agent_installed);
const perfIssues=[];
devs.forEach(d=>{const m=(d.metrics_history||[]).slice(-1)[0];if(!m)return;if(m.cpu_pct!==null&&m.cpu_pct>=85)perfIssues.push((d.hostname||d.ip)+' ('+d.ip+'): CPU '+m.cpu_pct+'%');if(m.ram_pct!==null&&m.ram_pct>=85)perfIssues.push((d.hostname||d.ip)+' ('+d.ip+'): RAM '+m.ram_pct+'%');if(m.disk_max_pct!==null&&m.disk_max_pct>=90)perfIssues.push((d.hostname||d.ip)+' ('+d.ip+'): Disco '+m.disk_max_pct+'%');});
const evs=[];
devs.forEach(d=>(d.events||[]).forEach(e=>evs.push({ts:e.ts,who:d.hostname||d.ip,desc:e.description})));
evs.sort((a,b)=>String(b.ts).localeCompare(String(a.ts)));
const recent=evs.slice(0,12);
let md='### Relat\u00f3rio Inteligente de Rede ('+netScopeLabel()+')\n\n';
md+='**Resumo:** '+devs.length+' dispositivo(s), '+online.length+' online, '+offline.length+' offline, '+unknown.length+' desconhecido(s), '+invComplete.length+' com invent\u00e1rio completo, '+noAgent.length+' sem agente.\n\n';
md+='**Distribui\u00e7\u00e3o por sistema operacional:**\n\n';
const osKeys=Object.keys(byOs);md+=osKeys.length?osKeys.map(k=>'- '+k+': '+byOs[k]).join('\n'):'- Sem dados';
md+='\n\n**Dispositivos desconhecidos:** '+(unknown.length?unknown.map(d=>d.hostname||d.ip).join(', '):'nenhum')+'\n\n';
md+='**Indispon\u00edveis:** '+(offline.length?offline.map(d=>(d.hostname||d.ip)+' ('+d.ip+')').join(', '):'nenhum')+'\n\n';
md+='**Invent\u00e1rio desatualizado (>7 dias):** '+(invStale.length?invStale.map(d=>d.hostname||d.ip).join(', '):'nenhum')+'\n\n';
md+='**Problemas de desempenho:**\n\n'+(perfIssues.length?perfIssues.map(x=>'- '+x).join('\n'):'- Nenhuma m\u00e9trica acima dos limites (CPU/RAM >=85%, disco >=90%).')+'\n\n';
md+='**Altera\u00e7\u00f5es recentes:**\n\n'+(recent.length?recent.map(e=>'- '+e.ts+' \u2014 '+e.who+': '+e.desc).join('\n'):'- Nenhum evento registrado.')+'\n';
return md;
}
function localNetQuery(q){
const devs=netActiveDevices();
const ql=String(q||'').toLowerCase();
const line=(d)=>'- **'+(d.hostname||d.ip)+'** ('+d.ip+')'+(d.operating_system?' \u2014 '+d.operating_system:'')+(d.classification?' \u2014 '+d.classification.label:'');
const list=(arr)=>arr.length?arr.map(line).join('\n'):'- Nenhum dispositivo atende ao crit\u00e9rio.';
const win=devs.filter(d=>/windows/i.test((d.operating_system||d.os_guess||'')+' '+((d.inventory&&d.inventory.os&&d.inventory.os.name)||''))||d.agent_installed);
if(/windows/.test(ql))return '### Computadores Windows\n\nTotal: **'+win.length+'**\n\n'+list(win);
if(/online|dispon[i\u00ed]ve/.test(ql)){const a=devs.filter(d=>d.online);return '### Dispositivos online\n\nTotal: **'+a.length+'** de '+devs.length+'\n\n'+list(a);}
if(/offline|sem comunica|indispon/.test(ql)){const a=devs.filter(d=>!d.online);return '### Dispositivos sem comunica\u00e7\u00e3o\n\nTotal: **'+a.length+'**\n\n'+list(a);}
if(/invent[a\u00e1]rio.*(incompleto|pendente|atualiza)/.test(ql)||/sem invent/.test(ql)){const a=devs.filter(d=>!d.inventory||!d.inventory.collected_at||(!d.inventory.cpu_model&&!(d.inventory.os&&d.inventory.os.name)));return '### Dispositivos com invent\u00e1rio incompleto ou pendente\n\nTotal: **'+a.length+'**\n\n'+list(a);}
if(/disco|espa[c\u00e7]o/.test(ql)){const a=devs.filter(d=>{const m=(d.metrics_history||[]).slice(-1)[0];return m&&m.disk_max_pct!==null&&Number(m.disk_max_pct)>=80});return '### Dispositivos com pouco espa\u00e7o em disco (>=80%)\n\nTotal: **'+a.length+'**\n\n'+(a.length?a.map(d=>{const m=(d.metrics_history||[]).slice(-1)[0];return '- **'+(d.hostname||d.ip)+'** ('+d.ip+') \u2014 disco '+m.disk_max_pct+'%'}).join('\n'):'- Nenhum dispositivo com m\u00e9trica de disco >=80%.');}
if(/recent|novo/.test(ql)){const lim=Date.now()-7*86400000;const a=devs.filter(d=>d.first_seen&&Date.parse(d.first_seen)>=lim);return '### Dispositivos encontrados recentemente (7 dias)\n\nTotal: **'+a.length+'**\n\n'+list(a);}
if(/desconhec/.test(ql)){const a=devs.filter(d=>!d.classification||d.classification.label==='Desconhecido');return '### Dispositivos desconhecidos\n\nTotal: **'+a.length+'**\n\n'+list(a);}
return buildLocalNetReport();
}
function openNetIntel(){
openPanel('pNetIntel');
renderNetIntel();
}
function niTab(t){
niTabName=t;
document.querySelectorAll('#niTabs .ni-tab').forEach(b=>b.classList.toggle('on',b.getAttribute('data-ni')===t));
renderNetIntel();
}
function niSelect(ip){niSelectedIp=ip;renderNetIntel();}
async function niRefreshAll(){
if(drv.connected)await loadSessions();
await loadNetContext(true);
if(netIsRemote()){
await netCheckLocalAgent(false);
if(netLocalAgent.online)await netLoadAgentNetwork();
}
renderNetwork();renderNetCtx();syncScannerUi();renderNetIntel();
toast('Dados da rede atualizados');
}
async function niRefreshDevice(ip){
if(!ip){toast('Selecione um dispositivo');return}
if(busy){toast('Aguarde a resposta atual terminar');return}
const scope=netCurrentScope();
const dev=netActiveDevices().find(d=>d.ip===ip)||{ip:ip,hostname:ip,snmp_community:'public'};
toast('Coletando invent\u00e1rio e m\u00e9tricas de '+ip+'...');
try{
let info;
if(scope==='client'){
if(!netLocalAgent.online)await netCheckLocalAgent(false);
if(!netLocalAgent.online){toast('Agente local offline (porta 8775)');return}
info=await netAgentFetch('/inspect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ip:ip})},30000);
}else{
let rStart=0,rEnd=0;
const rm=String(dev.port_range||'').match(/^(\d+)\s*[-:]\s*(\d+)$/);
if(rm){rStart=parseInt(rm[1],10);rEnd=parseInt(rm[2],10);}
const r=await qFetch('/api/net/inspect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ip:ip,snmp_community:dev.snmp_community||'public',user:dev.user||'',pass:dev.pass||'',range_start:rStart,range_end:rEnd})});
info=await safeJson(r);
}
if(!info||!info.ok){toast('Falha: '+((info&&info.error)||'erro'));return}
niApplyAudit(ip,dev,info,scope);
await saveNetworkDrive();
renderNetwork();renderNetIntel();
toast('Invent\u00e1rio/m\u00e9tricas atualizados: '+ip);
}catch(e){toast('Falha: '+e)}
}
async function netIntelAnalyze(mode){
if(niAiBusy){toast('An\u00e1lise em andamento...');return}
niAiBusy=true;niAiOutHtml='<div class="pcard"><b><span class="spin"></span>Analisando dados reais da rede...</b><span>A IA recebe apenas o invent\u00e1rio coletado (sem senhas).</span></div>';
niTabName='ai';renderNetIntel();
const ctx=buildNetIntelContext();
const local=buildLocalNetReport();
const isReport=mode==='report';
const prompt=(isReport?'Gere um RELAT\u00d3RIO INTELIGENTE DE REDE':'Fa\u00e7a uma AN\u00c1LISE INTELIGENTE DA REDE')+' em portugu\u00eas do Brasil, defensivo, usando SOMENTE os dados reais abaixo. Inclua: resumo da rede, classifica\u00e7\u00e3o inteligente com confian\u00e7a e evid\u00eancias, altera\u00e7\u00f5es recentes, dispositivos indispon\u00edveis, invent\u00e1rio incompleto/desatualizado, problemas de desempenho (CPU/RAM/disco), integra\u00e7\u00f5es e recomenda\u00e7\u00f5es pr\u00e1ticas. N\u00e3o invente dados ausentes; quando faltar dado, diga o que falta. N\u00e3o execute comandos administrativos; apenas recomende a\u00e7\u00f5es. Voc\u00ea pode usar blocos ```chart com JSON {\"type\":\"bar\",\"title\":\"...\",\"labels\":[...],\"values\":[...]}.\nDADOS REAIS (JSON):\n'+JSON.stringify(ctx);
try{
const r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:prompt,model:prefs.selected_model||st.selected_model||'',client_id:CID,system_prompt:buildClientPrompt()})});
const j=await safeJson(r);
if(j&&j.ok&&j.reply){niAiOutHtml=renderRich(j.reply).html;}
else{niAiOutHtml='<div class="pcard"><b>IA indispon\u00edvel no momento'+(j&&j.error?' ('+esc(j.error)+')':'')+' \u2014 relat\u00f3rio local determin\u00edstico:</b></div>'+renderRich(local).html;}
}catch(e){
niAiOutHtml='<div class="pcard"><b>Falha ao consultar a IA ('+esc(String(e))+') \u2014 relat\u00f3rio local determin\u00edstico:</b></div>'+renderRich(local).html;
}
niAiBusy=false;renderNetIntel();
}
async function netIntelQuery(){
const inp=$('niQuery');const q=inp?inp.value.trim():'';
if(!q){toast('Digite uma pergunta sobre a rede');return}
if(niAiBusy){toast('Consulta em andamento...');return}
niAiBusy=true;niAiOutHtml='<div class="pcard"><b><span class="spin"></span>Consultando a IA com os dados reais...</b></div>';renderNetIntel();
const ctx=buildNetIntelContext();
const local=localNetQuery(q);
const prompt='Responda \u00e0 pergunta do usu\u00e1rio usando SOMENTE os dados reais da rede abaixo. Se o dado n\u00e3o existir, diga claramente que n\u00e3o foi coletado. N\u00e3o invente. N\u00e3o execute comandos administrativos. Pergunta: '+q+'\nDADOS REAIS (JSON):\n'+JSON.stringify(ctx);
try{
const r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:prompt,model:prefs.selected_model||st.selected_model||'',client_id:CID,system_prompt:buildClientPrompt()})});
const j=await safeJson(r);
if(j&&j.ok&&j.reply)niAiOutHtml=renderRich(j.reply).html;
else niAiOutHtml='<div class="pcard"><b>IA indispon\u00edvel'+(j&&j.error?' ('+esc(j.error)+')':'')+' \u2014 resposta local:</b></div>'+renderRich(local).html;
}catch(e){
niAiOutHtml='<div class="pcard"><b>Falha na IA ('+esc(String(e))+') \u2014 resposta local:</b></div>'+renderRich(local).html;
}
niAiBusy=false;renderNetIntel();
}
function niQuickAsk(q){const el=$('niQuery');if(el)el.value=q;netIntelQuery();}
async function niSaveIntegrations(){
netData.integrations=Object.assign({},netData.integrations||{},{meshcentral_url:($('niUrlMesh')?$('niUrlMesh').value.trim():''),glpi_url:($('niUrlGlpi')?$('niUrlGlpi').value.trim():''),zabbix_url:($('niUrlZabbix')?$('niUrlZabbix').value.trim():''),winrm_url:($('niUrlWinrm')?$('niUrlWinrm').value.trim():''),updated_at:netNowIso()});
await saveNetworkDrive();renderNetIntel();toast('URLs das integra\u00e7\u00f5es salvas');
}
function renderNetIntel(){
const body=$('niBody');if(!body)return;
document.querySelectorAll('#niTabs .ni-tab').forEach(b=>b.classList.toggle('on',b.getAttribute('data-ni')===niTabName));
const devs=netActiveDevices();
let h='';
if(netIsRemote()){
const otherScope=netCurrentScope()==='client'?'esp32':'client';
h+='<div class="pcard"><b>Escopo: '+esc(netScopeLabel())+'</b><span>O navegador n\u00e3o varre a rede sozinho; os dados da rede atual v\u00eam do agente local (porta 8775) no dispositivo que est\u00e1 acessando. A rede de casa (ESP32) s\u00f3 \u00e9 analisada quando voc\u00ea escolhe esse escopo.</span><div class="btnrow" style="margin-top:6px"><button class="act ghost" type="button" onclick="netSetScope(\''+otherScope+'\')">'+(otherScope==='esp32'?'Ver rede de casa (ESP32)':'Voltar para rede atual (dispositivo)')+'</button></div></div>';
}
if(niTabName==='overview'){
const online=devs.filter(d=>d.online).length,offline=devs.length-online;
const unknown=devs.filter(d=>!d.classification||d.classification.label==='Desconhecido').length;
const invComplete=devs.filter(d=>d.inventory&&d.inventory.collected_at&&(d.inventory.cpu_model||(d.inventory.os&&d.inventory.os.name))).length;
const noAgent=devs.filter(d=>!d.agent_installed).length;
h+='<div class="ni-grid">';
h+='<div class="ni-stat"><b>'+devs.length+'</b><span>Total de dispositivos</span></div>';
h+='<div class="ni-stat"><b>'+online+'</b><span>Dispon\u00edveis</span></div>';
h+='<div class="ni-stat"><b>'+offline+'</b><span>Indispon\u00edveis</span></div>';
h+='<div class="ni-stat"><b>'+unknown+'</b><span>Desconhecidos</span></div>';
h+='<div class="ni-stat"><b>'+invComplete+'</b><span>Invent\u00e1rio completo</span></div>';
h+='<div class="ni-stat"><b>'+noAgent+'</b><span>Sem agente</span></div>';
h+='</div>';
h+='<div class="pcard"><b>Persist\u00eancia</b><span>Dados salvos em <code>CanalQb_AI/config/config_rede.json</code> no Google Drive (vers\u00e3o compacta, sem senhas e sem o relat\u00f3rio bruto). Escopo: '+esc(netScopeLabel())+'. \u00daltima varredura: '+esc(netActiveLastScan()||'nunca')+'.</span></div>';
const byType={};devs.forEach(d=>{const k=(d.classification&&d.classification.label)||d.device_type||d.type||'Desconhecido';byType[k]=(byType[k]||0)+1});
const items=Object.keys(byType).map(k=>({label:k,value:byType[k]})).sort((a,b)=>b.value-a.value);
if(items.length)h+='<div class="pcard"><b>Classifica\u00e7\u00e3o inteligente</b>'+niBars(items)+'</div>';
const evs=[];devs.forEach(d=>(d.events||[]).forEach(e=>evs.push({ts:e.ts,who:d.hostname||d.ip,desc:e.description})));
evs.sort((a,b)=>String(b.ts).localeCompare(String(a.ts)));
h+='<div class="pcard"><b>Altera\u00e7\u00f5es recentes</b>'+(evs.length?'<div class="ni-tbl"><table><thead><tr><th>Quando</th><th>Dispositivo</th><th>Evento</th></tr></thead><tbody>'+evs.slice(0,15).map(e=>'<tr><td>'+esc(String(e.ts||'').replace('T',' ').slice(0,19))+'</td><td>'+esc(e.who)+'</td><td>'+esc(e.desc)+'</td></tr>').join('')+'</tbody></table></div>':'<span>Nenhum evento registrado ainda. Execute uma varredura ou inspe\u00e7\u00e3o.</span>')+'</div>';
} else if(niTabName==='devices'){
const q=String(niDevFilter||'').toLowerCase();
const filt=devs.filter(d=>!q||[d.ip,d.mac,d.hostname,d.manufacturer,d.vendor,d.operating_system,d.os_guess,d.device_type,d.type,(d.classification&&d.classification.label)||''].join(' ').toLowerCase().indexOf(q)>=0);
h+='<div class="lib-bar"><input class="fi" style="max-width:240px" id="niDevFilter" placeholder="Pesquisar IP, MAC, hostname, SO..." value="'+esc(niDevFilter||'')+'" onchange="niDevFilter=this.value;renderNetIntel()"><span class="lib-sp"></span><span class="hint" style="margin:0">'+filt.length+' de '+devs.length+'</span></div>';
h+='<div class="ni-tbl"><table><thead><tr><th>Estado</th><th>IP</th><th>MAC</th><th>Hostname</th><th>Fabricante</th><th>SO</th><th>Tipo / Classifica\u00e7\u00e3o</th><th>\u00daltima identifica\u00e7\u00e3o</th></tr></thead><tbody>';
filt.forEach(d=>{
const cls=d.classification||{label:d.device_type||d.type||'Desconhecido',confidence:0};
h+='<tr class="'+(d.ip===niSelectedIp?'sel':'')+'" data-ip="'+esc(d.ip)+'" onclick="niSelect(this.getAttribute(\'data-ip\'))">';
h+='<td>'+niStatusBadge(d)+'</td><td>'+esc(d.ip)+'</td><td>'+esc(d.mac||'-')+'</td><td>'+esc(d.hostname||'-')+'</td><td>'+esc(d.manufacturer||d.vendor||'-')+'</td><td>'+esc(d.operating_system||d.os_guess||'-')+'</td><td>'+esc(cls.label)+(cls.confidence?' <small>('+cls.confidence+'%)</small>':'')+'</td><td>'+esc(String(d.last_seen||'').replace('T',' ').slice(0,19))+'</td></tr>';
});
h+='</tbody></table></div>';
const sel=niFindDev(niSelectedIp)||filt[0]||null;
if(sel){
if(!niSelectedIp)niSelectedIp=sel.ip;
const cls=sel.classification||{label:'Desconhecido',confidence:0,evidence:[]};
h+='<div class="pcard"><b>'+esc(sel.hostname||sel.ip)+' \u2014 '+esc(sel.ip)+'</b><span>'+esc(cls.label)+' (confian\u00e7a '+esc(String(cls.confidence||0))+'%) | status '+esc(sel.status||(sel.online?'online':'offline'))+' | agente: '+(sel.agent_installed?'instalado':'n\u00e3o detectado')+'</span></div>';
if(cls.evidence&&cls.evidence.length)h+='<div class="pcard"><b>Evid\u00eancias da classifica\u00e7\u00e3o</b><span>'+cls.evidence.map(x=>'- '+esc(x)).join('<br>')+'</span></div>';
h+='<div class="btnrow" style="margin:0 0 8px"><button class="act ghost" type="button" onclick="niRefreshDevice(\''+esc(sel.ip)+'\')">&#128260; Coletar invent\u00e1rio/m\u00e9tricas</button><button class="act ghost" type="button" onclick="inspectDevice(\''+esc(sel.ip)+'\')">&#128269; Auditoria completa</button></div>';
const evs=sel.events||[];
h+='<div class="pcard"><b>Eventos do dispositivo</b>'+(evs.length?'<span>'+evs.slice(0,10).map(e=>esc(String(e.ts||'').replace('T',' ').slice(0,19))+' \u2014 '+esc(e.description||e.type)).join('<br>')+'</span>':'<span>Sem eventos registrados.</span>')+'</div>';
const ips=sel.ip_history||[];
if(ips.length)h+='<div class="pcard"><b>Hist\u00f3rico de IP</b><span>'+ips.map(x=>esc(x.ip)+' ('+esc(String(x.first_seen||'').slice(0,10))+' a '+esc(String(x.last_seen||'').slice(0,10))+')').join('<br>')+'</span></div>';
const a=sel.audit_summary||{};
if(a.open_ports&&a.open_ports.length)h+='<div class="pcard"><b>Portas abertas (resumo)</b><span>'+a.open_ports.slice(0,20).map(p=>esc(String(p.port))+'/'+esc(p.proto||'TCP')+' '+esc(p.service||'')).join(' \u00b7 ')+'</span></div>';
if(a.alerts&&a.alerts.length)h+='<div class="pcard"><b>Alertas</b><span>'+a.alerts.slice(0,10).map(x=>esc(x)).join('<br>')+'</span></div>';
} else h+='<p class="hint">Nenhum dispositivo em '+esc(netScopeLabel())+'. Execute o scanner da rede ou adicione um IP manual.</p>';
} else if(niTabName==='inventory'){
const sel=niFindDev(niSelectedIp)||devs.find(d=>d.inventory&&(d.inventory.cpu_model||(d.inventory.os&&d.inventory.os.name)))||devs[0]||null;
h+='<div class="lib-bar"><select class="fi" style="max-width:320px" onchange="niSelect(this.value)"><option value="">Selecione um dispositivo...</option>'+devs.map(d=>'<option value="'+esc(d.ip)+'"'+(sel&&sel.ip===d.ip?' selected':'')+'>'+esc((d.hostname||d.ip)+' ('+d.ip+')')+'</option>').join('')+'</select><button class="act ghost" type="button" onclick="niRefreshDevice(\''+esc(sel?sel.ip:'')+'\')">&#128260; Coletar invent\u00e1rio agora</button></div>';
if(!sel)h+='<p class="hint">Selecione um dispositivo.</p>';
else{
const inv=sel.inventory||{};
const os=inv.os||{};
h+='<div class="grp">';
h+='<div class="frow"><div class="fl"><b>Sistema operacional</b><span>'+esc(os.name||sel.operating_system||'n\u00e3o coletado')+' '+esc(os.version||'')+' build '+esc(os.build||'')+'</span></div></div>';
h+='<div class="frow"><div class="fl"><b>Processador</b><span>'+esc(inv.cpu_model||'n\u00e3o coletado')+'</span></div></div>';
h+='<div class="frow"><div class="fl"><b>Mem\u00f3ria RAM</b><span>'+(inv.ram_total_gb?esc(String(inv.ram_total_gb))+' GB':'n\u00e3o coletado')+'</span></div></div>';
h+='<div class="frow"><div class="fl"><b>Armazenamento total</b><span>'+(inv.disk_total_gb?esc(String(inv.disk_total_gb))+' GB':'n\u00e3o coletado')+'</span></div></div>';
h+='<div class="frow"><div class="fl"><b>Coleta</b><span>'+esc(inv.collected_at||'nunca coletado')+'</span></div></div>';
h+='</div>';
if(inv.disks&&inv.disks.length)h+='<div class="pcard"><b>Discos</b><span>'+inv.disks.map(x=>esc(x.drive||'')+' '+esc(String(x.used_gb||0))+'/'+esc(String(x.total_gb||0))+' GB ('+esc(String(x.pct||0))+'%)').join('<br>')+'</span></div>';
if(inv.nics&&inv.nics.length)h+='<div class="pcard"><b>Placas de rede</b><span>'+inv.nics.map(x=>esc(x.name||'')+' \u2014 '+esc(x.mac||'')+(x.speed_mbps?' \u00b7 '+esc(String(x.speed_mbps))+' Mbps':'')).join('<br>')+'</span></div>';
if(inv.hardware&&(inv.hardware.manufacturer||inv.hardware.model))h+='<div class="pcard"><b>Hardware</b><span>'+esc(inv.hardware.manufacturer||'')+' '+esc(inv.hardware.model||'')+(inv.hardware.bios_version?' \u00b7 BIOS '+esc(inv.hardware.bios_version):'')+'</span></div>';
if(inv.software&&inv.software.length)h+='<div class="pcard"><b>Softwares instalados ('+inv.software.length+')</b><div class="ni-tbl"><table><thead><tr><th>Nome</th><th>Vers\u00e3o</th><th>Fabricante</th></tr></thead><tbody>'+inv.software.slice(0,40).map(x=>'<tr><td>'+esc(x.name||'')+'</td><td>'+esc(x.version||'')+'</td><td>'+esc(x.publisher||'')+'</td></tr>').join('')+'</tbody></table></div></div>';
if(!inv.collected_at)h+='<p class="hint">Invent\u00e1rio ainda n\u00e3o coletado. Em computadores Windows, execute <code>ferramentas/win-update-agent.ps1</code> e clique em <b>Coletar invent\u00e1rio agora</b>.</p>';
}
} else if(niTabName==='monitor'){
const sel=niFindDev(niSelectedIp)||devs.find(d=>(d.metrics_history||[]).length)||devs[0]||null;
h+='<div class="lib-bar"><select class="fi" style="max-width:320px" onchange="niSelect(this.value)"><option value="">Selecione um dispositivo...</option>'+devs.map(d=>'<option value="'+esc(d.ip)+'"'+(sel&&sel.ip===d.ip?' selected':'')+'>'+esc((d.hostname||d.ip)+' ('+d.ip+')')+'</option>').join('')+'</select><button class="act ghost" type="button" onclick="niRefreshDevice(\''+esc(sel?sel.ip:'')+'\')">&#128260; Coletar m\u00e9tricas agora</button></div>';
if(sel){
const mh=sel.metrics_history||[];
const last=mh[mh.length-1];
if(last){
h+='<div class="ni-grid"><div class="ni-stat"><b>'+(last.cpu_pct!==null?esc(String(last.cpu_pct))+'%':'-')+'</b><span>CPU</span></div><div class="ni-stat"><b>'+(last.ram_pct!==null?esc(String(last.ram_pct))+'%':'-')+'</b><span>RAM</span></div><div class="ni-stat"><b>'+(last.disk_max_pct!==null?esc(String(last.disk_max_pct))+'%':'-')+'</b><span>Disco m\u00e1x.</span></div><div class="ni-stat"><b>'+(sel.online?'Online':'Offline')+'</b><span>Disponibilidade</span></div></div>';
h+='<div class="pcard"><b>\u00daltima amostra</b><span>'+esc(String(last.ts||'').replace('T',' ').slice(0,19))+'</span></div>';
} else h+='<p class="hint">Nenhuma m\u00e9trica coletada para este dispositivo. Em Windows com o agente local, clique em <b>Coletar m\u00e9tricas agora</b>.</p>';
if(mh.length)h+='<div class="pcard"><b>Hist\u00f3rico de m\u00e9tricas ('+mh.length+' amostras)</b><div class="ni-tbl"><table><thead><tr><th>Quando</th><th>CPU %</th><th>RAM %</th><th>Disco %</th><th>Online</th></tr></thead><tbody>'+mh.slice().reverse().map(m=>'<tr><td>'+esc(String(m.ts||'').replace('T',' ').slice(0,19))+'</td><td>'+(m.cpu_pct!==null?esc(String(m.cpu_pct)):'-')+'</td><td>'+(m.ram_pct!==null?esc(String(m.ram_pct)):'-')+'</td><td>'+(m.disk_max_pct!==null?esc(String(m.disk_max_pct)):'-')+'</td><td>'+(m.online?'sim':'n\u00e3o')+'</td></tr>').join('')+'</tbody></table></div></div>';
const a=sel.audit_summary||{};
if(a.alerts&&a.alerts.length)h+='<div class="pcard"><b>Alertas atuais</b><span>'+a.alerts.slice(0,10).map(x=>esc(x)).join('<br>')+'</span></div>';
}
} else if(niTabName==='ai'){
h+='<div class="pcard"><b>AI Network Intelligence</b><span>A IA recebe somente dados reais coletados (sem senhas, sem credenciais). Ela n\u00e3o executa comandos administrativos; apenas analisa e recomenda. Sem resposta da IA, o relat\u00f3rio local determin\u00edstico \u00e9 exibido.</span></div>';
h+='<div class="btnrow" style="margin:0 0 8px"><button class="act" type="button" '+(niAiBusy?'disabled':'')+' onclick="netIntelAnalyze(\'analyze\')">&#129504; Analisar rede com IA</button><button class="act ghost" type="button" '+(niAiBusy?'disabled':'')+' onclick="netIntelAnalyze(\'report\')">&#128202; Relat\u00f3rio inteligente</button></div>';
h+='<div class="lib-bar"><input class="fi" id="niQuery" placeholder="Pergunte em linguagem natural: quantos Windows existem? quais est\u00e3o offline?" onkeydown="if(event.key===\'Enter\'){event.preventDefault();netIntelQuery()}"><button class="act ghost" type="button" '+(niAiBusy?'disabled':'')+' onclick="netIntelQuery()">Perguntar</button></div>';
h+='<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px">'+['Quantos computadores Windows existem?','Quais dispositivos est\u00e3o online?','Quais dispositivos possuem invent\u00e1rio incompleto?','Quais computadores est\u00e3o com pouco espa\u00e7o em disco?','Quais dispositivos foram encontrados recentemente?','Quais computadores est\u00e3o sem comunica\u00e7\u00e3o?','Quais dispositivos precisam de atualiza\u00e7\u00e3o de invent\u00e1rio?'].map(q=>'<button class="ni-tab" type="button" onclick="niQuickAsk(this.textContent)">'+esc(q)+'</button>').join('')+'</div>';
h+='<div id="niAiOut">'+(niAiOutHtml||'<p class="hint">Clique em <b>Analisar rede com IA</b> ou fa\u00e7a uma pergunta.</p>')+'</div>';
} else if(niTabName==='integrations'){
const st=netIntegrationStatus();
const cfg=netData.integrations||{};
h+='<div class="pcard"><b>Estado das integra\u00e7\u00f5es</b><span>Detec\u00e7\u00e3o feita a partir de portas/servi\u00e7os e softwares coletados. Status honesto: sem evid\u00eancia = n\u00e3o detectado. Nenhuma credencial \u00e9 armazenada aqui.</span></div>';
st.forEach(x=>{h+='<div class="frow" style="border:1px solid var(--line);border-radius:11px;margin-bottom:8px"><div class="fl"><b>'+esc(x.name)+'</b><span>'+esc(x.detail)+(x.note?' \u00b7 '+esc(x.note):'')+'</span></div><div class="fc"><span class="ni-badge '+(x.status==='detectado'?'on':(x.url?'warn':'off'))+'">'+esc(x.status)+'</span>'+(x.url?'<a class="act ghost" style="text-decoration:none;padding:5px 9px" href="'+esc(x.url)+'" target="_blank" rel="noopener">Abrir</a>':'')+'</div></div>';});
h+='<div class="grp"><div class="frow col"><div class="fl"><b>URLs das integra\u00e7\u00f5es (opcional)</b><span>Somente endere\u00e7os; nunca salve senhas ou tokens aqui.</span></div></div>';
h+='<div class="frow"><div class="fl"><b>MeshCentral</b><span>Administra\u00e7\u00e3o remota autorizada</span></div><div class="fc" style="min-width:240px"><input class="fi" id="niUrlMesh" value="'+esc(cfg.meshcentral_url||'')+'" placeholder="https://mesh.exemplo.local"></div></div>';
h+='<div class="frow"><div class="fl"><b>GLPI</b><span>Invent\u00e1rio corporativo</span></div><div class="fc" style="min-width:240px"><input class="fi" id="niUrlGlpi" value="'+esc(cfg.glpi_url||'')+'" placeholder="https://glpi.exemplo.local"></div></div>';
h+='<div class="frow"><div class="fl"><b>Zabbix</b><span>Monitoramento</span></div><div class="fc" style="min-width:240px"><input class="fi" id="niUrlZabbix" value="'+esc(cfg.zabbix_url||'')+'" placeholder="https://zabbix.exemplo.local"></div></div>';
h+='<div class="frow"><div class="fl"><b>WinRM</b><span>Observa\u00e7\u00e3o/URL de refer\u00eancia</span></div><div class="fc" style="min-width:240px"><input class="fi" id="niUrlWinrm" value="'+esc(cfg.winrm_url||'')+'" placeholder="https://host:5986/wsman"></div></div>';
h+='</div><div class="btnrow"><button class="act" type="button" onclick="niSaveIntegrations()">Salvar URLs no Drive</button></div>';
h+='<div class="pcard" style="margin-top:10px"><b>Administra\u00e7\u00e3o remota</b><span>'+(cfg.meshcentral_url?'MeshCentral configurado: <a href="'+esc(cfg.meshcentral_url)+'" target="_blank" rel="noopener">abrir painel</a>. ':'MeshCentral n\u00e3o configurado. ')+'A IA n\u00e3o executa comandos administrativos; qualquer a\u00e7\u00e3o remota deve ser feita por ferramenta autorizada com autentica\u00e7\u00e3o pr\u00f3pria.</span></div>';
}
body.innerHTML=h;
}
const NetIntelAPI={
listDevices:()=>netActiveDevices().map(netSafeDevice),
getDevice:(id)=>{const d=netActiveDevices().find(x=>x.id===id||x.ip===id||x.mac===id);return d?netSafeDevice(d):null},
getInventory:(id)=>{const d=NetIntelAPI.getDevice(id);return d?(d.inventory||null):null},
getMetrics:(id)=>{const d=NetIntelAPI.getDevice(id);return d?(d.metrics_history||[]):[]},
getEvents:(id)=>{const d=NetIntelAPI.getDevice(id);return d?(d.events||[]):[]},
recordScan:()=>{const sc=netCurrentScope();return sc==='client'?{scope:sc,last_scan_at:netData.client_last_scan_at||'',last_scan_count:netData.client_scan_count||0,last_scan_new:netData.client_last_scan_new||0}:{scope:sc,last_scan_at:netData.last_scan_at||'',last_scan_count:netData.last_scan_count||0,last_scan_new:netData.last_scan_new||0}},
syncInventory:(ip)=>niRefreshDevice(ip),
integrationsStatus:()=>netIntegrationStatus(),
aiAnalyze:(mode)=>netIntelAnalyze(mode||'analyze'),
aiQuery:(q)=>{const el=$('niQuery');if(el)el.value=q;return netIntelQuery();}
};
window.NetIntelAPI=NetIntelAPI;
/* ===================== PLATAFORMA BLUETOOTH ===================== */
const BT_COMPANIES={0x0001:'Nokia',0x0002:'Intel Corp.',0x0006:'Microsoft',0x000A:'Cambridge Silicon Radio (CSR)',0x000D:'Texas Instruments',0x000F:'Broadcom',0x001D:'Qualcomm',0x001F:'AVM Berlin',0x0022:'NEC',0x0024:'Alcatel',0x0025:'NXP Semiconductors',0x0030:'STMicroelectronics',0x0035:'Renesas',0x0046:'Sony Ericsson',0x004C:'Apple, Inc.',0x004F:'MediaTek',0x0054:'LG Electronics',0x0059:'Nordic Semiconductor',0x005D:'Realtek Semiconductor',0x0075:'Samsung Electronics',0x0087:'Garmin International',0x00C4:'Harman International (JBL)',0x00D1:'Logitech',0x00D2:'Huawei',0x00E0:'Google',0x00EC:'Xiaomi',0x012D:'Sony Corporation',0x0157:'Huami (Amazfit)',0x0171:'Amazon',0x02E5:'Espressif Systems'};
const BT_SERVICES={'1800':'Generic Access','1801':'Generic Attribute','1802':'Immediate Alert','1803':'Link Loss','1804':'Tx Power','1805':'Current Time','1808':'Glucose','1809':'Health Thermometer','180A':'Device Information','180D':'Heart Rate','180F':'Battery Service','1810':'Blood Pressure','1811':'Alert Notification','1812':'Human Interface Device (HID)','1813':'Scan Parameters','1814':'Running Speed and Cadence','1815':'Automation IO','1816':'Cycling Speed and Cadence','1818':'Cycling Power','1819':'Location and Navigation','181A':'Environmental Sensing','181B':'Body Composition','181C':'User Data','181D':'Weight Scale','181E':'Bond Management','1820':'Internet Protocol Support','1821':'Indoor Positioning','1822':'Pulse Oximeter','1825':'Object Transfer Service','1826':'Fitness Machine','1827':'Mesh Proxy','18F0':'Printer / Vendor (18F0)','FFE0':'UART Vendor (FFE0)','FFE1':'UART Vendor (FFE1)','FF00':'Vendor (FF00)','FF02':'Vendor (FF02)','FFF0':'Vendor (FFF0)','FFF1':'Vendor (FFF1)','FFF2':'Vendor (FFF2)'};
const BT_FILTER_SERVICES=['battery_service','device_information','generic_access','heart_rate','human_interface_device','0000ffe0-0000-1000-8000-00805f9b34fb','0000ff00-0000-1000-8000-00805f9b34fb','0000fff0-0000-1000-8000-00805f9b34fb','000018f0-0000-1000-8000-00805f9b34fb','49535343-fe7d-4ae5-8fa9-9fafd205e455','e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
const BT_FALLBACK_SERVICES=['generic_access','generic_attribute','device_information','battery_service','heart_rate','human_interface_device','0000ffe0-0000-1000-8000-00805f9b34fb','0000ff00-0000-1000-8000-00805f9b34fb','0000fff0-0000-1000-8000-00805f9b34fb','000018f0-0000-1000-8000-00805f9b34fb','49535343-fe7d-4ae5-8fa9-9fafd205e455','e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
const BT_CHARS={'2A00':'Device Name','2A01':'Appearance','2A04':'Peripheral Preferred Connection Parameters','2A05':'Service Changed','2A19':'Battery Level','2A24':'Model Number String','2A25':'Serial Number String','2A26':'Firmware Revision String','2A27':'Hardware Revision String','2A28':'Software Revision String','2A29':'Manufacturer Name String','2A2B':'Current Time','2A37':'Heart Rate Measurement','2A38':'Body Sensor Location','2A6E':'Temperature','2A6F':'Humidity','2A8A':'First Name','2A90':'Last Name'};
const BT_DESCRIPTORS={'2900':'Characteristic Extended Properties','2901':'Characteristic User Description','2902':'Client Characteristic Configuration (CCCD)','2903':'Server Characteristic Configuration','2904':'Characteristic Presentation Format','2905':'Characteristic Aggregate Format','2907':'External Report Reference','2908':'Report Reference'};
const BT_CATEGORIES=['fone/caixa de som','smartwatch','impressora','controle','TV','sensor','casa inteligente','PC/perif\u00e9rico','transfer\u00eancia de arquivos','outro/desconhecido'];
let btExplorerTab='devices',btExplorerDeviceId='',btExplorerServer=null,btExplorerDevice=null,btExplorerConnected=false,btNotifyMap={},btExplorerFilter='',btExplorerCat='';
let btLocalAgent={online:false,checked:false,status:null,note:'',lastBle:null,lastClassic:null,busy:false};
let btDiscoveryState={lastError:'',lastHint:'',ts:'',availability:null,availabilityChecked:false,grantedCount:null};
let btAvailabilityListenerAttached=false;
let btUsbState=null;
let btSerialState={port:null,reader:null,writer:null,info:null,lastTx:''};
let btAudioState={stream:null,ctx:null,analyser:null,raf:0,devices:[]};
function btNormUuid(u){
const s=String(u||'').toLowerCase().replace(/^0x/,'');
const m=s.match(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/);
if(m)return m[1];
if(/^[0-9a-f]{4}$/.test(s))return s;
return s;
}
function btUuidName(u){
const n=btNormUuid(u);
if(BT_SERVICES[n])return BT_SERVICES[n];
if(BT_CHARS[n])return BT_CHARS[n];
if(BT_DESCRIPTORS[n])return BT_DESCRIPTORS[n];
return 'UUID customizado';
}
function btCompanyName(id){
if(id===undefined||id===null||id==='')return '';
const n=Number(id);
if(isNaN(n))return String(id);
return BT_COMPANIES[n]||('Company ID 0x'+n.toString(16).toUpperCase());
}
function btBytesHex(dv){
try{const a=[];for(let i=0;i<dv.byteLength;i++)a.push(('0'+dv.getUint8(i).toString(16)).slice(-2));return a.join(' ')}catch(e){return ''}
}
function btFormatValue(dv,fmt){
try{
const bytes=new Uint8Array(dv.buffer,dv.byteOffset,dv.byteLength);
if(fmt==='hex')return btBytesHex(dv);
if(fmt==='bin')return Array.from(bytes).map(b=>('00000000'+b.toString(2)).slice(-8)).join(' ');
if(fmt==='int'){let v=0;for(let i=0;i<Math.min(4,bytes.length);i++)v+=bytes[i]*Math.pow(256,i);return String(v)}
const txt=new TextDecoder('utf-8',{fatal:false}).decode(bytes).replace(/\u0000/g,'').trim();
if(fmt==='json'){try{return JSON.stringify(JSON.parse(txt))}catch(e){return txt||btBytesHex(dv)}}
return txt||btBytesHex(dv);
}catch(e){return ''}
}
function btHexToBytes(hex){const out=[];String(hex||'').trim().split(/\s+/).forEach(x=>{if(/^[0-9a-fA-F]{2}$/.test(x))out.push(parseInt(x,16))});return new Uint8Array(out)}
function btFmtHex(hex,fmt){const b=btHexToBytes(hex);return btFormatValue(new DataView(b.buffer),fmt)}
function btPushHistory(d,ev,detail){
if(!d)return;
if(!Array.isArray(d.history))d.history=[];
d.history.unshift({ts:netNowIso(),event:ev,detail:detail||''});
if(d.history.length>30)d.history.length=30;
}
function btClassifyDevice(d){
if(!d)return {category:'desconhecido',confidence:0,reasons:[],unknown:true};
if(d.manual_category){
const cat=d.manual_category;
return {category:cat,confidence:100,reasons:['Classifica\u00e7\u00e3o manual pelo usu\u00e1rio'],unknown:cat==='outro/desconhecido'};
}
const name=String([d.name||'',d.generic_name||'',d.model||''].join(' ')).toLowerCase();
let man=String(d.manufacturer||'').toLowerCase();
const svcs=(d.services||[]).map(s=>btNormUuid(s&&(typeof s==='string'?s:(s.uuid||s.norm||''))));
const hasSvc=(u)=>svcs.indexOf(u)>=0;
const adv=d.advertisement||{};
const advUuids=(adv.uuids||[]).concat((adv.serviceData||[]).map(x=>x&&x.uuid)).map(u=>btNormUuid(u));
const hasAdv=(u)=>advUuids.indexOf(u)>=0;
if(Array.isArray(adv.manufacturerData)){
adv.manufacturerData.forEach(x=>{try{const cn=x&&(x.company||btCompanyName(x.company_id));if(cn)man+=' '+String(cn).toLowerCase()}catch(e){}});
}
const reasons=[];
const cat=(c,conf,r)=>{reasons.push(r);return {category:c,confidence:conf,reasons:reasons,unknown:false}};
if(/print|impressor|thermal|t[e\u00e9]rmica|escpos|esc\/pos|\bpos\b|tm-|xp-|mpt-|rpp|gp-|zebra|brother|epson|xprinter|goojprt|hprt|58mm|80mm/.test(name)||hasSvc('18f0')||hasAdv('18f0'))return cat('impressora',85,'Nome/servi\u00e7o compat\u00edvel com impressora (18F0/ESC-POS)');
if(/headphone|headset|fone|buds|airpods|speaker|caixa|sound|jbl|jfl|beats|audio|\u00e1udio|wh-|wf-|freebuds|redmi buds|boombox|soundcore|anker|edifier/.test(name)||/jbl|harman|jfl|sennheiser|bose|sony|beats|logitech|edifier/.test(man))return cat('fone/caixa de som',80,'Nome/fabricante de \u00e1udio');
if(/watch|band|pulseira|smartwatch|garmin|fitbit|amazfit|mi band|huawei watch|galaxy watch|galaxy fit|redmi watch|sm-r/.test(name)||hasSvc('180d')||hasAdv('180d')||/garmin|huami|amazfit/.test(man))return cat('smartwatch',80,'Nome ou servi\u00e7o de pulso/frequ\u00eancia card\u00edaca');
if(/\btv\b|bravia|smart tv|samsung tv|lg tv|roku|chromecast|fire tv|android tv|apple tv/.test(name))return cat('TV',75,'Nome de TV/streaming');
if(/keyboard|mouse|teclado|pc|laptop|desktop|notebook|logitech|mx keys|k380/.test(name)||/logitech/.test(man))return cat('PC/perif\u00e9rico',70,'Nome/fabricante de perif\u00e9rico/PC');
if(/controller|gamepad|joystick|xbox|dualshock|dualsense|8bitdo|controle|keylinker|gamesir|ipega|flydigi/.test(name))return cat('controle',85,'Nome de controle/gamepad');
if(hasSvc('181a')||hasSvc('1809')||hasSvc('181b')||hasSvc('181d')||hasSvc('181c')||hasSvc('1808')||hasSvc('1810')||hasSvc('1822')||hasAdv('181a'))return cat('sensor',80,'Servi\u00e7o padr\u00e3o de sensor/sa\u00fade');
if(/bulb|lamp|l\u00e2mpada|plug|tomada|tuya|smart|led|lock|fechadura|camera|c\u00e2mera|shelly|aqara|esp32|esp8266|hmsoft|jdy|at-09|mlt-bt05|bt04|hc-05|hc-06|nordic|uart|serial/.test(name))return cat('casa inteligente',70,'Nome sugestivo de casa inteligente/IoT');
if(hasSvc('1825')||hasAdv('1825'))return cat('transfer\u00eancia de arquivos',85,'Servi\u00e7o Object Transfer (1825)');
if(hasSvc('1812')||hasAdv('1812'))return cat('PC/perif\u00e9rico',70,'Servi\u00e7o HID (1812) - teclado/mouse/controle; confirme pelo nome');
return {category:'desconhecido',confidence:20,reasons:['Sem nome/assinatura reconhecida; conecte para ler Device Information e servi\u00e7os GATT ou classifique manualmente'],unknown:true};
}
function btApplyClassification(d){
if(!d)return d;
const c=btClassifyDevice(d);
d.category=c.category;d.confidence=c.confidence;d.reasons=c.reasons;d.unknown=!!c.unknown;
d.classification={category:c.category,confidence:c.confidence,reasons:c.reasons,unknown:!!c.unknown};
return d;
}
function btReclassifyAll(){
const devs=btList();
devs.forEach(d=>{try{btApplyClassification(d)}catch(e){}});
}
function btDiscoveryHint(err){
const name=String((err&&err.name)||'');
const msg=String((err&&err.message)||err||'');
const low=(name+' '+msg).toLowerCase();
const useFilter=!!($('btSvcFilter')&&$('btSvcFilter').checked);
if(low.indexOf('notfounderror')>=0){
if(low.indexOf('cancel')>=0)return 'Discovery cancelado pelo usuario.';
if(low.indexOf('no bluetooth devices')>=0||low.indexOf('no devices')>=0||low.indexOf('not found')>=0||low.indexOf('adapter')>=0){
let h='NotFoundError: nenhum dispositivo Bluetooth encontrado no alcance (sintoma do relato antigo issues.chromium.org/issues/40429776, Chrome 46/macOS). Verifique se o Bluetooth do sistema esta ligado e se o Chrome/Edge tem permissao; confira o adaptador em chrome://bluetooth-internals/#devices;';
if(useFilter)h+=' o filtro de servicos (#btSvcFilter) pode ocultar aparelhos que nao anunciam esses UUIDs - desmarque e tente sem filtro (acceptAllDevices);';
h+=' aproxime o aparelho e tente novamente.';
return h;
}
return 'NotFoundError no discovery: nenhum dispositivo encontrado ou selecao cancelada. Verifique Bluetooth ligado, permissoes do sistema, filtro de servicos e chrome://bluetooth-internals/#devices.';
}
if(low.indexOf('securityerror')>=0||low.indexOf('notallowederror')>=0)return 'SecurityError/NotAllowedError: o navegador bloqueou o Web Bluetooth. Use HTTPS (ou localhost), clique diretamente no botao e permita Bluetooth nas configuracoes do navegador/sistema.';
if(low.indexOf('notsupportederror')>=0)return 'NotSupportedError: Web Bluetooth indisponivel neste navegador/sistema ou adaptador Bluetooth desligado/ausente. Use Chrome/Edge atualizado em HTTPS e verifique o adaptador.';
if(low.indexOf('networkerror')>=0)return 'NetworkError: falha de radio/adaptador Bluetooth. Verifique se o Bluetooth do sistema esta ligado e tente novamente.';
if(low.indexOf('invalidstateerror')>=0)return 'InvalidStateError: ja existe uma solicitacao de discovery em andamento ou o adaptador nao esta pronto. Feche o seletor anterior e tente novamente.';
if(low.indexOf('typeerror')>=0)return 'TypeError: opcoes de requestDevice invalidas ou Web Bluetooth sem suporte a acceptAllDevices/filtros neste navegador.';
return msg||name||'Falha no discovery Bluetooth';
}
function btGattHint(err){
const name=String((err&&err.name)||'');
const msg=String((err&&err.message)||err||'');
const low=(name+' '+msg).toLowerCase();
if(low.indexOf('gatt error unknown')>=0||low.indexOf('notsupportederror')>=0){
return 'GATT Error unknown/NotSupportedError: no Windows 10 2004+ o sistema pode enviar Find By Type Value Request/Read By Type Request que o firmware do periferico nao implementa (whatwg/bluetooth#532), ou faltar o descritor CCCD 0x2902 (BLE2902) para notificacoes. O comando ausente pertence ao firmware do aparelho, nao ao JavaScript/Web Bluetooth. Tente atualizar o firmware do aparelho, parear antes nas configuracoes do Windows ou testar em outro sistema/adaptador.';
}
if(low.indexOf('networkerror')>=0)return 'NetworkError: aparelho fora de alcance, desligado ou conexao BLE perdida. Aproxime e tente conectar novamente.';
if(low.indexOf('notfounderror')>=0)return 'NotFoundError: servico/caracteristica nao encontrado no aparelho (pode nao existir ou nao estar autorizado em optionalServices).';
if(low.indexOf('securityerror')>=0||low.indexOf('notauthorizederror')>=0)return 'SecurityError/NotAuthorizedError: permissao negada ou dispositivo nao autorizado. Use Discovery Bluetooth para autorizar novamente.';
if(low.indexOf('invalidstateerror')>=0)return 'InvalidStateError: o GATT nao esta conectado. Conecte novamente antes de ler/escrever.';
return msg||name||'Falha GATT desconhecida';
}
function btWithTimeout(p,ms,label){
return new Promise((resolve,reject)=>{
let done=false;
const tid=setTimeout(()=>{if(!done){done=true;reject(new Error('timeout '+(label||'gatt')))}},ms);
Promise.resolve(p).then(v=>{if(!done){done=true;clearTimeout(tid);resolve(v)}},e=>{if(!done){done=true;clearTimeout(tid);reject(e)}});
});
}
async function btEnumerateGatt(srv,info){
const services=[];
const readSvc=async(s)=>{
const so={uuid:s.uuid,norm:btNormUuid(s.uuid),name:btUuidName(s.uuid),chars:[]};
try{
const chars=await btWithTimeout(s.getCharacteristics(),4000,'characteristics');
for(const c of chars){
const props={};
try{const p=c.properties;props.read=!!p.read;props.write=!!p.write;props.writeWithoutResponse=!!p.writeWithoutResponse;props.notify=!!p.notify;props.indicate=!!p.indicate;props.broadcast=!!p.broadcast;}catch(e){}
so.chars.push({uuid:c.uuid,norm:btNormUuid(c.uuid),name:btUuidName(c.uuid),properties:props});
}
}catch(e){}
return so;
};
let lastErr=null;
try{
const list=await btWithTimeout(srv.getPrimaryServices(),8000,'primaryServices');
for(const s of list)services.push(await readSvc(s));
}catch(e){
lastErr=e;
info.gatt_error=String((e&&e.message)||e||'').slice(0,240);
info.gatt_hint=btGattHint(e);
const seen={};
for(const u of BT_FALLBACK_SERVICES){
try{
const s=await btWithTimeout(srv.getPrimaryService(u),1200,u);
const so=await readSvc(s);
if(!seen[so.norm]){seen[so.norm]=1;services.push(so);}
}catch(e2){}
}
if(services.length){
info.gatt_fallback=true;
info.gatt_hint+=' Enumeracao parcial por UUIDs conhecidos: '+services.length+' servico(s).';
btPushHistory(info,'gatt_fallback','getPrimaryServices falhou ('+info.gatt_error+'); fallback encontrou '+services.length+' servico(s)');
}else{
btPushHistory(info,'gatt_error','Falha ao enumerar GATT: '+info.gatt_hint);
}
}
if(!lastErr){info.gatt_error='';info.gatt_hint='';info.gatt_fallback=false;}
info.services=services;
info.services_count=services.length;
return services;
}
async function btReadUuidChar(srv,svcUuid,charUuid){
try{const s=await srv.getPrimaryService(svcUuid);const c=await s.getCharacteristic(charUuid);const v=await c.readValue();return new TextDecoder().decode(v).trim()}catch(e){return ''}
}
async function btReadIdentity(srv,rec){
if(!srv||!rec)return;
try{
const bs=await srv.getPrimaryService('battery_service');
const bc=await bs.getCharacteristic('battery_level');
const bv=await bc.readValue();
rec.battery=bv.getUint8(0);
}catch(e){}
try{
const ds=await srv.getPrimaryService('device_information');
const rd=async(u)=>{try{const c=await ds.getCharacteristic(u);const v=await c.readValue();return new TextDecoder().decode(v).trim();}catch(e){return ''}};
rec.manufacturer=(await rd('manufacturer_name_string'))||rec.manufacturer||'';
rec.model=(await rd('model_number_string'))||rec.model||'';
rec.firmware=(await rd('firmware_revision_string'))||rec.firmware||'';
rec.hardware=(await rd('hardware_revision_string'))||rec.hardware||'';
rec.serial=(await rd('serial_number_string'))||rec.serial||'';
rec.software=(await rd('software_revision_string'))||rec.software||'';
}catch(e){}
try{
const gn=await btReadUuidChar(srv,'generic_access','device_name');
if(gn)rec.generic_name=gn;
}catch(e){}
const cur=String(rec.name||'');
const generic=!cur||cur==='Dispositivo Bluetooth'||cur.indexOf('BLE ')===0;
if(generic){
if(rec.generic_name)rec.name=rec.generic_name;
else{
const alt=[rec.model,rec.manufacturer].filter(Boolean).join(' ').trim();
if(alt)rec.name=alt;
}
}
}
async function btWatchAdvertisements(device,info){
if(!device||typeof device.watchAdvertisements!=='function')return;
try{
device.addEventListener('advertisementreceived',function(ev){
try{
const ad={name:ev.name||'',appearance:(ev.appearance!==undefined?ev.appearance:null),rssi:ev.rssi,txPower:ev.txPower,uuids:(ev.uuids||[]).map(String),manufacturerData:[],serviceData:[]};
try{ev.manufacturerData.forEach((v,k)=>ad.manufacturerData.push({company_id:k,company:btCompanyName(k),hex:btBytesHex(v)}))}catch(e){}
try{ev.serviceData.forEach((v,k)=>ad.serviceData.push({uuid:String(k),hex:btBytesHex(v)}))}catch(e){}
info.advertisement=ad;
const genericName=(n)=>!n||n==='Dispositivo Bluetooth'||String(n).indexOf('BLE ')===0;
if(ad.name&&genericName(info.name))info.name=ad.name;
const rec=btList().find(x=>x.id===info.id);
if(rec){
rec.advertisement=ad;
let renamed=false;
if(ad.name&&genericName(rec.name)){rec.name=ad.name;renamed=true;}
btApplyClassification(rec);
btPushHistory(rec,'advertisement','Publicidade BLE recebida'+(ad.name?' ('+ad.name+')':'')+' (RSSI '+ad.rssi+')');
saveNetworkDrive();
if(renamed)renderBluetooth();
if($('pBtExplorer')&&$('pBtExplorer').classList.contains('on'))renderBtExplorer();
}
}catch(e){}
});
await device.watchAdvertisements();
}catch(e){}
}
async function btAgentFetch(path,timeoutMs){
const ctl=new AbortController();const tid=setTimeout(()=>ctl.abort(),timeoutMs||6000);
try{
const r=await fetch('http://127.0.0.1:8769'+path,{signal:ctl.signal,cache:'no-store'});
clearTimeout(tid);
let j={};try{j=await r.json()}catch(e){}
return {ok:r.ok&&j&&j.ok!==false,status:r.status,data:j};
}catch(e){
clearTimeout(tid);
return {ok:false,status:0,error:(e&&e.message)||String(e||'falha'),data:null};
}
}
async function btCheckLocalAgent(showToast){
const res=await btAgentFetch('/status',1800);
if(res.ok&&res.data){
const j=res.data;
const parts=['bleak '+(j.bleak_available?'ok':'ausente'),'Classic '+(j.pybluez_available?'PyBluez ok':(j.windows_known_fallback?'conhecidos Windows':'indisponivel'))];
const note='Agente local ativo v'+(j.version||'?')+' ('+parts.join(', ')+')';
btLocalAgent=Object.assign({},btLocalAgent,{online:true,checked:true,status:j,note:note,error:''});
if(showToast)toast(note);
return btLocalAgent;
}
let note='Agente local n\u00e3o respondeu em 127.0.0.1:8769 (opcional).';
if(location.protocol==='https:')note='P\u00e1gina em HTTPS: o navegador pode bloquear http://127.0.0.1:8769 (conte\u00fado misto). Abra a p\u00e1gina via http://192.168.0.15 ou execute o agente localmente.';
btLocalAgent=Object.assign({},btLocalAgent,{online:false,checked:true,status:null,note:note,error:(res&&res.error)||''});
if(showToast)toast(note);
return btLocalAgent;
}
async function btCheckAvailability(){
if(!navigator.bluetooth||typeof navigator.bluetooth.getAvailability!=='function'){
btDiscoveryState.availability=null;btDiscoveryState.availabilityChecked=true;btRenderDiag();return null;
}
try{
const av=await navigator.bluetooth.getAvailability();
btDiscoveryState.availability=!!av;btDiscoveryState.availabilityChecked=true;
}catch(e){
btDiscoveryState.availability=null;btDiscoveryState.availabilityChecked=true;
}
btRenderDiag();
return btDiscoveryState.availability;
}
function btInitAvailability(){
if(!navigator.bluetooth||btAvailabilityListenerAttached)return;
btAvailabilityListenerAttached=true;
try{
if(typeof navigator.bluetooth.addEventListener==='function'){
navigator.bluetooth.addEventListener('availabilitychanged',function(ev){
try{
btDiscoveryState.availability=!!(ev&&ev.value!==undefined?ev.value:ev);
btDiscoveryState.availabilityChecked=true;
btRenderDiag();
}catch(e){}
});
}
}catch(e){}
btCheckAvailability();
}
function btDiagHtml(){
const bt=!!navigator.bluetooth;
const sec=!!(typeof window!=='undefined'&&window.isSecureContext);
const av=btDiscoveryState.availability;
const avTxt=!bt?'sem Web Bluetooth':(av===null?(btDiscoveryState.availabilityChecked?'nao suportado':'verificando...'):(av?'disponivel':'indisponivel/desligado'));
const granted=(btDiscoveryState.grantedCount===null||btDiscoveryState.grantedCount===undefined)?'-':String(btDiscoveryState.grantedCount);
const filt=!!($('btSvcFilter')&&$('btSvcFilter').checked);
let h='<b>Diagnostico Bluetooth (Web Bluetooth / Chrome)</b>';
h+='<span>API Web Bluetooth: '+(bt?'sim':'nao')+' \u00b7 Contexto seguro (HTTPS/localhost): '+(sec?'sim':'nao')+' \u00b7 Adaptador (getAvailability): '+esc(avTxt)+' \u00b7 Dispositivos autorizados (getDevices): '+esc(granted)+' \u00b7 Filtro de servicos: '+(filt?'ativo':'desativado')+' \u00b7 Agente local: '+(btLocalAgent.online?'online':'offline')+'</span>';
if(btDiscoveryState.lastError){
h+='<span style="display:block;margin-top:4px"><b>Ultimo erro de discovery:</b> '+esc(btDiscoveryState.lastError)+(btDiscoveryState.ts?' ('+esc(btDiscoveryState.ts)+')':'')+'<br>'+esc(btDiscoveryState.lastHint||btDiscoveryHint(btDiscoveryState.lastError))+'</span>';
}
h+='<span style="display:block;margin-top:4px">Rotulo nativo <b>Dispositivo desconhecido ou nao suportado</b>: aparece quando o aparelho BLE nao anuncia nome; a pagina Web Bluetooth nao pode alterar o seletor do Chrome/Edge. Use o filtro de servicos para reduzir a lista, inspecione em <code>chrome://bluetooth-internals/#devices</code> e, apos selecionar, o explorador le GATT/Device Information e watchAdvertisements para identificar. O issue <code>issues.chromium.org/issues/40429776</code> e um relato antigo (2015, Chrome 46/macOS) de <b>NotFoundError: No Bluetooth devices in range</b> (nenhum aparelho encontrado), nao um comando/fix do rotulo.</span>';
h+='<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="act ghost" type="button" onclick="btRefreshDiag(true)">&#128300; Diagnosticar agora</button></div>';
return h;
}
function btRenderDiag(){
const html=btDiagHtml();
const a=$('btDiagBox');if(a)a.innerHTML=html;
const b=$('btExpDiag');if(b)b.innerHTML=html;
}
async function btRefreshDiag(showToast){
if(navigator.bluetooth&&typeof navigator.bluetooth.getDevices==='function'){
try{const arr=await navigator.bluetooth.getDevices();btDiscoveryState.grantedCount=arr.length;}catch(e){btDiscoveryState.grantedCount=null;}
}
await btCheckAvailability();
btRenderDiag();
if(showToast){
const av=btDiscoveryState.availability;
const sec=!!(typeof window!=='undefined'&&window.isSecureContext);
toast('Diagnostico Bluetooth: API '+(navigator.bluetooth?'ok':'ausente')+', contexto seguro '+(sec?'sim':'nao')+', adaptador '+(av===null?'indeterminado':(av?'disponivel':'indisponivel/desligado'))+', filtro '+(($('btSvcFilter')&&$('btSvcFilter').checked)?'ativo':'desativado'));
}
}
async function btAgentScanBle(){
if(btLocalAgent.busy){toast('Aguarde a opera\u00e7\u00e3o do agente local');return}
if(!btLocalAgent.online)await btCheckLocalAgent(false);
if(!btLocalAgent.online){toast(btLocalAgent.note||'Agente local offline');return}
btLocalAgent.busy=true;toast('Consultando BLE via agente local (bleak)...');
try{
const res=await btAgentFetch('/scan?timeout=6',12000);
if(!res.ok||!res.data||!res.data.ok){
const msg=(res.data&&res.data.error)||res.error||('HTTP '+res.status);
btLocalAgent.lastBle={ok:false,error:msg,devices:[]};
toast('Scan BLE local: '+msg);
}else{
const list=res.data.devices||[];
btLocalAgent.lastBle={ok:true,ts:netNowIso(),devices:list,source:res.data.source||'bleak'};
toast('Agente local BLE: '+list.length+' dispositivo(s)');
}
}catch(e){btLocalAgent.lastBle={ok:false,error:String(e),devices:[]};toast('Falha no agente local: '+e)}
btLocalAgent.busy=false;
if($('pBtExplorer')&&$('pBtExplorer').classList.contains('on'))renderBtExplorer();
}
async function btAgentScanClassic(){
if(btLocalAgent.busy){toast('Aguarde a opera\u00e7\u00e3o do agente local');return}
if(!btLocalAgent.online)await btCheckLocalAgent(false);
if(!btLocalAgent.online){toast(btLocalAgent.note||'Agente local offline');return}
btLocalAgent.busy=true;toast('Consultando Bluetooth Classic via agente local...');
try{
const res=await btAgentFetch('/classic/scan',12000);
if(!res.ok||!res.data||!res.data.ok){
const msg=(res.data&&res.data.error)||res.error||('HTTP '+res.status);
btLocalAgent.lastClassic={ok:false,error:msg,devices:[],warning:(res.data&&res.data.warning)||''};
toast('Classic local: '+msg);
}else{
const list=res.data.devices||[];
btLocalAgent.lastClassic={ok:true,ts:netNowIso(),devices:list,mode:res.data.mode||'',warning:res.data.warning||'',active:!!res.data.active};
toast('Classic local: '+list.length+' dispositivo(s)'+(res.data.active?'':' (lista conhecida do Windows)'));
}
}catch(e){btLocalAgent.lastClassic={ok:false,error:String(e),devices:[]};toast('Falha no agente local: '+e)}
btLocalAgent.busy=false;
if($('pBtExplorer')&&$('pBtExplorer').classList.contains('on'))renderBtExplorer();
}
async function btAgentImport(mode){
const src=mode==='classic'?btLocalAgent.lastClassic:btLocalAgent.lastBle;
if(!src||!src.ok||!(src.devices||[]).length){toast('Nenhum resultado para importar');return}
const devs=btList();let added=0,updated=0;
src.devices.forEach(x=>{
const addr=String(x.address||x.id||'').trim();
if(!addr)return;
const kind=(mode==='ble'||x.type==='ble')?'ble':'classic';
const id=kind+':'+addr;
let rec=devs.find(d=>d.id===id||String(d.id||'').toUpperCase()===addr.toUpperCase());
const name=(x.name||'').trim()||((kind==='ble'?'BLE ':'Classic ')+addr);
const paired=(x.paired!==undefined)?!!x.paired:(kind==='classic'&&x.source==='windows_pnp');
if(!rec){
rec={id:id,name:name,pin:null,paired:paired,connected:false,auto_connect:false,source:'local-agent-'+mode,first_seen:netNowIso(),updated_at:new Date().toISOString(),history:[]};
devs.push(rec);added++;
}else{updated++;}
rec.last_seen=netNowIso();
if(x.rssi!==undefined&&x.rssi!==null)rec.rssi=x.rssi;
if(x.tx_power!==undefined)rec.tx_power=x.tx_power;
if(x.service_uuids)rec.service_uuids=x.service_uuids;
if(x.manufacturer_data)rec.manufacturer_data=x.manufacturer_data;
if(x.service_data)rec.service_data=x.service_data;
if(x.type)rec.classic_type=x.type;
if(name&&(!rec.name||rec.name==='Dispositivo Bluetooth'||rec.name.indexOf('BLE ')===0))rec.name=name;
if(kind==='ble')rec.advertisement={rssi:x.rssi,txPower:x.tx_power,uuids:x.service_uuids||[],manufacturerData:Object.keys(x.manufacturer_data||{}).map(k=>({company_id:Number(k),company:btCompanyName(Number(k)),hex:x.manufacturer_data[k]})),serviceData:Object.keys(x.service_data||{}).map(k=>({uuid:k,hex:x.service_data[k]}))};
btApplyClassification(rec);
btPushHistory(rec,'local-agent','Importado via agente local ('+mode+')');
});
await saveNetworkDrive();renderBluetooth();
if($('pBtExplorer')&&$('pBtExplorer').classList.contains('on'))renderBtExplorer();
toast('Importados via agente local: '+added+' novo(s), '+updated+' atualizado(s)');
}
function openBtExplorer(tab){
if(tab)btExplorerTab=tab;
if(!btExplorerDeviceId){const l=btList();if(l.length)btExplorerDeviceId=l[0].id;}
openPanel('pBtExplorer');
btInitAvailability();
renderBtExplorer();
btRefreshDiag(false);
btCheckLocalAgent(false).then(()=>{if(btExplorerTab==='modules'&&$('pBtExplorer')&&$('pBtExplorer').classList.contains('on'))renderBtExplorer();});
}
function btTab(t){btExplorerTab=t;renderBtExplorer();}
function btSelected(){return btList().find(d=>d.id===btExplorerDeviceId)||null;}
function btExplorerSelect(id){btExplorerDeviceId=id;renderBtExplorer();}
function btAttrId(id){return esc(encodeURIComponent(String(id||'')));}
function btInspectSelected(){if(btExplorerDeviceId)inspectBtDevice(btExplorerDeviceId);}
async function btFindGranted(id){
if(!navigator.bluetooth||typeof navigator.bluetooth.getDevices!=='function')return null;
try{const arr=await navigator.bluetooth.getDevices();return arr.find(x=>x.id===id)||null}catch(e){return null}
}
async function btExplorerConnect(id){
id=id||btExplorerDeviceId;
const rec=btList().find(x=>x.id===id);
if(!navigator.bluetooth){toast('Navegador sem Web Bluetooth');return}
if(!rec){toast('Dispositivo n\u00e3o encontrado na lista');return}
const g=await btFindGranted(id);
if(!g){toast('Permiss\u00e3o expirada ou dispositivo n\u00e3o autorizado. Use Discovery Bluetooth para autorizar novamente.');return}
try{
toast('Conectando a '+(rec.name||rec.id)+'...');
const srv=await g.gatt.connect();
btExplorerServer=srv;btExplorerDevice=g;btExplorerConnected=true;
rec.connected=true;rec.updated_at=netNowIso();
await btReadIdentity(srv,rec);
await btEnumerateGatt(srv,rec);
btApplyClassification(rec);btPushHistory(rec,'connected','Conectado pelo explorador');
await saveNetworkDrive();renderBluetooth();renderBtExplorer();
toast('Conectado: '+(rec.name||rec.id));
}catch(e){
const raw=String((e&&e.message)||e||'').slice(0,240);
rec.gatt_error=raw;rec.gatt_hint=btGattHint(e);
btPushHistory(rec,'error','Falha ao conectar: '+rec.gatt_hint);
await saveNetworkDrive();
toast('Falha ao conectar: '+rec.gatt_hint.slice(0,220));
if($('pBtExplorer')&&$('pBtExplorer').classList.contains('on'))renderBtExplorer();
}
}
async function btExplorerDisconnect(){
const rec=btSelected();
try{if(btExplorerDevice&&btExplorerDevice.gatt&&btExplorerDevice.gatt.connected)btExplorerDevice.gatt.disconnect()}catch(e){}
btExplorerServer=null;btExplorerDevice=null;btExplorerConnected=false;btNotifyMap={};
if(rec){rec.connected=false;btPushHistory(rec,'disconnected','Desconectado pelo explorador');await saveNetworkDrive();renderBluetooth();}
renderBtExplorer();toast('Desconectado');
}
async function btGetServiceChar(svcUuid,charUuid){
if(!btExplorerServer)throw new Error('Conecte o dispositivo primeiro');
const s=await btExplorerServer.getPrimaryService(svcUuid);
return await s.getCharacteristic(charUuid);
}
async function btReadCharacteristic(svcUuid,charUuid){
const rec=btSelected();if(!rec)return;
try{
const c=await btGetServiceChar(svcUuid,charUuid);
const v=await c.readValue();
const fmt=($('btFmt')?$('btFmt').value:'text');
const val=btFormatValue(v,fmt);
if(!rec.last_values)rec.last_values={};
rec.last_values[btNormUuid(charUuid)]=btBytesHex(v);
btPushHistory(rec,'read','Leitura de '+btUuidName(charUuid)+' ('+btNormUuid(charUuid)+'): '+val.slice(0,80));
await saveNetworkDrive();
renderBtExplorer();
toast('Lido: '+val.slice(0,80));
}catch(e){toast('Falha na leitura: '+(e&&e.message?e.message:e))}
}
async function btWriteCharacteristic(svcUuid,charUuid){
const rec=btSelected();if(!rec)return;
const input=await qPrompt('Valor a enviar (texto ou hex:01 02 03)','texto ou hex:...','Enviar');
if(input===null)return;
try{
const c=await btGetServiceChar(svcUuid,charUuid);
let bytes;
if(/^hex:/i.test(input)){
const h=input.replace(/^hex:/i,'').replace(/[^0-9a-fA-F]/g,'');
if(h.length%2!==0)throw new Error('Hex com quantidade \u00edmpar de d\u00edgitos');
const a=new Uint8Array(h.length/2);
for(let i=0;i<a.length;i++)a[i]=parseInt(h.substr(i*2,2),16);
bytes=a;
} else bytes=new TextEncoder().encode(input);
if(bytes.length>512)throw new Error('Limite de 512 bytes por escrita');
const props=c.properties||{};
if(props.writeWithoutResponse&&!props.write){await c.writeValueWithoutResponse(bytes)}
else if(props.write){await c.writeValue(bytes)}
else throw new Error('Caracter\u00edstica n\u00e3o permite escrita');
btPushHistory(rec,'write','Escrita em '+btUuidName(charUuid)+' ('+bytes.length+' bytes)');
await saveNetworkDrive();toast('Enviado ('+bytes.length+' bytes)');renderBtExplorer();
}catch(e){toast('Falha na escrita: '+(e&&e.message?e.message:e))}
}
async function btToggleNotify(svcUuid,charUuid){
const rec=btSelected();if(!rec)return;
const key=btNormUuid(charUuid);
try{
const c=await btGetServiceChar(svcUuid,charUuid);
if(btNotifyMap[key]){
try{await c.stopNotifications()}catch(e){}
try{c.removeEventListener('characteristicvaluechanged',btNotifyMap[key])}catch(e){}
delete btNotifyMap[key];
btPushHistory(rec,'notify','Notifica\u00e7\u00f5es desativadas em '+btUuidName(charUuid));
toast('Notifica\u00e7\u00f5es desativadas');
}else{
const handler=(ev)=>{
try{
const v=ev.target.value;
const hex=btBytesHex(v);
if(!rec.last_values)rec.last_values={};
rec.last_values[key]=hex;
const fmt=($('btFmt')?$('btFmt').value:'text');
const val=btFormatValue(v,fmt);
const el=$('btVal_'+key);if(el)el.textContent=val;
}catch(e){}
};
c.addEventListener('characteristicvaluechanged',handler);
await c.startNotifications();
btNotifyMap[key]=handler;
btPushHistory(rec,'notify','Notifica\u00e7\u00f5es ativadas em '+btUuidName(charUuid));
toast('Notifica\u00e7\u00f5es ativadas');
}
await saveNetworkDrive();renderBtExplorer();
}catch(e){toast('Falha nas notifica\u00e7\u00f5es: '+(e&&e.message?e.message:e))}
}
function btExportDevice(id){
const d=btList().find(x=>x.id===(id||btExplorerDeviceId));
if(!d){toast('Selecione um dispositivo');return}
const blob=new Blob([JSON.stringify(d,null,2)],{type:'application/json'});
const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='bluetooth-'+(netSlug({hostname:d.name,ip:d.id})||'device')+'.json';
document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
toast('Dispositivo exportado em JSON');
}
async function btClassifyManual(id,cat){
const d=btList().find(x=>x.id===(id||btExplorerDeviceId));if(!d)return;
d.manual_category=cat||'outro/desconhecido';
btApplyClassification(d);
btPushHistory(d,'classify','Classifica\u00e7\u00e3o manual: '+d.manual_category);
await saveNetworkDrive();renderBluetooth();renderBtExplorer();
toast('Classifica\u00e7\u00e3o salva: '+d.manual_category);
}
async function btClassifyManualByIndex(idx,cat){
const unk=btList().filter(d=>d.unknown||(d.category||'desconhecido')==='desconhecido');
const d=unk[idx];if(!d)return;
return btClassifyManual(d.id,cat);
}
function btConcatBytes(chunks){
let len=0;chunks.forEach(c=>len+=c.length);
const out=new Uint8Array(len);let off=0;
chunks.forEach(c=>{out.set(c,off);off+=c.length});
return out;
}
function btEscPosQr(text){
const data=new TextEncoder().encode(String(text||''));const n=data.length+3;
const chunks=[];
chunks.push(new Uint8Array([0x1D,0x28,0x6B,0x04,0x00,0x31,0x41,0x32,0x00]));
chunks.push(new Uint8Array([0x1D,0x28,0x6B,0x03,0x00,0x31,0x43,0x06]));
chunks.push(new Uint8Array([0x1D,0x28,0x6B,0x03,0x00,0x31,0x45,0x30]));
chunks.push(new Uint8Array([0x1D,0x28,0x6B,n&0xFF,(n>>8)&0xFF,0x31,0x50,0x30]));
chunks.push(data);
chunks.push(new Uint8Array([0x1D,0x28,0x6B,0x03,0x00,0x31,0x51,0x30]));
return chunks;
}
function btEscPosBuild(text,qr){
const enc=new TextEncoder();
const chunks=[new Uint8Array([0x1B,0x40]),enc.encode(String(text||'')+'\n')];
if(qr)chunks.push.apply(chunks,btEscPosQr(qr));
chunks.push(new Uint8Array([0x1B,0x64,0x03,0x1D,0x56,0x00]));
return btConcatBytes(chunks);
}
async function btPrintEscPos(){
const rec=btSelected();
if(!rec){toast('Selecione um dispositivo');return}
const txt=($('btPrintText')?$('btPrintText').value:'');
const qr=($('btPrintQr')?$('btPrintQr').value:'');
if(!txt.trim()&&!qr.trim()){toast('Informe o texto ou o conte\u00fado do QR Code');return}
if(!btExplorerServer){toast('Conecte a impressora pelo explorador (aba GATT/Impressora) primeiro');return}
try{
const svcList=await btExplorerServer.getPrimaryServices();
let target=null;
for(const s of svcList){
const sn=btNormUuid(s.uuid);
const prefer=(sn==='18f0'||sn==='ffe0'||sn==='ff00'||sn==='fff0'||sn==='ae30');
let chars=[];try{chars=await s.getCharacteristics()}catch(e){}
for(const c of chars){
const p=c.properties||{};
if(p.write||p.writeWithoutResponse){
if(prefer){target=c;break}
if(!target)target=c;
}
}
if(target&&prefer)break;
}
if(!target){toast('Nenhuma caracter\u00edstica grav\u00e1vel encontrada. Este dispositivo pode n\u00e3o ser compat\u00edvel com ESC/POS via BLE.');return}
const bytes=btEscPosBuild(txt,qr);
if(bytes.length>4096){toast('Conte\u00fado grande demais para impress\u00e3o BLE (m\u00e1x. 4096 bytes)');return}
const chunk=100;
for(let off=0;off<bytes.length;off+=chunk){
const part=bytes.slice(off,off+chunk);
const p=target.properties||{};
if(p.writeWithoutResponse&&!p.write)await target.writeValueWithoutResponse(part);
else await target.writeValue(part);
await new Promise(r=>setTimeout(r,35));
}
btPushHistory(rec,'print','Trabalho ESC/POS enviado ('+bytes.length+' bytes'+(qr?', com QR':'')+')');
await saveNetworkDrive();renderBtExplorer();
toast('Trabalho enviado para a impressora ('+bytes.length+' bytes)');
}catch(e){toast('Falha na impress\u00e3o: '+(e&&e.message?e.message:e))}
}
async function btAudioList(){
if(!navigator.mediaDevices||!navigator.mediaDevices.enumerateDevices){toast('MediaDevices indispon\u00edvel neste navegador');return}
try{
const all=await navigator.mediaDevices.enumerateDevices();
btAudioState.devices=all.filter(d=>d.kind==='audioinput'||d.kind==='audiooutput');
renderBtExplorer();
}catch(e){toast('Falha ao listar dispositivos de \u00e1udio: '+e)}
}
async function btAudioStart(){
if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast('Microfone indispon\u00edvel neste navegador');return}
try{
btAudioStop();
const stream=await navigator.mediaDevices.getUserMedia({audio:true});
const AC=window.AudioContext||window.webkitAudioContext;
const ctx=new AC();
const src=ctx.createMediaStreamSource(stream);
const analyser=ctx.createAnalyser();analyser.fftSize=256;
src.connect(analyser);
btAudioState.stream=stream;btAudioState.ctx=ctx;btAudioState.analyser=analyser;
const data=new Uint8Array(analyser.frequencyBinCount);
const tick=()=>{
if(!btAudioState.analyser)return;
try{
btAudioState.analyser.getByteTimeDomainData(data);
let sum=0;for(let i=0;i<data.length;i++){const v=(data[i]-128)/128;sum+=v*v}
const rms=Math.sqrt(sum/data.length);
const pct=Math.min(100,Math.round(rms*400));
const el=$('btMicLevel');if(el)el.style.width=pct+'%';
const tx=$('btMicPct');if(tx)tx.textContent=pct+'%';
}catch(e){}
btAudioState.raf=requestAnimationFrame(tick);
};
tick();renderBtExplorer();toast('Captura de microfone iniciada (permiss\u00e3o concedida)');
}catch(e){toast('Falha no microfone: '+(e&&e.message?e.message:e))}
}
function btAudioStop(){
try{if(btAudioState.raf)cancelAnimationFrame(btAudioState.raf)}catch(e){}
try{if(btAudioState.stream)btAudioState.stream.getTracks().forEach(t=>t.stop())}catch(e){}
try{if(btAudioState.ctx&&btAudioState.ctx.state!=='closed')btAudioState.ctx.close()}catch(e){}
btAudioState.stream=null;btAudioState.ctx=null;btAudioState.analyser=null;btAudioState.raf=0;
const el=$('btMicLevel');if(el)el.style.width='0%';
const tx=$('btMicPct');if(tx)tx.textContent='0%';
}
function btAudioTone(){
try{
const AC=window.AudioContext||window.webkitAudioContext;if(!AC){toast('Web Audio indispon\u00edvel');return}
const ctx=new AC();const osc=ctx.createOscillator();const gain=ctx.createGain();
osc.frequency.value=440;gain.gain.value=0.08;osc.connect(gain);gain.connect(ctx.destination);
osc.start();setTimeout(()=>{try{osc.stop();ctx.close()}catch(e){}},500);
toast('Tom de teste 440 Hz reproduzido na sa\u00edda de \u00e1udio do sistema');
}catch(e){toast('Falha no \u00e1udio: '+e)}
}
async function btUsbRequest(){
if(!navigator.usb){toast('WebUSB indispon\u00edvel neste navegador (use Chrome/Edge em HTTPS)');return}
try{
const dev=await navigator.usb.requestDevice({filters:[]});
btUsbState={name:dev.productName||'Dispositivo USB',vendor:dev.vendorId,product:dev.productId,manufacturer:dev.manufacturerName||'',serial:dev.serialNumber||''};
renderBtExplorer();toast('USB selecionado: '+btUsbState.name);
}catch(e){if(e&&e.name==='NotFoundError')toast('Sele\u00e7\u00e3o USB cancelada');else toast('USB: '+(e&&e.message?e.message:e))}
}
async function btSerialRequest(){
if(!navigator.serial){toast('Web Serial indispon\u00edvel neste navegador (use Chrome/Edge em HTTPS)');return}
try{
const port=await navigator.serial.requestPort({});
btSerialState.port=port;
let info={};try{info=port.getInfo?port.getInfo():{}}catch(e){}
btSerialState.info=info;
renderBtExplorer();toast('Porta serial selecionada');
}catch(e){if(e&&e.name==='NotFoundError')toast('Sele\u00e7\u00e3o serial cancelada');else toast('Serial: '+(e&&e.message?e.message:e))}
}
async function btSerialOpen(){
if(!btSerialState.port){toast('Selecione uma porta serial primeiro');return}
try{
await btSerialState.port.open({baudRate:115200});
btSerialState.writer=btSerialState.port.writable.getWriter();
renderBtExplorer();toast('Porta serial aberta em 115200 bps');
}catch(e){toast('Falha ao abrir serial: '+(e&&e.message?e.message:e))}
}
async function btSerialSend(){
if(!btSerialState.writer){toast('Abra a porta serial primeiro');return}
const el=$('btSerialTx');const txt=el?el.value:'';
if(!txt){toast('Digite o texto para enviar');return}
try{
await btSerialState.writer.write(new TextEncoder().encode(txt+'\n'));
btSerialState.lastTx=txt;
renderBtExplorer();toast('Enviado pela serial ('+txt.length+' bytes)');
}catch(e){toast('Falha ao enviar: '+(e&&e.message?e.message:e))}
}
async function btSerialClose(){
try{if(btSerialState.writer){btSerialState.writer.releaseLock();btSerialState.writer=null}}catch(e){}
try{if(btSerialState.port){await btSerialState.port.close()}}catch(e){}
renderBtExplorer();toast('Porta serial fechada');
}
function btCompatMatrix(){
const bt=!!navigator.bluetooth,usb=!!navigator.usb,serial=!!navigator.serial;
const mic=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
const st=btLocalAgent.status||{};
const agent=!!btLocalAgent.online;
const bleak=!!st.bleak_available;
const classic=!!st.pybluez_available;
const winKnown=!!st.windows_known_fallback;
const rows=[
['Web Bluetooth (BLE/GATT)',bt?'Sim':'Indispon\u00edvel',bt?'on':'off','Chrome/Edge em HTTPS; autoriza\u00e7\u00e3o expl\u00edcita por dispositivo.'],
['Bluetooth Classic','Limitado','warn',classic?'Agente local com PyBluez ativo.':(agent&&winKnown?'Agente local: lista dispositivos conhecidos/pareados no Windows; descoberta ativa requer PyBluez/BlueZ.':'Agente local (PyBluez/BlueZ para descoberta ativa; no Windows lista conhecidos/pareados).')],
['WebUSB',usb?'Sim':'Indispon\u00edvel',usb?'on':'off','Navegador compat\u00edvel (Chrome/Edge) + gesto do usu\u00e1rio.'],
['Web Serial',serial?'Sim':'Indispon\u00edvel',serial?'on':'off','Navegador compat\u00edvel (Chrome/Edge) + gesto do usu\u00e1rio.'],
['Microfone',mic?'Sim':'Indispon\u00edvel',mic?'on':'off','Permiss\u00e3o do usu\u00e1rio; Web Audio/MediaDevices.'],
['\u00c1udio do sistema','Limitado','warn','Web Bluetooth n\u00e3o exp\u00f5e fluxo de \u00e1udio gen\u00e9rico; captura via MediaDevices/agente local.'],
['Impress\u00e3o','Limitado','warn','ESC/POS BLE (texto e QR); imagem/c\u00f3digo de barras e USB/Serial parciais.'],
['TV por rede','DLNA/UPnP sim','on','Controle nativo depende do fabricante (chave/API/agente local).'],
['Transfer\u00eancia de arquivos','Depende do dispositivo','unk','Object Transfer Service (BLE 0x1825) ou WebUSB/Serial quando suportado.'],
['Agente local (Python/bleak)',agent?'Online':'Offline',agent?'on':'off',agent?('v'+String(st.version||'?')+' \u00b7 bleak '+(bleak?'ok':'ausente')+' \u00b7 Classic '+(classic?'PyBluez ok':(winKnown?'conhecidos Windows':'indispon\u00edvel'))):'HTTP 127.0.0.1:8769 \u00b7 inicie ferramentas/bt-local-agent.py']
];
let h='<div class="pcard"><b>Matriz de compatibilidade</b><span>Status real detectado neste navegador e no agente local; nada \u00e9 simulado.</span></div>';
h+='<div class="ni-tbl"><table><thead><tr><th>Recurso</th><th>Status</th><th>Detalhes</th></tr></thead><tbody>';
rows.forEach(r=>{h+='<tr><td><b>'+esc(r[0])+'</b></td><td><span class="ni-badge '+r[2]+'">'+esc(r[1])+'</span></td><td>'+esc(r[3])+'</td></tr>';});
h+='</tbody></table></div>';
return h;
}
function btRenderLocalAgentExtra(){
const st=btLocalAgent.status||{};
const caps=st.capabilities||{};
let h='<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">';
h+='<button class="act ghost" type="button" onclick="btCheckLocalAgent(true).then(()=>{if($(\'pBtExplorer\')&&$(\'pBtExplorer\').classList.contains(\'on\'))renderBtExplorer()})">&#128260; Verificar agente</button>';
h+='<button class="act ghost" type="button" onclick="btAgentScanBle()">&#128269; Scan BLE (bleak)</button>';
h+='<button class="act ghost" type="button" onclick="btAgentScanClassic()">&#128269; Scan Classic</button>';
h+='</div>';
if(btLocalAgent.online){
h+='<div class="hint" style="margin-top:6px">BLE scan: '+(caps.ble_scan?'sim':'nao')+' \u00b7 GATT leitura: '+(caps.ble_gatt_read?'sim':'nao')+' \u00b7 Classic: '+(caps.bluetooth_classic?'PyBluez ativo':(st.windows_known_fallback?'conhecidos do Windows (limitado)':'indispon\u00edvel'))+' \u00b7 Escrita GATT: nao (somente leitura)</div>';
}else{
h+='<div class="hint" style="margin-top:6px">Inicie com <code>python ferramentas/bt-local-agent.py --port 8769</code> ou <code>ferramentas/iniciar-bt-local-agent.bat</code>.</div>';
}
if(btLocalAgent.lastBle){
const b=btLocalAgent.lastBle;
h+='<div class="pcard" style="margin-top:8px"><b>Resultado do Scan BLE (agente local)</b>';
if(!b.ok)h+='<span>Erro: '+esc(b.error||'falha')+'</span>';
else if(!(b.devices||[]).length)h+='<span>Nenhum dispositivo BLE encontrado.</span>';
else{
h+='<span>'+b.devices.length+' dispositivo(s) \u00b7 '+esc(b.ts||'')+'</span>';
h+='<div class="ni-tbl" style="max-height:160px"><table><thead><tr><th>Nome</th><th>Endere\u00e7o</th><th>RSSI</th><th>Servi\u00e7os</th></tr></thead><tbody>';
b.devices.slice(0,20).forEach(x=>{h+='<tr><td>'+esc(x.name||'(sem nome)')+'</td><td><code>'+esc(x.address||'-')+'</code></td><td>'+esc(String(x.rssi!==undefined&&x.rssi!==null?x.rssi:'-'))+'</td><td>'+esc((x.service_uuids||[]).join(', ')||'-')+'</td></tr>';});
h+='</tbody></table></div>';
h+='<button class="act ghost" type="button" onclick="btAgentImport(\'ble\')">Importar para lista</button>';
}
h+='</div>';
}
if(btLocalAgent.lastClassic){
const c=btLocalAgent.lastClassic;
h+='<div class="pcard" style="margin-top:8px"><b>Resultado do Scan Classic (agente local)</b>';
if(c.warning)h+='<span>'+esc(c.warning)+'</span><br>';
if(!c.ok)h+='<span>Erro: '+esc(c.error||'falha')+'</span>';
else if(!(c.devices||[]).length)h+='<span>Nenhum dispositivo Classic conhecido/encontrado.</span>';
else{
h+='<span>'+c.devices.length+' dispositivo(s) \u00b7 modo: '+esc(c.mode||'-')+'</span>';
h+='<div class="ni-tbl" style="max-height:160px"><table><thead><tr><th>Nome</th><th>Endere\u00e7o/ID</th><th>Tipo</th><th>Pareado</th></tr></thead><tbody>';
c.devices.slice(0,20).forEach(x=>{h+='<tr><td>'+esc(x.name||'(sem nome)')+'</td><td><code>'+esc(x.address||x.id||'-')+'</code></td><td>'+esc(x.type||'-')+'</td><td>'+(x.paired?'sim':'nao')+'</td></tr>';});
h+='</tbody></table></div>';
h+='<button class="act ghost" type="button" onclick="btAgentImport(\'classic\')">Importar para lista</button>';
}
h+='</div>';
}
return h;
}
function btRenderModules(){
const mods=[
{id:'device-identification',name:'Identifica\u00e7\u00e3o de Dispositivos',desc:'Company IDs, UUIDs, perfis e classifica\u00e7\u00e3o com confian\u00e7a/evid\u00eancias.',proto:'BLE/GATT',perm:'Nenhuma (offline)',avail:true,note:'Ativo no navegador'},
{id:'ble-explorer',name:'Explorador GATT (BLE)',desc:'Servi\u00e7os, caracter\u00edsticas, leitura, escrita autorizada e notifica\u00e7\u00f5es.',proto:'Web Bluetooth',perm:'Autoriza\u00e7\u00e3o do usu\u00e1rio',avail:!!navigator.bluetooth,note:navigator.bluetooth?'Dispon\u00edvel neste navegador':'Requer Chrome/Edge em HTTPS'},
{id:'escpos-printer',name:'Impress\u00e3o ESC/POS',desc:'Impressoras t\u00e9rmicas BLE compat\u00edveis com ESC/POS (texto e QR Code).',proto:'BLE GATT/ESC-POS',perm:'Conex\u00e3o autorizada',avail:!!navigator.bluetooth,note:'Imagem/c\u00f3digo de barras e transportes USB/Serial: parcial'},
{id:'audio',name:'\u00c1udio e Microfone',desc:'Listar entradas/sa\u00eddas, capturar microfone e reproduzir tom de teste.',proto:'Web Audio/MediaDevices',perm:'Permiss\u00e3o de microfone',avail:!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia),note:'Web Bluetooth n\u00e3o fornece fluxo de \u00e1udio gen\u00e9rico'},
{id:'usb-serial',name:'USB e Serial',desc:'WebUSB e Web Serial para equipamentos compat\u00edveis.',proto:'WebUSB/Web Serial',perm:'Sele\u00e7\u00e3o do usu\u00e1rio',avail:!!(navigator.usb||navigator.serial),note:(navigator.usb?'WebUSB ok':'WebUSB indispon\u00edvel')+' \u00b7 '+(navigator.serial?'Web Serial ok':'Web Serial indispon\u00edvel')},
{id:'tv-dlna',name:'TVs e Controles (rede local)',desc:'Descoberta DLNA/UPnP e abertura de pain\u00e9is web de TVs.',proto:'DLNA/UPnP/HTTP',perm:'Consentimento do scanner',avail:true,note:'Controle remoto nativo por API do fabricante requer chave/agente local'},
{id:'file-transfer',name:'Transfer\u00eancia de Arquivos',desc:'Object Transfer Service (BLE 0x1825) quando suportado pelo dispositivo.',proto:'BLE OTS',perm:'Conex\u00e3o autorizada',avail:!!navigator.bluetooth,note:'Depende do perfil do equipamento; n\u00e3o assume suporte universal'},
{id:'local-agent',name:'Aplicativo Auxiliar Local',desc:'Bluetooth Classic, recursos nativos e leitura BLE via Python (bleak).',proto:'HTTP 127.0.0.1:8769',perm:'Execu\u00e7\u00e3o local pelo usu\u00e1rio',avail:!!btLocalAgent.online,note:btLocalAgent.checked?(btLocalAgent.note||''):'Clique em Verificar agente local'}
];
let h='<div class="pcard"><b>Arquitetura de m\u00f3dulos</b><span>Cada m\u00f3dulo declara protocolo, permiss\u00f5es e disponibilidade real. M\u00f3dulos indispon\u00edveis aparecem como tal \u2014 nada \u00e9 simulado.</span></div>';
mods.forEach(m=>{
h+='<div class="pcard"><b>'+esc(m.name)+' <span class="ni-badge '+(m.avail?'on':'off')+'">'+(m.avail?'dispon\u00edvel':'indispon\u00edvel')+'</span></b><span>'+esc(m.desc)+' \u00b7 Protocolo: '+esc(m.proto)+' \u00b7 Permiss\u00e3o: '+esc(m.perm)+'</span><br><span class="hint" style="margin:0">'+esc(m.note)+'</span>';
if(m.id==='local-agent')h+=btRenderLocalAgentExtra();
h+='</div>';
});
h+=btCompatMatrix();
h+='<div class="pcard"><b>Seletor do navegador</b><span>No seletor do Chrome/Edge, aparelhos BLE sem nome anunciado aparecem como &quot;Dispositivo desconhecido ou nao suportado&quot;. Selecione o aparelho para o explorador ler GATT/Device Information e identificar; se continuar sem assinatura, classifique manualmente.</span></div>';
return h;
}
function renderBtExplorer(){
const body=$('btBody');if(!body)return;
try{btReclassifyAll()}catch(e){}
document.querySelectorAll('#btTabs .ni-tab').forEach(b=>b.classList.toggle('on',b.getAttribute('data-bt')===btExplorerTab));
const devs=btList();
if(!btExplorerDeviceId&&devs.length)btExplorerDeviceId=devs[0].id;
const rec=btSelected();
const fmt=($('btFmt')?$('btFmt').value:'text');
let h='';
if(btExplorerTab==='devices'){
h+='<div class="pcard" id="btExpDiag"></div>';
h+='<p class="hint">O seletor nativo do Chrome/Edge mostra "Dispositivo desconhecido ou nao suportado" para aparelhos BLE sem nome anunciado; apos selecionar, o explorador le GATT/Device Information e classifica. Sem assinatura, use a aba Desconhecidos. Se o discovery retornar NotFoundError: No Bluetooth devices in range, veja o Diagnostico acima e chrome://bluetooth-internals/#devices (relato antigo: issues.chromium.org/issues/40429776). Se o Windows retornar GATT Error unknown, veja a dica no historico (firmware/Windows, whatwg/bluetooth#532).</p>';
const q=String(btExplorerFilter||'').toLowerCase();
const catF=String(btExplorerCat||'');
const filt=devs.filter(d=>{
const txt=[d.name,d.id,d.manufacturer,d.model,d.category,d.firmware].join(' ').toLowerCase();
return (!q||txt.indexOf(q)>=0)&&(!catF||(d.category||'desconhecido')===catF);
});
h+='<div class="lib-bar"><input class="fi" style="max-width:220px" id="btSearch" placeholder="Pesquisar nome, ID, fabricante..." value="'+esc(btExplorerFilter||'')+'" onchange="btExplorerFilter=this.value;renderBtExplorer()"><select class="fi" style="max-width:200px" onchange="btExplorerCat=this.value;renderBtExplorer()"><option value="">Todas as categorias</option>'+BT_CATEGORIES.map(c=>'<option value="'+esc(c)+'"'+(catF===c?' selected':'')+'>'+esc(c)+'</option>').join('')+'</select><span class="lib-sp"></span><span class="hint" style="margin:0">'+filt.length+' de '+devs.length+'</span></div>';
if(!filt.length)h+='<p class="hint">Nenhum dispositivo Bluetooth pareado. Use <b>Discovery Bluetooth</b> ou <b>+ Parear manual</b>.</p>';
else{
h+='<div class="ni-tbl"><table><thead><tr><th>Estado</th><th>Nome</th><th>ID</th><th>Categoria</th><th>Fabricante</th><th>Servi\u00e7os</th><th>Bateria</th></tr></thead><tbody>';
filt.forEach(d=>{
const cls=d.classification||{category:d.category||'desconhecido',confidence:d.confidence||0};
h+='<tr class="'+(d.id===btExplorerDeviceId?'sel':'')+'" data-id="'+btAttrId(d.id)+'" onclick="btExplorerSelect(decodeURIComponent(this.getAttribute(\'data-id\')))"><td><span class="ndot'+(d.connected?'':' off')+'"></span></td><td>'+esc(d.name||'-')+'</td><td><code>'+esc(d.id)+'</code></td><td>'+esc(cls.category)+(cls.confidence?' <small>('+cls.confidence+'%)</small>':'')+'</td><td>'+esc(d.manufacturer||'-')+'</td><td>'+esc(String((d.services||[]).length))+'</td><td>'+(d.battery!==undefined?esc(String(d.battery))+'%':'-')+'</td></tr>';
});
h+='</tbody></table></div>';
}
if(rec){
const cls=rec.classification||{category:rec.category||'desconhecido',confidence:rec.confidence||0,reasons:rec.reasons||[]};
h+='<div class="pcard"><b>'+esc(rec.name||rec.id)+(rec.unknown?' <span class="ni-badge unk">desconhecido</span>':'')+'</b><span>ID <code>'+esc(rec.id)+'</code> \u00b7 Categoria: '+esc(cls.category)+' ('+esc(String(cls.confidence||0))+'%) \u00b7 '+(rec.connected?'conectado':'desconectado')+'</span></div>';
if(cls.reasons&&cls.reasons.length)h+='<div class="pcard"><b>Evid\u00eancias da identifica\u00e7\u00e3o</b><span>'+cls.reasons.map(x=>'- '+esc(x)).join('<br>')+'</span></div>';
if(rec.gatt_error)h+='<div class="pcard"><b>Falha GATT registrada</b><span>'+esc(rec.gatt_error)+'<br>'+esc(rec.gatt_hint||btGattHint(rec.gatt_error))+'</span></div>';
h+='<div class="btnrow" style="margin:0 0 8px"><button class="act" type="button" onclick="btExplorerConnect()">Conectar</button><button class="act ghost" type="button" onclick="btExplorerDisconnect()">Desconectar</button><button class="act ghost" type="button" onclick="btExportDevice()">Exportar JSON</button><button class="act ghost" type="button" onclick="btInspectSelected()">Auditoria IA</button></div>';
const hist=rec.history||[];
h+='<div class="pcard"><b>Hist\u00f3rico de opera\u00e7\u00f5es</b>'+(hist.length?'<span>'+hist.slice(0,10).map(x=>esc(String(x.ts||'').replace('T',' ').slice(0,19))+' \u2014 '+esc(x.detail||x.event)).join('<br>')+'</span>':'<span>Sem opera\u00e7\u00f5es registradas.</span>')+'</div>';
}
} else if(btExplorerTab==='gatt'){
if(!rec)h+='<p class="hint">Selecione um dispositivo na aba Dispositivos.</p>';
else{
h+='<div class="lib-bar"><select class="fi" style="max-width:280px" onchange="btExplorerSelect(this.value)">'+devs.map(d=>'<option value="'+esc(d.id)+'"'+(d.id===btExplorerDeviceId?' selected':'')+'>'+esc((d.name||d.id)+(d.connected?' (conectado)':''))+'</option>').join('')+'</select><select class="fi" style="max-width:130px" id="btFmt" onchange="renderBtExplorer()">'+['text','hex','bin','int','json'].map(f=>'<option value="'+f+'"'+(fmt===f?' selected':'')+'>'+f+'</option>').join('')+'</select><button class="act ghost" type="button" onclick="btExplorerConnect()">Conectar</button><button class="act ghost" type="button" onclick="btExplorerDisconnect()">Desconectar</button></div>';
const adv=rec.advertisement;
if(adv)h+='<div class="pcard"><b>Dados de publicidade (watchAdvertisements)</b><span>'+(adv.name?'Nome anunciado: '+esc(adv.name)+' \u00b7 ':'')+(adv.appearance!==undefined&&adv.appearance!==null?'Appearance: '+esc(String(adv.appearance))+' \u00b7 ':'')+'RSSI '+esc(String(adv.rssi))+' dBm \u00b7 TX '+esc(String(adv.txPower))+' \u00b7 UUIDs: '+esc((adv.uuids||[]).join(', ')||'-')+'<br>Manufacturer: '+esc((adv.manufacturerData||[]).map(x=>btCompanyName(x.company_id)+' ['+x.hex+']').join('; ')||'-')+'</span></div>';
if(rec.gatt_error)h+='<div class="pcard"><b>Falha GATT registrada</b><span>'+esc(rec.gatt_error)+'<br>'+esc(rec.gatt_hint||btGattHint(rec.gatt_error))+'</span></div>';
const svcs=rec.services||[];
if(!svcs.length)h+='<p class="hint">Nenhum servico enumerado.'+(rec.gatt_error?' Falha GATT registrada: '+esc(rec.gatt_hint||rec.gatt_error)+'.':' Conecte o dispositivo (autorizacao do navegador) para listar servicos e caracteristicas.')+'</p>';
svcs.forEach(s=>{
h+='<div class="bt-svc"><div class="hd"><span>'+esc(s.name||btUuidName(s.uuid))+'</span><code>'+esc(s.uuid)+'</code></div>';
(s.chars||[]).forEach(c=>{
const key=btNormUuid(c.uuid);const p=c.properties||{};
const raw=rec.last_values&&rec.last_values[key]?rec.last_values[key]:'';
const shown=raw?btFmtHex(raw,fmt):'';
const notif=!!btNotifyMap[key];
h+='<div class="bt-ch"><b>'+esc(c.name||btUuidName(c.uuid))+'</b> <span class="u">'+esc(c.uuid)+'</span><br><small>'+['read','write','writeWithoutResponse','notify','indicate'].filter(k=>p[k]).join(', ')+'</small>';
if(shown)h+='<br><span class="bt-val" id="btVal_'+esc(key)+'">'+esc(shown)+'</span>';
h+='<div class="acts">';
if(p.read)h+='<button type="button" onclick="btReadCharacteristic(\''+esc(s.uuid)+'\',\''+esc(c.uuid)+'\')">Ler</button>';
if(p.write||p.writeWithoutResponse)h+='<button type="button" onclick="btWriteCharacteristic(\''+esc(s.uuid)+'\',\''+esc(c.uuid)+'\')">Escrever</button>';
if(p.notify||p.indicate)h+='<button type="button" onclick="btToggleNotify(\''+esc(s.uuid)+'\',\''+esc(c.uuid)+'\')">'+(notif?'Parar notifica\u00e7\u00e3o':'Notificar')+'</button>';
h+='</div></div>';
});
h+='</div>';
});
}
} else if(btExplorerTab==='unknown'){
const unk=devs.filter(d=>d.unknown||(d.category||'desconhecido')==='desconhecido');
h+='<div class="pcard"><b>Dispositivos desconhecidos</b><span>Dispositivos sem assinatura reconhecida. Investigue os servi\u00e7os e classifique manualmente; o sistema n\u00e3o executa comandos arbitr\u00e1rios.</span></div>';
if(!unk.length)h+='<p class="hint">Nenhum dispositivo desconhecido no momento.</p>';
unk.forEach((d,idx)=>{
const cls=d.classification||{category:'desconhecido',confidence:0,reasons:[]};
h+='<div class="pcard"><b>'+esc(d.name||d.id)+'</b><span>ID <code>'+esc(d.id)+'</code> \u00b7 Fabricante: '+esc(d.manufacturer||'n\u00e3o informado')+' \u00b7 Servi\u00e7os: '+esc(((d.services||[]).map(s=>btUuidName(s.uuid)).join(', '))||'nenhum')+'<br>Motivo: '+esc((cls.reasons||[]).join('; ')||'-')+(d.gatt_error?'<br>GATT: '+esc(d.gatt_hint||d.gatt_error):'')+'</span>';
h+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><select class="fi" style="max-width:220px" id="btManCat_'+idx+'">'+BT_CATEGORIES.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('')+'</select><button class="act ghost" type="button" onclick="btClassifyManualByIndex('+idx+',($(\'btManCat_'+idx+'\')||{}).value)">Classificar manualmente</button></div></div>';
});
} else if(btExplorerTab==='modules'){
h+=btRenderModules();
} else if(btExplorerTab==='printer'){
h+='<div class="pcard"><b>Impress\u00e3o ESC/POS (BLE)</b><span>Envia texto e QR Code para impressoras t\u00e9rmicas BLE compat\u00edveis com ESC/POS. N\u00e3o assume que toda impressora Bluetooth usa ESC/POS ou BLE; se n\u00e3o houver caracter\u00edstica grav\u00e1vel, o envio \u00e9 recusado com aviso.</span></div>';
    h+='<div class="grp"><div class="frow col"><div class="fl"><b>Texto para imprimir</b><span>Linhas simples; acentua\u00e7\u00e3o depende da codifica\u00e7\u00e3o da impressora</span></div><div class="fc"><textarea class="fi" id="btPrintText" placeholder="Inteligencia CanalQb - teste de impressao"></textarea></div></div>';
h+='<div class="frow"><div class="fl"><b>QR Code (opcional)</b><span>Conte\u00fado do QR Code</span></div><div class="fc" style="min-width:220px"><input class="fi" id="btPrintQr" placeholder="https://canalqb.com.br"></div></div></div>';
h+='<div class="btnrow" style="margin-top:0"><button class="act" type="button" onclick="btPrintEscPos()">&#128424; Imprimir teste ESC/POS</button></div>';
h+='<p class="hint">Status: '+(btExplorerConnected?'dispositivo conectado pelo explorador':'conecte a impressora na aba GATT/Dispositivos antes de imprimir')+'.</p>';
} else if(btExplorerTab==='audio'){
h+='<div class="pcard"><b>\u00c1udio e Microfone</b><span>O Web Bluetooth n\u00e3o oferece acesso gen\u00e9rico ao fluxo de \u00e1udio Bluetooth. Esta aba usa Web Audio e MediaDevices do sistema operacional (com sua permiss\u00e3o).</span></div>';
h+='<div class="btnrow" style="margin:0 0 8px"><button class="act ghost" type="button" onclick="btAudioList()">&#128266; Listar dispositivos de \u00e1udio</button><button class="act" type="button" onclick="btAudioStart()">&#127908; Capturar microfone</button><button class="act ghost" type="button" onclick="btAudioStop()">Parar captura</button><button class="act ghost" type="button" onclick="btAudioTone()">&#128266; Tom de teste 440 Hz</button></div>';
h+='<div class="pcard"><b>N\u00edvel do microfone</b><div class="bt-meter"><i id="btMicLevel"></i></div><span id="btMicPct">0%</span></div>';
if(btAudioState.devices&&btAudioState.devices.length)h+='<div class="pcard"><b>Dispositivos de \u00e1udio detectados</b><span>'+btAudioState.devices.map(d=>esc(d.kind)+': '+esc(d.label||'(sem r\u00f3tulo)')).join('<br>')+'</span></div>';
else h+='<p class="hint">Clique em <b>Listar dispositivos de \u00e1udio</b> para ver entradas e sa\u00eddas dispon\u00edveis.</p>';
} else if(btExplorerTab==='usb'){
h+='<div class="pcard"><b>USB e Serial</b><span>Usa WebUSB / Web Serial quando o navegador suporta (Chrome/Edge em HTTPS). A sele\u00e7\u00e3o do equipamento exige gesto do usu\u00e1rio.</span></div>';
h+='<div class="btnrow" style="margin:0 0 8px"><button class="act ghost" type="button" onclick="btUsbRequest()">&#128268; Selecionar dispositivo USB</button><button class="act ghost" type="button" onclick="btSerialRequest()">&#128268; Selecionar porta serial</button></div>';
if(btUsbState)h+='<div class="pcard"><b>USB selecionado</b><span>'+esc(btUsbState.name)+' \u00b7 Vendor 0x'+esc(Number(btUsbState.vendor||0).toString(16))+' \u00b7 Product 0x'+esc(Number(btUsbState.product||0).toString(16))+'</span></div>';
if(btSerialState.port)h+='<div class="pcard"><b>Porta serial selecionada</b><span>USB Vendor 0x'+esc(Number((btSerialState.info&&btSerialState.info.usbVendorId)||0).toString(16))+' \u00b7 Product 0x'+esc(Number((btSerialState.info&&btSerialState.info.usbProductId)||0).toString(16))+' \u00b7 '+(btSerialState.writer?'aberta':'fechada')+'</span><div class="btnrow" style="margin-top:6px"><button class="act ghost" type="button" onclick="btSerialOpen()">Abrir 115200</button><button class="act ghost" type="button" onclick="btSerialClose()">Fechar</button></div><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><input class="fi" style="flex:1;min-width:180px" id="btSerialTx" placeholder="Texto para enviar" value="'+esc(btSerialState.lastTx||'')+'"><button class="act" type="button" onclick="btSerialSend()">Enviar</button></div></div>';
} else if(btExplorerTab==='tv'){
const tvs=netActiveDevices().filter(d=>d.type==='tv'||d.device_type==='tv'||d.dlna||/tv|roku|chromecast|bravia|apple tv/i.test(String(d.hostname||'')+' '+String(d.vendor||'')));
h+='<div class="pcard"><b>TVs e Controles Remotos</b><span>Muitos televisores usam APIs de rede pr\u00f3prias (Samsung, LG, Android TV, Apple TV) com protocolos e permiss\u00f5es diferentes. O scanner descobre DLNA/UPnP e servi\u00e7os HTTP; controle remoto nativo depende de API/chave do fabricante ou agente local \u2014 n\u00e3o \u00e9 prometido suporte universal.</span></div>';
h+='<div class="btnrow" style="margin:0 0 8px"><button class="act ghost" type="button" onclick="runDlnaOnly()">&#128250; Buscar DLNA/UPnP agora</button></div>';
if(!tvs.length)h+='<p class="hint">Nenhuma TV/DLNA catalogada. Execute o scanner de rede ou a busca DLNA/UPnP.</p>';
tvs.forEach(d=>{
const ports=((d.last_audit&&d.last_audit.open_ports)||(d.audit_summary&&d.audit_summary.open_ports)||[]).map(p=>Number(p.port||p));
const web=ports.indexOf(80)>=0||ports.indexOf(8080)>=0||ports.indexOf(8000)>=0;
h+='<div class="pcard"><b>'+esc(d.hostname||d.ip)+' ('+esc(d.ip)+')</b><span>Fabricante: '+esc(d.vendor||d.manufacturer||'-')+' \u00b7 DLNA: '+(d.dlna?'sim':'n\u00e3o detectado')+' \u00b7 Painel web: '+(web?'dispon\u00edvel':'n\u00e3o detectado')+'</span><div class="btnrow" style="margin-top:6px"><button class="act ghost" type="button" onclick="inspectDevice(\''+esc(d.ip)+'\')">Auditar</button>'+(web?'<a class="act ghost" style="text-decoration:none" href="http://'+esc(d.ip)+'" target="_blank" rel="noopener">Abrir painel web</a>':'')+'</div></div>';
});
}
body.innerHTML=h;
btRenderDiag();
}
function injectNetworkMentions(text){
const ms=String(text||'').match(/@([a-zA-Z0-9._-]+)/g);
if(!ms||!netActiveDevices().length)return '';
const hits=[];
ms.forEach(tok=>{
const key=tok.slice(1).toLowerCase();
const d=netActiveDevices().find(x=>netSlug(x).toLowerCase()===key||String(x.hostname||'').toLowerCase()===key||x.ip===key);
if(d&&!hits.some(h=>h.ip===d.ip))hits.push(d);
});
if(!hits.length)return '';
const safe=hits.map(d=>{
const a=d.last_audit||d.audit_summary||{};
return {hostname:d.hostname,ip:d.ip,mac:d.mac||'',online:d.online,os:d.operating_system||d.os_guess||'',type:d.device_type||d.type||'',classification:d.classification||null,snmp:a.snmp||null,http:a.http||null,open_ports:a.open_ports||[],alerts:a.alerts||[],inventory:d.inventory?{cpu_model:d.inventory.cpu_model,ram_total_gb:d.inventory.ram_total_gb,disk_total_gb:d.inventory.disk_total_gb,os:d.inventory.os}:null};
});
return ' Contexto de hardwares da rede local citados com @hostname: '+JSON.stringify(safe);
}
function updateAtMenu(){
const q=$('q'),menu=$('atMenu');if(!q||!menu)return;
const val=q.value.slice(0,q.selectionStart||q.value.length);
const m=val.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
const devs=netActiveDevices();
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
if(!sid)return false;
try{
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'load',client_id:CID,session_id:sid})});
const j=await r.json();
if(!j.ok||!j.session){toast('N\u00e3o foi poss\u00edvel abrir sess\u00e3o: '+(j.error||'erro'));return false}
await qFetch('/api/clear',{method:'POST'}).catch(()=>{});
curSessId=j.session.id;curSessTitle=j.session.title||'Sess\u00e3o';
$('msgs').innerHTML='';
(j.session.messages||[]).forEach(m=>{
add(m.role==='user'?'user':'bot',m.content||'');
});
if(!(j.session.messages||[]).length)add('bot','Sess\u00e3o vazia. Envie uma mensagem para continuar.');
renderSessions();closeModal();
toast('Sess\u00e3o aberta: '+curSessTitle);
return true;
}catch(e){toast('Falha ao abrir sess\u00e3o: '+e);return false}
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
async function renameSession(sid){
const key=String(sid||'').trim();
if(!key)return false;
const s=(sessions||[]).find(x=>x.id===key)||{id:key};
const cur=String(s.title||s.name||(curSessId===key?curSessTitle:'')||'').trim();
const val=await qPrompt('Novo nome da sess\u00e3o:',cur||'Nome da sess\u00e3o','Salvar',cur);
if(val===null)return false;
const title=String(val).replace(/\s+/g,' ').trim().slice(0,80);
if(!title){toast('Informe um nome para a sess\u00e3o');return false;}
if(title===cur){toast('Nenhuma altera\u00e7\u00e3o');return true;}
try{
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'rename',client_id:CID,session_id:key,title:title})});
const j=await safeJson(r);
if(!j.ok||!j.session)throw new Error(j.error||'falha ao renomear sess\u00e3o');
const updated=Object.assign({},s,j.session,{title:j.session.title||title});
sessions=[updated].concat((sessions||[]).filter(x=>x.id!==key));
if(curSessId===key)curSessTitle=updated.title;
saveLocalTree();renderSessions();toast('Sess\u00e3o renomeada: '+updated.title);
return true;
}catch(e){toast('Erro ao renomear sess\u00e3o: '+(e&&e.message?e.message:String(e)));return false;}
}
async function saveTurnToSession(userMsg,botMsg,model,title){
if(!drv.connected)return null;
try{
const body={action:'append',client_id:CID,session_id:curSessId||'',user_message:userMsg,assistant_reply:botMsg,model:model||''};
if(title)body.title=title;
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const j=await r.json();
if(j.ok&&j.session&&j.session.id){
const isNew=!curSessId;
curSessId=j.session.id;curSessTitle=j.session.title||curSessTitle||title||'';
sessions=[j.session].concat(sessions.filter(x=>x.id!==j.session.id));
saveLocalTree();renderSessions();
if(isNew)toast('Sess\u00e3o criada no Drive: '+curSessTitle);
return j.session;
}
}catch(e){}
return null;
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
const LIB_TYPES={
image:{label:'Imagem',color:'#8e24aa',glyph:'&#128444;',thumb:true},
video:{label:'V\u00eddeo',color:'#e53935',glyph:'&#9654;',thumb:true},
audio:{label:'\u00c1udio',color:'#fb8c00',glyph:'&#9834;',thumb:false},
pdf:{label:'PDF',color:'#d32f2f',glyph:'PDF',thumb:true},
md:{label:'Markdown',color:'#546e7a',glyph:'MD',thumb:false},
text:{label:'Texto',color:'#78909c',glyph:'TXT',thumb:false},
doc:{label:'Documento',color:'#1e63d6',glyph:'W',thumb:true},
sheet:{label:'Planilha',color:'#188038',glyph:'X',thumb:true},
slide:{label:'Apresenta\u00e7\u00e3o',color:'#e8710a',glyph:'P',thumb:true},
code:{label:'C\u00f3digo',color:'#00897b',glyph:'</>',thumb:false},
data:{label:'Dados',color:'#6d4c41',glyph:'{ }',thumb:false},
zip:{label:'Compactado',color:'#795548',glyph:'ZIP',thumb:false},
other:{label:'Arquivo',color:'#757575',glyph:'&bull;',thumb:false}
};
const LIB_EXT={
image:'jpg jpeg png gif webp bmp svg avif heic ico tiff',
video:'mp4 mov mkv avi webm m4v wmv',
audio:'mp3 wav ogg m4a flac aac',
pdf:'pdf',md:'md markdown',text:'txt log rtf',
doc:'doc docx odt',sheet:'xls xlsx ods csv tsv',slide:'ppt pptx odp',
code:'js ts py html css php java c cpp cs go rs sh ps1 bat sql xml yml yaml ino h',
data:'json jsonl',zip:'zip rar 7z tar gz'
};
const LIB_EXTMAP={};
Object.keys(LIB_EXT).forEach(t=>LIB_EXT[t].split(' ').forEach(e=>LIB_EXTMAP[e]=t));
let libSortK='mod',libSortDir=-1,libFilter='all',libQuery='',libView='det',libSelId=null,libInitDone=false;
function libClassify(f){
const ext=((f.name||'').split('.').pop()||'').toLowerCase();
const m=f.mimeType||f.mime||'';
if(LIB_EXTMAP[ext])return{type:LIB_EXTMAP[ext],ext};
if(m.startsWith('image/'))return{type:'image',ext};
if(m.startsWith('video/'))return{type:'video',ext};
if(m.startsWith('audio/'))return{type:'audio',ext};
if(m==='application/pdf')return{type:'pdf',ext};
if(m.includes('document'))return{type:'doc',ext};
if(m.includes('spreadsheet'))return{type:'sheet',ext};
if(m.includes('presentation'))return{type:'slide',ext};
if(m.startsWith('text/'))return{type:'text',ext};
return{type:'other',ext};
}
function libFmtDate(s){
if(!s)return '\u2014';
const d=new Date(s);
return isNaN(d)?'\u2014':d.toLocaleDateString('pt-BR')+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
}
function libThumbUrl(f,sz){
if(!LIB_TYPES[f._t].thumb)return '';
if(f.thumbnailLink)return f.thumbnailLink.replace(/=s\d+$/,'=s'+sz);
return 'https://drive.google.com/thumbnail?id='+encodeURIComponent(f.id)+'&sz=w'+sz;
}
function libThumbHtml(f){
const T=LIB_TYPES[f._t],url=libThumbUrl(f,256);
const img=url?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(url)+'" alt="" onerror="this.remove()">':'';
const ext=f._ext?'<span class="e">.'+esc(f._ext.slice(0,5))+'</span>':'';
return '<span class="lib-th" style="--tc:'+T.color+'"><span class="g">'+T.glyph+'</span>'+img+ext+'</span>';
}
function libVisible(){
const a=libFiles.filter(f=>(libFilter==='all'||f._t===libFilter)&&(!libQuery||(f.name||'').toLowerCase().includes(libQuery)));
a.sort((x,y)=>{
let r;
if(libSortK==='name')r=(x.name||'').localeCompare(y.name||'','pt-BR',{numeric:true});
else if(libSortK==='type')r=LIB_TYPES[x._t].label.localeCompare(LIB_TYPES[y._t].label,'pt-BR');
else if(libSortK==='size')r=(+x.size||0)-(+y.size||0);
else r=new Date(x.modifiedTime||x.updated_at||0)-new Date(y.modifiedTime||y.updated_at||0);
return r*libSortDir||(x.name||'').localeCompare(y.name||'');
});
return a;
}
function libSetView(v){
libView=v;
const r=$('bibRoot');if(r)r.classList.toggle('view-grid',v==='grid');
if($('libVDet'))$('libVDet').classList.toggle('on',v==='det');
if($('libVGrid'))$('libVGrid').classList.toggle('on',v==='grid');
try{localStorage.setItem('libView',v)}catch(_){}
}
function libInitEvents(){
if(libInitDone)return;libInitDone=true;
const root=$('pBiblioteca');if(!root)return;
root.addEventListener('click',e=>{
const del=e.target.closest('[data-del]');
if(del){e.stopPropagation();deleteLibFile(del.dataset.del);return}
const chip=e.target.closest('.lib-chip');
if(chip){libFilter=chip.dataset.f;renderLibrary();return}
const th=e.target.closest('thead th[data-k]');
if(th){const k=th.dataset.k;libSortDir=(libSortK===k)?-libSortDir:1;libSortK=k;renderLibrary();return}
const row=e.target.closest('[data-libid]');
if(row&&!e.target.closest('a')){libSelId=row.dataset.libid;renderLibrary()}
});
root.addEventListener('dblclick',e=>{
const row=e.target.closest('[data-libid]');if(!row)return;
const f=libFiles.find(x=>x.id===row.dataset.libid);
if(f)window.open(f.webViewLink||f.url||('https://drive.google.com/file/d/'+f.id+'/view'),'_blank','noopener');
});
if($('libSearch'))$('libSearch').addEventListener('input',e=>{libQuery=e.target.value.trim().toLowerCase();renderLibrary()});
if($('libVDet'))$('libVDet').onclick=()=>libSetView('det');
if($('libVGrid'))$('libVGrid').onclick=()=>libSetView('grid');
try{libSetView(localStorage.getItem('libView')||'det')}catch(_){libSetView('det')}
const pv=$('libPv'),pvImg=pv?pv.querySelector('img'):null,pvCap=pv?pv.querySelector('.pc'):null;
if(pv&&pvImg&&pvCap){
root.addEventListener('mousemove',e=>{
const row=e.target.closest('[data-libid]');
if(!row||e.target.closest('.lib-rowact')){pv.style.display='none';return}
const f=libFiles.find(x=>x.id===row.dataset.libid);
const url=f&&libThumbUrl(f,640);
if(!url){pv.style.display='none';return}
if(pvImg.dataset.id!==f.id){pvImg.dataset.id=f.id;pvImg.src=url;pvCap.textContent=f.name}
pv.style.display='block';
pv.style.left=Math.min(e.clientX+18,innerWidth-pv.offsetWidth-8)+'px';
pv.style.top=Math.min(e.clientY+18,innerHeight-pv.offsetHeight-8)+'px';
});
root.addEventListener('mouseleave',()=>pv.style.display='none');
pvImg.addEventListener('error',()=>pv.style.display='none');
}
}
function renderLibrary(list){
libInitEvents();
if(Array.isArray(list))libFiles=list;
libFiles=libFiles.map(f=>{
const c=libClassify(f);
return Object.assign({},f,{_t:c.type,_ext:c.ext,mimeType:f.mimeType||f.mime||'',modifiedTime:f.modifiedTime||f.updated_at||'',webViewLink:f.webViewLink||f.url||''});
});
const body=$('libBody'),grid=$('libGrid'),chips=$('libChips');
if(!body||!grid||!chips)return;
const cnt={};libFiles.forEach(f=>cnt[f._t]=(cnt[f._t]||0)+1);
let ch='<button type="button" class="lib-chip'+(libFilter==='all'?' on':'')+'" data-f="all">Todos<b>'+libFiles.length+'</b></button>';
Object.keys(cnt).sort().forEach(t=>{ch+='<button type="button" class="lib-chip'+(libFilter===t?' on':'')+'" data-f="'+t+'">'+LIB_TYPES[t].label+'<b>'+cnt[t]+'</b></button>'});
chips.innerHTML=ch;
document.querySelectorAll('#pBiblioteca thead th[data-k]').forEach(th=>{
const old=th.querySelector('.ar');if(old)old.remove();
if(th.dataset.k===libSortK)th.insertAdjacentHTML('beforeend','<span class="ar">'+(libSortDir>0?'&#9650;':'&#9660;')+'</span>');
});
const a=libVisible();
if(!libFiles.length){
body.innerHTML='<tr><td colspan="5"><div class="hint" style="padding:20px;text-align:center">Nenhum arquivo em <code>CanalQb_AI/biblioteca/</code> ainda. Clique em <b>Enviar arquivo</b> acima ou abra a pasta no Drive.</div></td></tr>';
grid.innerHTML='<div class="hint" style="grid-column:1/-1;padding:20px;text-align:center">Nenhum arquivo encontrado.</div>';
}else if(!a.length){
body.innerHTML='<tr><td colspan="5"><div class="hint" style="padding:20px;text-align:center">Nenhum arquivo corresponde ao filtro.</div></td></tr>';
grid.innerHTML='<div class="hint" style="grid-column:1/-1;padding:20px;text-align:center">Nenhum arquivo corresponde ao filtro.</div>';
}else{
body.innerHTML=a.map(f=>
'<tr data-libid="'+esc(f.id)+'" class="'+(f.id===libSelId?'sel':'')+'">'
+'<td><div class="lib-nm">'+libThumbHtml(f)+'<span class="t" title="'+esc(f.name)+'">'+esc(f.name)+'</span></div></td>'
+'<td><span class="lib-badge" style="--tc:'+LIB_TYPES[f._t].color+'">'+LIB_TYPES[f._t].label+'</span></td>'
+'<td class="lib-mut">'+fmtBytes(f.size)+'</td>'
+'<td class="lib-mut">'+libFmtDate(f.modifiedTime)+'</td>'
+'<td><div class="lib-rowact">'
+'<a class="act ghost" href="'+esc(f.webViewLink||('https://drive.google.com/file/d/'+f.id+'/view'))+'" target="_blank" rel="noopener noreferrer">Abrir</a>'
+'<button class="act ghost danger" type="button" data-del="'+esc(f.id)+'" data-tip="Excluir">&#128465;</button>'
+'</div></td></tr>'
).join('');
grid.innerHTML=a.map(f=>
'<div class="card'+(f.id===libSelId?' sel':'')+'" data-libid="'+esc(f.id)+'" title="'+esc(f.name)+'">'
+libThumbHtml(f)
+'<div class="cn">'+esc(f.name)+'</div>'
+'<div class="cm">'+LIB_TYPES[f._t].label+' &middot; '+fmtBytes(f.size)+'</div>'
+'</div>'
).join('');
}
const total=a.reduce((s,f)=>s+(+f.size||0),0);
if($('libCount'))$('libCount').textContent=a.length+(a.length===1?' item':' itens')+' \u00b7 '+fmtBytes(total);
const s=libFiles.find(f=>f.id===libSelId);
if($('libSel'))$('libSel').textContent=s?(s.name+' \u2014 '+LIB_TYPES[s._t].label):'';
}
async function loadLibrary(){
if(!drv.connected)return;
libInitEvents();
if($('libCount')&&!libFiles.length)$('libCount').textContent='Carregando biblioteca do Google Drive...';
try{
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_library',client_id:CID})});
const j=await safeJson(r);
if(j.ok){
if(j.folder_url)libFolderUrl=j.folder_url;
renderLibrary(Array.isArray(j.files)?j.files:[]);
}else if($('libCount'))$('libCount').textContent='Erro: '+(j.error||'falha');
}catch(e){if($('libCount'))$('libCount').textContent='Falha ao listar biblioteca';}
}
function fmtBytes(n){
const b=Number(n||0);
if(b<1024)return b+' B';
if(b<1048576)return Math.max(1,Math.round(b/1024))+' KB';
return (b/1048576).toFixed(1)+' MB';
}
function libProgress(txt){
if($('libCount'))$('libCount').innerHTML='<span class="spin"></span>'+esc(txt);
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
function ticketNorm(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();}
function ticketBool(v){
if(typeof v==='boolean')return v;
const n=ticketNorm(v);
if(!n)return null;
if(/sim\s*\(\s*x\s*\)/.test(n))return true;
if(/nao\s*\(\s*x\s*\)/.test(n))return false;
if(/\b(nao sei|talvez|depende|nao tenho certeza|acho que)\b/.test(n))return null;
if(/^(s|sim|true|1|yes|y|positivo|ativo|ativado|habilitado|necessario|necessaria|precisa|com|tem|possui)$/.test(n))return true;
if(/^(n|nao|false|0|no|negativo|inativo|desativado|desabilitado|sem|dispensado|dispensavel)$/.test(n))return false;
if(/^(nao necessario|nao necessaria|nao precisa|nao tem|nao possui|nao e necessario|nao e necessaria|nao se aplica|sem necessidade)$/.test(n))return false;
if(/\b(nao necessario|nao necessaria|nao precisa|nao tem|nao possui|sem|desativad[oa]|inativ[oa]|desabilitad[oa]|dispensad[oa]|nao)\b/.test(n))return false;
if(/\b(tem|com|possui|ativad[oa]|habilitad[oa]|sim|necessari[oa]|precisa)\b/.test(n))return true;
return null;
}
function ticketStrictBool(v){
const n=ticketNorm(v);
if(!n)return null;
if(/^(?:sim|s|true|1|yes|y|positivo|ativo|ativado|habilitado|necessario|necessaria|precisa|com|tem|possui)(?:\s*\(\s*x\s*\))?$/.test(n))return true;
if(/^(?:nao|n|false|0|no|negativo|inativo|desativado|desabilitado|sem|dispensado|dispensavel|nao necessario|nao necessaria|nao precisa|nao tem|nao possui|nao e necessario|nao e necessaria|nao se aplica|sem necessidade)(?:\s*\(\s*x\s*\))?$/.test(n))return false;
return null;
}
function ticketFold(s){
return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}
function ticketFixAccents(s){
let t=String(s||'');
const pairs=[
[/\bcodigo\b/gi,'c\u00f3digo'],[/\bcodigos\b/gi,'c\u00f3digos'],
[/\bnao\b/gi,'n\u00e3o'],[/\bserie\b/gi,'s\u00e9rie'],[/\bseries\b/gi,'s\u00e9ries'],
[/\bendereco\b/gi,'endere\u00e7o'],[/\bhorario\b/gi,'hor\u00e1rio'],
[/\bdescricao\b/gi,'descri\u00e7\u00e3o'],[/\bintegracao\b/gi,'integra\u00e7\u00e3o'],
[/\bliberacao\b/gi,'libera\u00e7\u00e3o'],[/\bnecessario\b/gi,'necess\u00e1rio'],
[/\bnecessaria\b/gi,'necess\u00e1ria'],[/\bnumero\b/gi,'n\u00famero'],
[/\bdeposito\b/gi,'dep\u00f3sito'],[/\blogistica\b/gi,'log\u00edstica'],
[/\bproducao\b/gi,'produ\u00e7\u00e3o'],[/\bmanutencao\b/gi,'manuten\u00e7\u00e3o'],
[/\badministracao\b/gi,'administra\u00e7\u00e3o'],[/\brecepcao\b/gi,'recep\u00e7\u00e3o'],
[/\bexpedicao\b/gi,'expedi\u00e7\u00e3o'],[/\bescritorio\b/gi,'escrit\u00f3rio'],
[/\bpredio\b/gi,'pr\u00e9dio'],[/\bgalpao\b/gi,'galp\u00e3o'],
[/\bsalao\b/gi,'sal\u00e3o'],[/\bconexao\b/gi,'conex\u00e3o'],
[/\bimpressao\b/gi,'impress\u00e3o'],[/\bconfiguracao\b/gi,'configura\u00e7\u00e3o']
];
pairs.forEach(p=>{t=t.replace(p[0],m=>m.charAt(0)===m.charAt(0).toUpperCase()?p[1].charAt(0).toUpperCase()+p[1].slice(1):p[1]);});
return t;
}
function ticketTitleCase(s){
return String(s||'').split(/\s+/).filter(Boolean).map((w,i)=>{
const low=w.toLowerCase();
if(i>0&&/^(de|da|do|das|dos|e|em|na|no|nas|nos|a|o|as|os)$/.test(low))return low;
return w.charAt(0).toUpperCase()+w.slice(1).toLowerCase();
}).join(' ');
}
function ticketSentenceCase(s){
const t=String(s||'').trim();
if(!t)return '';
return t.charAt(0).toUpperCase()+t.slice(1);
}
function ticketCepDigits(text){
const s=String(text||'');
let m=s.match(/\b(\d{5})[-\s]?(\d{3})\b/);
if(m)return m[1]+m[2];
m=s.match(/\b(\d{8})\b/);
return m?m[1]:'';
}
function ticketFormatCep(cep){
const d=String(cep||'').replace(/\D/g,'');
return d.length===8?d.slice(0,5)+'-'+d.slice(5):String(cep||'').trim();
}
function ticketHasCepLike(s){
const t=ticketNorm(s);
if(!t)return false;
if(/\bcep\b/.test(t))return true;
if(/\b\d{5}[-\s]?\d{3}\b/.test(t))return true;
if(/\b\d{8}\b/.test(t))return true;
if(/\b\d{7}\b/.test(t))return true;
return false;
}
const ticketCepCache={};
async function ticketCepLookup(cep){
const d=String(cep||'').replace(/\D/g,'');
if(d.length!==8)return null;
if(Object.prototype.hasOwnProperty.call(ticketCepCache,d))return ticketCepCache[d];
if(typeof fetch!=='function')return null;
let ctrl=null,timer=null;
try{
if(typeof AbortController==='function'){ctrl=new AbortController();timer=setTimeout(()=>{try{ctrl.abort()}catch(e){}},4500);}
const r=await fetch('https://viacep.com.br/ws/'+d+'/json/',ctrl?{signal:ctrl.signal}:undefined);
if(!r||!r.ok)return null;
const j=await r.json();
if(!j||j.erro)return null;
const out={cep:j.cep||ticketFormatCep(d),logradouro:String(j.logradouro||'').trim(),bairro:String(j.bairro||'').trim(),cidade:String(j.localidade||'').trim(),uf:String(j.uf||'').trim()};
ticketCepCache[d]=out;
return out;
}catch(e){return null}
finally{if(timer)clearTimeout(timer);}
}
function ticketExtractNumber(text){
const s=String(text||'');
let m=s.match(/(?:n[\u00ba\u00b0o.]*|numero|n\u00famero|num\.?)\s*[:#-]?\s*(\d{1,6})\b/i);
if(m)return m[1];
m=s.match(/,\s*(\d{1,6})\s*(?:[-,\/]|$)/);
if(m)return m[1];
m=s.match(/\b(?:rua|r\.|av\.?|avenida|alameda|travessa|rodovia|estrada|praca|pra\u00e7a)\b[^,;]*?,\s*(\d{1,6})\b/i);
if(m)return m[1];
m=s.match(/\b(?:rua|r\.|av\.?|avenida|alameda|travessa|rodovia|estrada|praca|pra\u00e7a)\b[^,;]*?\s+(\d{1,6})\s*(?:[-,\/]|$)/i);
if(m)return m[1];
return '';
}
function ticketExtractStreet(text){
let s=String(text||'');
s=s.replace(/\bcep\s*[:#-]?\s*\d{5}[-\s]?\d{3}\b/ig,' ');
s=s.replace(/\bcep\s*[:#-]?\s*\d{7,8}\b/ig,' ');
s=s.replace(/\b\d{5}[-\s]?\d{3}\b/g,' ');
s=s.replace(/\b\d{8}\b/g,' ');
s=s.replace(/\b(?:endereco|endere\u00e7o|atualizado|complemento|bairro|cep)\b\s*[:#-]?/ig,' ');
s=s.replace(/(?:n[\u00ba\u00b0o.]*|numero|n\u00famero|num\.?)\s*[:#-]?\s*\d{1,6}\b/ig,' ');
s=s.replace(/,\s*\d{1,6}\s*(?=[-,\/]|$)/g,' ');
s=s.replace(/\s+/g,' ').trim();
s=s.replace(/^[\s,;.\-]+|[\s,;.\-]+$/g,'');
s=s.replace(/\s+\d{1,6}\s*$/,'');
s=s.replace(/^[\s,;.\-]+|[\s,;.\-]+$/g,'');
if(!s||/^[\d\s,;.\-]+$/.test(s))return '';
return s;
}
function ticketAddressParts(addr){
const s=String(addr||'');
return {cep:ticketCepDigits(s),number:ticketExtractNumber(s),street:ticketExtractStreet(s)};
}
function ticketComposeAddress(street,number,bairro,cidade,uf,cep){
let line='';
const st=String(street||'').trim();
const num=String(number||'').trim();
if(st&&num)line=st+', '+num;
else if(st)line=st;
else if(num)line='N\u00ba '+num;
const tail=[];
if(bairro)tail.push(bairro);
if(cidade)tail.push(cidade+(uf?' - '+uf:''));
else if(uf)tail.push(uf);
if(line&&tail.length)line+=' - '+tail.join(', ');
else if(!line&&tail.length)line=tail.join(', ');
if(cep)line+=(line?', ':'')+'CEP '+ticketFormatCep(cep);
return line.trim();
}
async function ticketChatJSON(systemPrompt,userMsg,maxTokens){
if(typeof qFetch!=='function')return null;
const model=(typeof prefs!=='undefined'&&prefs&&prefs.selected_model)||(typeof st!=='undefined'&&st&&st.selected_model)||'';
try{
const r=await qFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:userMsg,model:model,client_id:(typeof CID!=='undefined'?CID:''),system_prompt:systemPrompt,ephemeral:true,max_tokens:maxTokens||900})});
if(!r||r.ok===false)return null;
if(typeof r.status==='number'&&r.status>=400)return null;
const j=await r.json();
if(!j||j.ok===false||!j.reply)return null;
return String(j.reply);
}catch(e){return null}
}
async function ticketAddressAI(raw,existing){
const ex=existing||{};
const msg='Endere\u00e7o informado: '+String(raw||'').slice(0,300)+(ex.endereco?'\nEndere\u00e7o j\u00e1 conhecido: '+String(ex.endereco).slice(0,300):'')+'\nCorrija e complete o endere\u00e7o (logradouro, n\u00famero, bairro, cidade - UF, CEP). Responda em uma \u00fanica linha apenas com o endere\u00e7o completo.';
const reply=await ticketChatJSON('Voc\u00ea corrige e completa endere\u00e7os brasileiros. Responda somente o endere\u00e7o final em uma linha, sem explica\u00e7\u00f5es.',msg,200);
if(!reply)return '';
const line=reply.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)[0]||'';
return line.replace(/^endere\u00e7o\s*[:=-]\s*/i,'').replace(/^["\'`]+|["\'`]+$/g,'').trim();
}
async function ticketNormalizeAddress(raw,existing,allowAI){
const txt=String(raw||'').trim();
if(!txt)return '';
const nt=ticketNorm(txt);
if(/^(pular|nao informado|n\/a|-)$/.test(nt))return 'N\u00e3o informado';
const ex=existing||{};
const exParts=ticketAddressParts(ex.endereco||'');
const rawParts=ticketAddressParts(txt);
const cep=rawParts.cep||exParts.cep;
let via=null;
if(cep)via=await ticketCepLookup(cep);
if(via){
const street=via.logradouro||ticketTitleCase(rawParts.street)||exParts.street||'';
let number=rawParts.number||exParts.number||'';
return ticketComposeAddress(street,number,via.bairro,via.cidade,via.uf,via.cep||cep);
}
if(allowAI!==false&&ticketHasCepLike(txt)){
const ai=await ticketAddressAI(txt,ex);
if(ai)return ai;
}
if(cep){
const street=ticketTitleCase(rawParts.street||exParts.street||'');
const number=rawParts.number||exParts.number||'';
return ticketComposeAddress(street,number,'','','',cep);
}
return txt;
}
function ticketFormatPhone(raw){
const txt=String(raw||'').trim();
if(!txt)return '';
const nt=ticketNorm(txt);
if(/^(pular|nao informado|n\/a|-)$/.test(nt))return 'N\u00e3o informado';
let d=txt.replace(/\D/g,'');
if(!d)return txt;
if(d.length>11&&d.indexOf('55')===0)d=d.slice(2);
if(d.length===11)return '('+d.slice(0,2)+') '+d.slice(2,7)+'-'+d.slice(7);
if(d.length===10)return '('+d.slice(0,2)+') '+d.slice(2,6)+'-'+d.slice(6);
return txt;
}
function ticketNormalizeHorario(raw){
let s=String(raw||'').trim();
if(!s)return '';
const nt=ticketNorm(s);
if(/^(pular|nao informado|n\/a|-)$/.test(nt))return 'N\u00e3o informado';
s=s.replace(/\s+(?:a|ate|at\u00e9|-|~)\s+/i,' \u00e0s ');
s=s.replace(/\b(\d{1,2})h(\d{2})?\s*(?:as|a|-|~)\s*(\d{1,2})h(\d{2})?\b/ig,(m,a,b,c,d)=>a+'h'+(b||'')+' \u00e0s '+c+'h'+(d||''));
s=s.replace(/\b(\d{1,2}):(\d{2})\s*(?:as|a|-|~)\s*(\d{1,2}):(\d{2})\b/ig,'$1:$2 \u00e0s $3:$4');
return s;
}
function ticketMergeData(base,extra,override){
const out=Object.assign({},base||{});
const src=extra||{};
Object.keys(src).forEach(k=>{
const v=src[k];
if(v===undefined||v===null)return;
if(typeof v==='string'){
const t=v.trim();
if(!t)return;
if(ticketNorm(t)==='nao informado')return;
}
const cur=out[k];
const empty=cur===undefined||cur===null||(typeof cur==='string'&&!cur.trim());
if(empty||override)out[k]=v;
});
return out;
}
function ticketApplyAI(data,ai){
if(!ai)return data;
const cepKeep=ticketCepDigits((data&&data.endereco)||'');
const out=ticketMergeData(data,ai,true);
if(cepKeep&&!ticketCepDigits(out.endereco||''))out.endereco=(out.endereco?out.endereco+', ':'')+'CEP '+ticketFormatCep(cepKeep);
return out;
}
function ticketDetectBool(fold,key){
const f=String(fold||'');
let re=null;
if(key==='backup')re=/(?:desvio\s*\/?\s*)?backup|desvio/;
else if(key==='integracao')re=/(?:necessario\s+)?integracao(?:\s*\/\s*liberacao)?|liberacao/;
else if(key==='presencial')re=/(?:necessario\s+)?atendimento\s+presencial|presencial/;
if(!re)return null;
const clauses=f.split(/[,;.\n]+/);
for(const cl of clauses){
if(!re.test(cl))continue;
if(/\b(nao|sem|desativad[oa]|inativ[oa]|desabilitad[oa]|dispensad[oa]|inexistente)\b/.test(cl))return false;
if(/\b(sim|tem|com|ativad[oa]|habilitad[oa]|necessari[oa]|precisa|possui|ok)\b/.test(cl))return true;
}
return null;
}
const TICKET_HEUR_RE=/\b(?:endereco(?:\s+atualizado)?|cep|contato(?:\s+no\s+local)?|solicitante|tel\.?|telefone|fone|celular|whatsapp|(?:n\s*[o\u00ba\u00b0]?\s*)?(?:serie|series|serial)(?:\s+da\s+impressora)?|defeito|problema|descricao(?:\s+do\s+problema)?|testes?(?:\s+realizados?)?|departamento|setor|(?:desvio\s*\/?\s*)?backup(?:\s+ativado)?|desvio|horario(?:\s+de\s+atendimento)?|(?:necessario\s+)?integracao(?:\s*\/\s*liberacao)?|liberacao|(?:necessario\s+)?atendimento\s+presencial|presencial)(?![a-z0-9])/g;
function ticketHeurKeyFor(kw){
const k=ticketNorm(kw);
if(/^endereco/.test(k))return 'endereco';
if(k==='cep')return 'cep';
if(/^contato|^solicitante/.test(k))return 'contato';
if(/^tel|^telefone|^fone|^celular|^whatsapp/.test(k))return 'tel';
if(/serie|serial/.test(k))return 'serie';
if(/^defeito|^problema/.test(k))return 'defeito';
if(/^descricao/.test(k))return 'descricao';
if(/^teste/.test(k))return 'testes';
if(/^departamento|^setor/.test(k))return 'departamento';
if(/backup|desvio/.test(k))return 'backup';
if(/^horario/.test(k))return 'horario';
if(/integracao|liberacao/.test(k))return 'integracao';
if(/presencial/.test(k))return 'presencial';
return '';
}
function ticketCleanValue(v){
let s=String(v||'').replace(/\s+/g,' ').trim();
s=s.replace(/^[\s:;,.\-]+/,'');
s=s.replace(/[\s,;.\-]+$/,'');
s=s.replace(/\s+(?:tem|com|sem|possui)$/i,'');
s=s.replace(/[\s,;.\-]+$/,'');
return s.trim();
}
function ticketLooksMultiField(text){
const fold=ticketFold(text);
if(!fold)return false;
const re=new RegExp(TICKET_HEUR_RE.source,'g');
const keys={};
let m,count=0;
while((m=re.exec(fold))){
if(!m[0]){re.lastIndex++;continue;}
const k=ticketHeurKeyFor(m[0]);
if(k&&!keys[k]){keys[k]=1;count++;}
}
if(count>=2)return true;
if(/[;|]/.test(text)&&count>=1)return true;
if(/,/.test(text)&&count>=1)return true;
if(/\b\d{5}-?\d{3}\b/.test(fold)&&/\d/.test(fold.replace(/\b\d{5}-?\d{3}\b/g,'')))return true;
return false;
}
function ticketHeuristicParse(text){
const raw=String(text||'');
const out={};
if(!raw.trim())return out;
const fold=ticketFold(raw);
const re=new RegExp(TICKET_HEUR_RE.source,'g');
const hits=[];
let m;
while((m=re.exec(fold))){
if(!m[0]){re.lastIndex++;continue;}
const key=ticketHeurKeyFor(m[0]);
if(!key)continue;
hits.push({key:key,start:m.index,end:m.index+m[0].length});
}
for(let i=0;i<hits.length;i++){
const h=hits[i];
const next=hits[i+1];
const rawVal=raw.slice(h.end,next?next.start:raw.length);
const val=ticketCleanValue(rawVal);
if(h.key==='cep'){
const d=ticketCepDigits(val)||ticketCepDigits(rawVal);
if(d){
if(out.endereco){
if(!ticketHasCepLike(out.endereco))out.endereco=out.endereco+', CEP '+ticketFormatCep(d);
}else{
const segStart=i>0?hits[i-1].end:0;
const segEnd=next?next.start:raw.length;
let seg=raw.slice(segStart,segEnd).replace(/^\s*(?:\/chamado|abrir\s+(?:um\s+)?chamado|novo\s+chamado)\b[:\s-]*/i,'').replace(/^\s*(?:para|no|na|em)\s+/i,'');
seg=ticketCleanValue(seg);
if(!seg||!ticketCepDigits(seg))seg='CEP '+ticketFormatCep(d);
out.endereco=seg;
}
}
continue;
}
if(h.key==='backup'||h.key==='integracao'||h.key==='presencial'){
let b=ticketBool(val);
if(b===null)b=ticketDetectBool(fold,h.key);
if(b!==null)out[h.key]=b;
continue;
}
if(!val)continue;
if(h.key==='testes'){
let t=val.replace(/^(?:realizados?|feitos?)\s+/i,'');
if(!/^testes?\b/i.test(t))t='Testes '+t;
out.testes=ticketFixAccents(ticketSentenceCase(t));
continue;
}
if(h.key==='tel'){
const ph=ticketFormatPhone(val);
if(ph&&ph.replace(/\D/g,'').length>=10)out.tel=ph;
continue;
}
if(h.key==='horario'){
out.horario=ticketNormalizeHorario(val);
continue;
}
if(h.key==='serie'){
const s=val.replace(/^(?:da\s+impressora\s*)?[:#-]?\s*/i,'').replace(/^["\'`]+|["\'`]+$/g,'').trim();
if(s)out.serie=s;
continue;
}
if(h.key==='defeito'){
out.defeito=ticketFixAccents(ticketSentenceCase(val));
continue;
}
if(h.key==='descricao'){
out.descricao=ticketFixAccents(ticketSentenceCase(val));
continue;
}
if(h.key==='endereco'){
out.endereco=val;
continue;
}
if(h.key==='contato'){
out.contato=ticketTitleCase(ticketFixAccents(val));
continue;
}
if(h.key==='departamento'){
out.departamento=ticketFixAccents(ticketTitleCase(val));
continue;
}
}
if(out.defeito){
const dm=out.defeito.match(/\b(?:c[o\u00f3]digo|cod\.?|erro)\s*(?:de\s+erro\s*)?[:#-]?\s*([a-z]?\d+(?:[.\-]\d+)*)\b/i);
if(dm){
const code=dm[1];
const base=ticketCleanValue(ticketFixAccents(out.defeito.replace(dm[0],' ')));
out.defeito=base?ticketSentenceCase(base):'C\u00f3digo '+code;
if(!out.descricao)out.descricao='C\u00f3digo de erro '+code;
}
}
if(!out.tel){
const pm=raw.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}[-\s]?\d{4}\b/);
if(pm){
const ph=ticketFormatPhone(pm[0]);
if(ph.replace(/\D/g,'').length>=10)out.tel=ph;
}
}
if(!out.horario){
const hm=raw.match(/\b\d{1,2}(?::\d{2}|h\d{0,2})\s*(?:as|a|ate|at\u00e9|\u00e0s|-|~)\s*\d{1,2}(?::\d{2}|h\d{0,2})\b/i);
if(hm)out.horario=ticketNormalizeHorario(hm[0]);
}
return out;
}
function ticketParseJsonReply(reply){
let s=String(reply||'').trim();
if(!s)return null;
s=s.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
const a=s.indexOf('{'),b=s.lastIndexOf('}');
if(a<0||b<=a)return null;
let obj=null;
try{obj=JSON.parse(s.slice(a,b+1));}catch(e){return null;}
if(!obj||typeof obj!=='object')return null;
const out={};
TICKET_FIELDS.concat(TICKET_OPT_FIELDS).forEach(f=>{
if(!Object.prototype.hasOwnProperty.call(obj,f.key))return;
const v=obj[f.key];
if(v===undefined||v===null)return;
if(f.bool){
const bl=ticketBool(v);
if(bl!==null)out[f.key]=bl;
return;
}
const t=String(v).trim();
if(!t||ticketNorm(t)==='nao informado'||ticketNorm(t)==='null')return;
out[f.key]=t;
});
return Object.keys(out).length?out:null;
}
async function ticketExtractAI(text,existing){
const ex=existing||{};
const exKeys={};
TICKET_FIELDS.concat(TICKET_OPT_FIELDS).forEach(f=>{
const v=ex[f.key];
if(v!==undefined&&v!==null&&String(v).trim()!=='')exKeys[f.key]=v;
});
const sys='Voce extrai e corrige dados de abertura de chamado tecnico. Responda SOMENTE JSON valido, sem markdown, com as chaves que encontrar: contato, tel, serie, defeito, descricao, testes, departamento, backup (true/false), horario, endereco, integracao (true/false), presencial (true/false), solucao, protocolo, local, data_solucao (DD/MM/AAAA ou AAAA-MM-DD), numero_incidente. Nao invente dados ausentes; omita chaves sem informacao. Corrija ortografia, acentos, telefone e horario; separe defeito de descricao/codigo de erro; preserve o CEP exato informado no endereco. Se o usuario confirmar testes realizados (ex.: fiz, testei, verifiquei), preencha testes; se apenas descrever o defeito, nao invente testes. Extraia tambem numero_incidente, protocolo, solucao, data_solucao e local quando informados.';
const msg='Dados ja conhecidos (JSON): '+JSON.stringify(exKeys)+'\nTexto informado pelo usuario:\n'+String(text||'').slice(0,1800)+'\nResponda apenas o JSON com os campos encontrados/corrigidos.';
const reply=await ticketChatJSON(sys,msg,900);
if(!reply)return null;
return ticketParseJsonReply(reply);
}
function ticketNormalizeDateInput(v){
const s=String(v||'').trim();
if(!s)return '';
const fold=ticketNorm(s);
const p=n=>('0'+n).slice(-2);
if(fold==='hoje'){const d=new Date();return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
if(fold==='ontem'){const d=new Date(Date.now()-86400000);return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
if(fold==='agora')return new Date().toISOString();
return s;
}
async function ticketNormalizeData(data,allowAI){
const out=Object.assign({},data||{});
if(typeof out.tel==='string')out.tel=ticketFormatPhone(out.tel);
if(typeof out.horario==='string')out.horario=ticketNormalizeHorario(out.horario);
['backup','integracao','presencial'].forEach(k=>{
if(Object.prototype.hasOwnProperty.call(out,k)&&typeof out[k]!=='boolean'){
const b=ticketBool(out[k]);
if(b!==null)out[k]=b;
}
});
if(typeof out.serie==='string'){
const s=out.serie.replace(/^\s*(?:n[\u00ba\u00b0o.]*\s*)?(?:s[e\u00e9]rie|series|serial)(?:\s+da\s+impressora)?\s*[:#-]?\s*/i,'').trim();
if(s)out.serie=s;
}
if(typeof out.defeito==='string')out.defeito=ticketFixAccents(out.defeito);
if(typeof out.descricao==='string')out.descricao=ticketFixAccents(out.descricao);
if(typeof out.testes==='string')out.testes=ticketFixAccents(out.testes);
['solucao','protocolo','local'].forEach(k=>{
if(typeof out[k]==='string')out[k]=ticketFixAccents(out[k].trim());
});
if(typeof out.numero_incidente==='string')out.numero_incidente=ticketNormalizeIncident(ticketFixAccents(out.numero_incidente.trim()));
if(typeof out.data_solucao==='string')out.data_solucao=ticketNormalizeDateInput(out.data_solucao);
if(typeof out.endereco==='string'&&out.endereco.trim()){
const hasCep=ticketHasCepLike(out.endereco);
out.endereco=await ticketNormalizeAddress(out.endereco,out,allowAI!==false&&hasCep);
}
return out;
}
function ticketFieldByLabel(raw){
const n=ticketNorm(raw).replace(/[:.]+$/,'').trim();
if(!n)return null;
for(const f of TICKET_FIELDS.concat(TICKET_OPT_FIELDS)){
for(const a of f.aliases){
const na=ticketNorm(a).replace(/[:.]+$/,'').trim();
if(n===na)return f;
}
}
return null;
}
function ticketSplitLabeledSeg(seg){
const parts=[];
let rest=String(seg||'');
while(rest){
let cut=-1;
const re=/\s*[;,|]\s*/g;
let m;
while((m=re.exec(rest))){
const after=rest.slice(m.index+m[0].length);
const ci=after.indexOf(':');
if(ci<2||ci>48)continue;
const label=after.slice(0,ci);
if(ticketFieldByLabel(label)){cut=m.index;break;}
}
if(cut<0){parts.push(rest);break;}
parts.push(rest.slice(0,cut));
rest=rest.slice(cut).replace(/^\s*[;,|]\s*/,'');
}
return parts;
}
function ticketParseData(text){
const out={};
String(text||'').split(/\r?\n/).forEach(line=>{
const raw=line.trim();
if(!raw)return;
ticketSplitLabeledSeg(raw).forEach(seg=>{
const idx=seg.indexOf(':');
if(idx<0)return;
const f=ticketFieldByLabel(seg.slice(0,idx));
if(!f)return;
const val=seg.slice(idx+1).trim();
if(!val)return;
if(f.bool){const b=ticketBool(val);if(b!==null)out[f.key]=b;}
else out[f.key]=val;
});
});
return out;
}
function ticketMissing(data){
return TICKET_FIELDS.filter(f=>{
const v=data?data[f.key]:undefined;
if(f.bool)return typeof v!=='boolean';
return v===undefined||v===null||String(v).trim()==='';
});
}
function ticketBuildScript(data){
return TICKET_FIELDS.map(f=>{
const v=data?data[f.key]:undefined;
if(f.bool){
const b=(typeof v==='boolean')?v:null;
return f.label+': '+(b===true?'Sim ( X ) N\u00e3o ( )':(b===false?'Sim ( ) N\u00e3o ( X )':'Sim ( ) N\u00e3o ( )'));
}
const s=(v===undefined||v===null||String(v).trim()==='')?'N\u00e3o informado':String(v).trim();
return f.label+': '+s;
}).join('\n');
}
function ticketTitleDate(v){
const s=String(v||'').trim();
if(!s)return '';
const m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
if(m)return m[3]+'/'+m[2]+'/'+m[1];
const d=new Date(s);
if(isNaN(d.getTime()))return '';
try{return d.toLocaleDateString('pt-BR')}catch(e){const p=n=>('0'+n).slice(-2);return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear();}
}
function ticketTitle(data,dateIso){
const d=data||{};
const serial=String(d.serie||'').trim();
const serialTxt=serial.length>48?serial.slice(0,48):serial;
const dateTxt=ticketTitleDate(dateIso||new Date().toISOString());
let t='Chamado';
if(serialTxt&&ticketNorm(serialTxt)!=='nao informado')t+=' \u2014 S\u00e9rie '+serialTxt;
if(dateTxt)t+=' \u2014 '+dateTxt;
return t.slice(0,80);
}
function ticketEnabled(){
const el=$('pTicketOn');
return !el||!!el.checked;
}
function ticketNextQuestion(){
const miss=ticketMissing(ticketState?ticketState.data:{});
if(!miss.length)return '';
const f=miss[0];
const idx=TICKET_FIELDS.indexOf(f)+1;
return '**Chamado ('+idx+'/'+TICKET_FIELDS.length+') \u2014 '+f.label+'**\n'+f.q+(f.bool?' (Sim ou N\u00e3o)':'')+'\nResponda abaixo. Digite "pular" para "N\u00e3o informado" ou "cancelar" para sair.';
}
function ticketDefaultContact(){
try{
if(typeof drv==='undefined'||!drv)return '';
const n=drv.name||drv.account_name||drv.full_name||'';
return String(n||'').trim();
}catch(e){return '';}
}
function ticketMissingPrompt(){
const miss=ticketMissing(ticketState?ticketState.data:{});
if(!miss.length)return '';
const lines=miss.map(f=>'- **'+f.label+'**: '+f.q+(f.bool?' (Sim ou N\u00e3o)':''));
return '**Faltam '+miss.length+' informa\u00e7\u00f5es para abrir o chamado.** Responda todas de uma vez, na ordem abaixo, separando cada resposta com **v\u00edrgula (,)** ou **ponto e v\u00edrgula (;)** (ou use o formato **Campo: valor**):\n'+lines.join('\n')+'\n\nEx.: `resposta 1, resposta 2; resposta 3`\nDigite **pular** para "N\u00e3o informado" no campo que preferir deixar em branco, ou **cancelar** para sair.';
}
function ticketSummaryMarkdown(){
const d=(ticketState&&ticketState.data)||{};
const cell=v=>String(v==null?'':v).replace(/\|/g,'/').replace(/\r?\n/g,' ').trim();
const val=f=>{
const v=d[f.key];
if(f.bool)return typeof v==='boolean'?(v?'Sim':'N\u00e3o'):'Pendente';
const s=cell(v);
if(!s)return 'Pendente';
if(ticketNorm(s)==='nao informado')return 'N\u00e3o informado';
return s;
};
const rows=TICKET_FIELDS.map(f=>'| '+f.label+' | '+val(f)+' |');
TICKET_OPT_FIELDS.forEach(f=>{
const s=cell(d[f.key]);
if(s&&ticketNorm(s)!=='nao informado')rows.push('| '+f.label+' | '+s+' |');
});
const miss=ticketMissing(d);
const pend=miss.length?'\n\nAinda pendentes: '+miss.map(f=>f.label).join(', ')+'.':'\n\nTodos os campos obrigat\u00f3rios est\u00e3o preenchidos.';
const upd=(ticketState&&ticketState.updatingExisting)?'\n\n**Atualizando** o chamado existente da s\u00e9rie **'+cell(d.serie)+'**.':'';
return '**Resumo do chamado para confirma\u00e7\u00e3o**'+upd+'\n\n| Campo | Valor |\n| --- | --- |\n'+rows.join('\n')+pend+'\n\nConfirme para abrir o chamado: responda **confirmar** (ou **sim**). Para corrigir algo, envie a corre\u00e7\u00e3o (ex.: `defeito: atolamento de papel` ou `tel: 11 97705-8071`). Digite **cancelar** para sair.';
}
async function ticketShowSummary(){
if(!ticketState)return false;
ticketState.data=await ticketNormalizeData(ticketState.data,false);
const miss=ticketMissing(ticketState.data);
if(miss.length){ticketState.awaitConfirm=false;add('bot',ticketMissingPrompt());return false;}
const serial=String(ticketState.data.serie||'').trim();
const now=new Date().toISOString();
const num=String(ticketState.ticketNumber||ticketState.data.numero_incidente||'').trim();
if(num)ticketState.data.numero_incidente=num;
const rec=normalizeTicketRecord({
id:ticketState.ticketId||'',
title:ticketState.updatingExisting?(ticketState.title||ticketTitle(ticketState.data,ticketState.createdAt||now)):ticketTitle(ticketState.data,ticketState.createdAt||now),
script:ticketBuildScript(ticketState.data),
data:Object.assign({},ticketState.data),
serial:ticketSerialValid(serial)?serial:'',
ticket_number:num,
created_at:ticketState.createdAt||now,
updated_at:now,
drive_id:ticketState.driveId||''
});
const conflict=ticketFindConflict(rec,mergeTicketLists(loadLocalTickets(),tickets||[]),[ticketState.ticketId,ticketState.driveId,rec.id,rec.drive_id]);
if(conflict){ticketState.awaitConfirm=false;add('bot',ticketConflictMessage(conflict,serial));return false;}
ticketState.awaitConfirm=true;
add('bot',ticketSummaryMarkdown());
return true;
}
async function ticketKbSuggest(){
if(typeof window==='undefined'||!ticketState)return;
const d=ticketState.data||{};
const key=[d.serie||'',d.defeito||'',d.descricao||''].join('|');
if(!String(d.serie||d.defeito||'').trim())return;
if(ticketState.kbKey===key)return;
ticketState.kbKey=key;
const q=[d.serie,d.defeito,d.descricao].filter(Boolean).join(' ').slice(0,240);
let res=null;
try{res=await knowledgeSearch(q,{top_k:4,timeout_ms:7000});}catch(e){return;}
if(!res||!res.ok)return;
const has=(res.procedures&&res.procedures.length)||(res.parts&&res.parts.length)||(res.images&&res.images.length);
if(!has)return;
ticketState.kb=res;
add('bot',knowledgeFormat(res,q,{compact:true}));
}
async function ticketContinue(){
if(!ticketState)return;
const miss=ticketMissing(ticketState.data||{});
if(miss.length){
ticketState.awaitConfirm=false;
await ticketKbSuggest();
add('bot',ticketMissingPrompt());
return;
}
await ticketShowSummary();
}
function ticketLooksLikeMultipleValues(text){
const raw=String(text||'').trim();
if(!raw)return false;
const fold=ticketFold(raw);
if(/[;|\n]/.test(raw))return true;
if(/,/.test(raw)&&raw.split(',').length>=2)return true;
if(/\b\d{5}-?\d{3}\b/.test(fold)&&/\d/.test(fold.replace(/\b\d{5}-?\d{3}\b/g,'')))return true;
const bools=fold.match(/\b(?:sim|nao)\b/g)||[];
if(bools.length>=2)return true;
return false;
}
function ticketExtractTestsDone(text){
const raw=String(text||'').trim();
if(!raw)return '';
if(/\b(?:testes?|realizados?)\s*[:=]/i.test(raw))return '';
const fold=ticketFold(raw);
if(/^(?:nao|nunca|ainda nao)\b/.test(fold))return '';
if(/\b(?:nao|nunca)\s+(?:fiz|realizei|testei|verifiquei|executei|rodei|limpei|troquei|substitui|desatolei|reiniciei|removi|tentei)\b/.test(fold))return '';
const m=raw.match(/^\s*(?:eu\s+)?(?:j(?:a|\u00e1)\s+)?(?:fiz|realizei|testei|verifiquei|executei|rodei|limpei|troquei|substitui|desatolei|reiniciei|removi|tentei)\b[\s:,-]*(.+)$/i);
if(!m)return '';
let v=ticketCleanValue(m[1]);
if(!v||v.length<2)return '';
v=v.replace(/^(?:o|a|os|as|um|uma)\s+/i,'');
return ticketFixAccents(ticketSentenceCase(v));
}
function ticketDisplayValue(k,v){
if(typeof v==='boolean')return v?'Sim':'N\u00e3o';
return String(v==null?'':v);
}
async function ticketAssignField(f,t,data){
if(!f)return false;
const raw=String(t||'').trim();
if(!raw)return false;
const nt=ticketNorm(raw);
if(/^(pular|nao informado|n\/a|-)$/.test(nt)){
if(f.bool)return false;
data[f.key]='N\u00e3o informado';
return true;
}
if(f.bool){
const b=ticketStrictBool(raw);
if(b===null)return false;
data[f.key]=b;
return true;
}
if(f.key==='endereco'){
data[f.key]=await ticketNormalizeAddress(raw,data,ticketHasCepLike(raw));
return true;
}
if(f.key==='tel'){
const ph=ticketFormatPhone(raw);
if(!ph||ph.replace(/\D/g,'').length<10)return false;
data[f.key]=ph;
return true;
}
if(f.key==='horario'){
data[f.key]=ticketNormalizeHorario(raw);
return true;
}
if(f.key==='serie'){
const s=raw.replace(/^\s*(?:n[\u00ba\u00b0o.]*\s*)?(?:s[e\u00e9]rie|series|serial)(?:\s+da\s+impressora)?\s*[:#-]?\s*/i,'').trim();
data[f.key]=s||raw;
return true;
}
if(f.key==='contato'||f.key==='departamento'){
data[f.key]=ticketFixAccents(ticketTitleCase(raw));
return true;
}
if(f.key==='defeito'||f.key==='descricao'||f.key==='testes'){
data[f.key]=ticketFixAccents(raw);
return true;
}
data[f.key]=ticketFixAccents(raw);
return true;
}
function ticketGuessField(raw,data,missing){
const miss=missing||ticketMissing(data||{});
if(!miss.length)return null;
const has=k=>miss.some(f=>f.key===k);
const rawS=String(raw||'').trim();
const fold=ticketFold(rawS);
const digits=rawS.replace(/\D/g,'');
if(has('tel')&&digits.length>=10&&digits.length<=13&&/^[\d\s()+-]+$/.test(rawS))return miss.find(f=>f.key==='tel');
if(has('endereco')&&(ticketHasCepLike(rawS)||/\b(?:rua|r\.|av\.?|avenida|alameda|travessa|rodovia|estrada|praca|pra\u00e7a|logradouro|bairro|cep)\b/i.test(rawS)))return miss.find(f=>f.key==='endereco');
if(has('horario')&&/\b\d{1,2}(?::\d{2}|h\d{0,2})\s*(?:as|a|ate|at\u00e9|\u00e0s|-|~)\s*\d{1,2}(?::\d{2}|h\d{0,2})\b/i.test(rawS))return miss.find(f=>f.key==='horario');
const boolMiss=miss.filter(f=>f.bool);
const boolTokens=fold.match(/\b(?:sim|nao)\b/g)||[];
if(boolMiss.length&&boolTokens.length===1&&ticketStrictBool(rawS)!==null)return boolMiss[0];
if(has('departamento')&&/\b(?:deposito|almoxarifado|producao|administracao|recepcao|expedicao|escritorio|financeiro|comercial|logistica|manutencao|estoque|fiscal|rh|ti|operacoes|compras|vendas|marketing|juridico|diretoria|sala|galpao|predio)\b/.test(fold)&&rawS.length<=40)return miss.find(f=>f.key==='departamento');
if(has('defeito')&&/\b(?:atolamento|atolando|papel|trava|travando|sem energia|nao liga|nao imprime|erro|codigo|toner|cartucho|mancha|borrao|ruido|qualidade|fila|aquecimento|fusor|cilindro|sensores?)\b/.test(fold))return miss.find(f=>f.key==='defeito');
if(has('serie')&&/^[A-Za-z0-9._-]{3,40}$/.test(rawS)&&/\d/.test(rawS))return miss.find(f=>f.key==='serie');
if(has('contato')&&/^[A-Z][A-Za-z\u00c0-\u00ff' .-]{1,59}$/.test(rawS)&&rawS.indexOf(' ')<0&&!/\b(?:deposito|sim|nao|atolamento|erro)\b/.test(fold))return miss.find(f=>f.key==='contato');
if(has('serie')&&/^[a-z0-9._-]{3,40}$/.test(rawS)&&rawS.indexOf(' ')<0&&!/\b(?:deposito|sim|nao|atolamento|erro)\b/.test(fold))return miss.find(f=>f.key==='serie');
if(has('contato')&&/^[A-Za-z\u00c0-\u00ff' .-]{2,60}$/.test(rawS)&&rawS.split(/\s+/).length>=2&&!/\b(?:atolamento|papel|erro|sem energia|nao liga|nao imprime|travando|ruido|mancha|toner|cartucho|deposito|setor|rua|avenida|cep)\b/.test(fold))return miss.find(f=>f.key==='contato');
if(miss.length===1)return miss[0];
return null;
}
async function ticketApplyText(text,forceOverride){
if(!ticketState)return false;
const raw=String(text||'').trim();
if(!raw)return false;
const before=JSON.stringify(ticketState.data||{});
let data=Object.assign({},ticketState.data||{});
const parsed={};
const labeled=ticketParseData(raw);
Object.keys(labeled).forEach(k=>{parsed[k]=labeled[k];});
const heur=ticketHeuristicParse(raw);
Object.keys(heur).forEach(k=>{if(parsed[k]===undefined)parsed[k]=heur[k];});
const feed=ticketFeedParseFields(raw);
if(feed&&feed.fields){
Object.keys(feed.fields).forEach(k=>{
const v=feed.fields[k];
if(k==='numero_incidente'){
const inc=ticketNormalizeIncident(v);
if(inc){data.numero_incidente=inc;ticketState.ticketNumber=inc;}
}else if(parsed[k]===undefined){parsed[k]=v;}
});
}
const testsDone=ticketExtractTestsDone(raw);
if(testsDone&&parsed.testes===undefined){
const cur=String(data.testes||'').trim();
if(cur&&ticketNorm(cur)!=='nao informado'){
if(ticketNorm(cur).indexOf(ticketNorm(testsDone))<0)parsed.testes=cur+'; '+testsDone;
}else{
parsed.testes=testsDone;
}
}
const multi=ticketLooksMultiField(raw)||ticketLooksLikeMultipleValues(raw);
const missingBefore=ticketMissing(data);
const guessEarly=ticketGuessField(raw,data,missingBefore);
if(multi||(!Object.keys(parsed).length&&!guessEarly&&missingBefore.length>1&&raw.length>10)){
const ty=(typeof window!=='undefined')?add('bot typing','analisando os dados do chamado...'):null;
try{
const ai=await ticketExtractAI(raw,data);
if(ai){
const confirmTest=/\b(?:fiz|feito|feita|realizei|realizado|realizada|testei|testado|testada|verifiquei|executei|rodei|limpei|troquei|substitui|desatolei|reiniciei|removi|tentei|ja)\b/.test(ticketFold(raw));
Object.keys(ai).forEach(k=>{
if(k==='testes'&&!confirmTest&&!/\btestes?\b/i.test(raw))return;
if(parsed[k]===undefined)parsed[k]=ai[k];
else if(k==='endereco'||k==='tel'||k==='horario'||k==='defeito'||k==='descricao')parsed[k]=ai[k];
});
}
}finally{if(ty&&ty.remove)ty.remove();}
}
Object.keys(parsed).forEach(k=>{
const v=parsed[k];
if(typeof v!=='string')return;
const tv=v.trim();
if(!tv)return;
if(ticketNorm(tv)==='nao informado'){parsed[k]='N\u00e3o informado';return;}
if(k==='contato'||k==='departamento')parsed[k]=ticketFixAccents(ticketTitleCase(tv));
else if(k==='tel')parsed[k]=ticketFormatPhone(tv);
else if(k==='horario')parsed[k]=ticketNormalizeHorario(tv);
else if(k==='serie')parsed[k]=tv.replace(/^\s*(?:n[\u00ba\u00b0o.]*\s*)?(?:s[e\u00e9]rie|series|serial)(?:\s+da\s+impressora)?\s*[:#-]?\s*/i,'').trim()||tv;
else if(k==='numero_incidente')parsed[k]=ticketNormalizeIncident(tv);
else if(k==='defeito'||k==='descricao'||k==='testes')parsed[k]=ticketFixAccents(tv);
else parsed[k]=ticketFixAccents(tv);
});
let changed=false;
if(Object.keys(parsed).length){
const merged=ticketMergeData(data,parsed,true);
changed=JSON.stringify(merged)!==JSON.stringify(data);
data=merged;
}
if(!Object.keys(parsed).length){
const miss=ticketMissing(data);
const parts=raw.split(/\s*(?:;|\n|,)\s*/).map(x=>x.trim()).filter(Boolean);
if(miss.length>=2&&parts.length===miss.length){
const tmp=Object.assign({},data);
let ok=true;
for(let i=0;i<miss.length;i++){
const done=await ticketAssignField(miss[i],parts[i],tmp);
if(!done){ok=false;break;}
}
if(ok){data=tmp;changed=true;}
}
if(!changed){
const miss2=ticketMissing(data);
if(miss2.length){
let f=guessEarly||ticketGuessField(raw,data,miss2);
if(!f)f=miss2[0];
if(f){
const tmp=Object.assign({},data);
let done=await ticketAssignField(f,raw,tmp);
if(!done&&f.bool){
const b=ticketStrictBool(raw);
if(b!==null){tmp[f.key]=b;done=true;}
}
if(done){data=tmp;changed=true;}
}
}
}
}
if(Object.keys(parsed).length){
const missNow=ticketMissing(data);
if(missNow.length&&missingBefore.length>=2){
const parts=raw.split(/\s*(?:;|\n|,)\s*/).map(x=>x.trim()).filter(Boolean);
if(parts.length===missingBefore.length){
const tmp=Object.assign({},data);
let ok=true;
for(let i=0;i<missingBefore.length;i++){
const f=missingBefore[i];
if(!ticketMissing(tmp).some(x=>x.key===f.key))continue;
const done=await ticketAssignField(f,parts[i],tmp);
if(!done){ok=false;break;}
}
if(ok&&JSON.stringify(tmp)!==JSON.stringify(data)){data=tmp;changed=true;}
}
}
}
data=await ticketNormalizeData(data,true);
if(data.numero_incidente)ticketState.ticketNumber=ticketNormalizeIncident(data.numero_incidente);
changed=changed||JSON.stringify(data)!==before;
ticketState.data=data;
return changed;
}
function loadLocalTickets(){
try{const r=localStorage.getItem('qb_tickets');const a=r?JSON.parse(r):[];return Array.isArray(a)?a:[]}catch(e){return []}
}
function saveLocalTickets(a){
try{localStorage.setItem('qb_tickets',JSON.stringify((a||[]).slice(0,100)))}catch(e){}
}
function ticketDateLabel(t){
const v=t&&(t.updated_at||t.created_at);
if(!v)return '';
try{const d=new Date(v);if(isNaN(d.getTime()))return String(v);return d.toLocaleString('pt-BR')}catch(e){return String(v)}
}
function ticketNormalizeIncident(v){
let s=String(v==null?'':v).trim();
if(!s)return '';
const n=ticketNorm(s);
if(!n||n==='nao informado'||n==='n/a'||n==='-'||n==='null')return '';
s=s.replace(/^(?:n[\u00ba\u00b0]\s*|n[o.]\.?\s+|n\s+|numero\s+|n\u00famero\s+)?(?:do\s+|de\s+)?(?:incidente|chamado)?\s*[:#-]?\s*/i,'').trim();
s=s.replace(/^(?:n[\u00ba\u00b0]\s*|n[o.]\.?\s+|n\s+|numero\s+|n\u00famero\s+)/i,'').trim();
s=s.replace(/^#+\s*/,'').trim();
return s;
}
function ticketKeyVal(v){
const n=ticketNorm(v);
if(!n||n==='nao informado'||n==='-'||n==='n/a')return '';
return n;
}
function ticketIncidentVal(v){
const n=ticketNormalizeIncident(v);
if(!n)return '';
return ticketKeyVal(n).replace(/^#+/,'').replace(/\s+/g,'');
}
function ticketSerialVal(t){
const d=(t&&t.data&&typeof t.data==='object')?t.data:{};
return ticketKeyVal((t&&t.serial)||d.serie||'');
}
function ticketProtocolVal(t){
const d=(t&&t.data&&typeof t.data==='object')?t.data:{};
return ticketKeyVal(d.protocolo||'');
}
function ticketIncidentOf(t){
const d=(t&&t.data&&typeof t.data==='object')?t.data:{};
return ticketIncidentVal((t&&t.ticket_number)||d.numero_incidente||d.incidente||'');
}
function ticketConflictKeys(t){
const serial=ticketSerialVal(t);
if(!serial)return {serial:'',proto:'',inc:''};
return {serial:serial,proto:ticketProtocolVal(t),inc:ticketIncidentOf(t)};
}
function ticketFindConflict(rec,list,selfKeys){
const r=normalizeTicketRecord(rec);
const k=ticketConflictKeys(r);
if(!k.serial||(!k.proto&&!k.inc))return null;
const self={};
(Array.isArray(selfKeys)?selfKeys:[selfKeys]).concat([r.id,r.drive_id]).forEach(x=>{const s=String(x||'').trim();if(s)self[s]=1;});
for(const x of (list||[])){
const xr=normalizeTicketRecord(x);
if(self[xr.id]||(xr.drive_id&&self[xr.drive_id]))continue;
const xk=ticketConflictKeys(xr);
if(!xk.serial||xk.serial!==k.serial)continue;
if(k.proto&&xk.proto&&k.proto===xk.proto)return {type:'protocolo',label:'protocolo',value:String((r.data&&r.data.protocolo)||'').trim(),ticket:xr};
if(k.inc&&xk.inc&&k.inc===xk.inc)return {type:'incidente',label:'n\u00famero do incidente',value:String(r.ticket_number||(r.data&&r.data.numero_incidente)||'').trim(),ticket:xr};
}
return null;
}
function ticketConflictMessage(conflict,serial){
const c=conflict||{};
const t=c.ticket||{};
const dt=ticketDateLabel(t);
const num=t.ticket_number?(' \u2014 chamado n\u00ba '+t.ticket_number):'';
const what=c.type==='incidente'?('o n\u00famero do incidente **'+esc(c.value)+'**'):('o protocolo **'+esc(c.value)+'**');
const rule=c.type==='incidente'?'s\u00e9rie + n\u00famero do incidente':'s\u00e9rie + protocolo';
return 'J\u00e1 existe chamado para a s\u00e9rie **'+esc(serial)+'** com '+what+': **'+esc(t.title||'Chamado')+'**'+num+(dt?' \u2014 '+esc(dt):'')+'. N\u00e3o \u00e9 permitido ter dois chamados com a mesma combina\u00e7\u00e3o **'+rule+'**. Nada foi alterado; use o chamado existente (alimentar) ou informe outro valor.';
}
function normalizeTicketRecord(t){
const src=t||{};
const now=new Date().toISOString();
const id=String(src.id||src.ticket_id||'').trim()||('tk_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7));
const rawId=String(src.id||'').trim();
const driveId=String(src.drive_id||'').trim()||(rawId.length>20&&!/^tk_/.test(rawId)?rawId:'');
return {
id:id,
drive_id:driveId,
title:String(src.title||'Chamado').trim()||'Chamado',
script:String(src.script||''),
data:(src.data&&typeof src.data==='object')?src.data:{},
serial:String(((src.serial!==undefined&&src.serial!==null)?src.serial:((src.data&&src.data.serie)||''))||'').trim(),
ticket_number:ticketNormalizeIncident(src.ticket_number||(src.data&&(src.data.numero_incidente||src.data.incidente))||''),
created_at:String(src.created_at||now),
updated_at:String(src.updated_at||src.created_at||now)
};
}
function mergeTicketLists(local,remote){
const map={};
const add=arr=>{(arr||[]).forEach(x=>{
const r=normalizeTicketRecord(x);
const key=r.drive_id||r.id;
const prev=map[key];
if(!prev){map[key]=r;return;}
const newer=String(r.updated_at||'')>=String(prev.updated_at||'');
const merged=Object.assign({},prev,r);
if(!r.script&&prev.script)merged.script=prev.script;
if((!r.data||!Object.keys(r.data).length)&&prev.data)merged.data=prev.data;
if(!r.drive_id&&prev.drive_id)merged.drive_id=prev.drive_id;
if(!r.ticket_number&&prev.ticket_number)merged.ticket_number=prev.ticket_number;
merged.id=newer?r.id:prev.id;
merged.updated_at=newer?r.updated_at:prev.updated_at;
map[key]=merged;
})};
add(remote);add(local);
const list=Object.keys(map).map(k=>map[k]).sort((a,b)=>String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||'')));
const kept=[],seenP={},seenI={};
for(const t of list){
const k=ticketConflictKeys(t);
const pk=k.serial&&k.proto?(k.serial+'|'+k.proto):'';
const ik=k.serial&&k.inc?(k.serial+'|'+k.inc):'';
if(pk&&seenP[pk])continue;
if(ik&&seenI[ik])continue;
if(pk)seenP[pk]=1;
if(ik)seenI[ik]=1;
kept.push(t);
}
return kept.slice(0,100);
}
function renderTickets(){
const cnt=$('cntChamados');
if(cnt)cnt.textContent=String((tickets||[]).length);
if(typeof document==='undefined')return;
const box=$('branchChamados');
if(box&&typeof sbranchList==='function'){
const blist=sbranchList(box,true);
if(blist){
if(!tickets.length){
blist.innerHTML='<div class="smeta" style="padding:6px 8px">Nenhum chamado salvo</div>';
}else{
tickets.forEach(t=>{
const row=document.createElement('div');
row.className='sit'+(t.id===curTicketId?' on':'');
row.title=t.title||'';
const sp=document.createElement('span');
sp.textContent=(t.ticket_number?'#'+t.ticket_number+' ':'')+(t.title||'Chamado');
sp.onclick=()=>openChamados(t.id);
const ed=document.createElement('button');
ed.className='sedit';ed.type='button';ed.title='Renomear chamado';ed.innerHTML='&#9998;';
ed.onclick=(ev)=>{ev.stopPropagation();renameTicket(t.id)};
row.appendChild(sp);row.appendChild(ed);
blist.appendChild(row);
});
}
}
}
const list=$('chamadosList');
if(list){
if(!tickets.length){
list.innerHTML='<p class="hint">Nenhum chamado salvo ainda. Pe&ccedil;a no chat, por exemplo: &quot;abrir chamado s&eacute;rie ABC123, CEP 09111-780 n&uacute;mero 249, defeito atolamento de papel&quot;.</p>';
}else{
let h='<div class="twrap" style="margin:0"><table class="trep-tbl"><thead><tr>'
+'<th>Nome</th><th>Data de abertura</th><th>N\u00famero do Incidente</th><th>Problema</th><th>Solu\u00e7\u00e3o</th><th>Protocolo</th><th>S\u00e9rie</th><th>Local</th><th>Data de solu\u00e7\u00e3o</th><th></th>'
+'</tr></thead><tbody>';
tickets.forEach(t=>{
const f=ticketReportFields(t);
const safeId=String(t.id||'').replace(/[^a-zA-Z0-9_-]/g,'');
const sel=t.id===curTicketId?' style="background:var(--bg)"':'';
h+='<tr'+sel+'>'
+'<td><b>'+esc(t.title||'Chamado')+'</b></td>'
+'<td>'+esc(f.aberturaLabel)+'</td>'
+'<td>'+(f.incidente?'<span class="trep-badge">'+esc(f.incidente)+'</span>':'-')+'</td>'
+'<td>'+esc(f.problema||'-')+'</td>'
+'<td>'+esc(f.solucao||'-')+'</td>'
+'<td>'+esc(f.protocolo||'-')+'</td>'
+'<td>'+esc(f.serie||'-')+'</td>'
+'<td>'+esc(f.local||'-')+'</td>'
+'<td>'+esc(f.solucaoDataLabel)+'</td>'
+'<td style="white-space:nowrap">'
+(safeId?'<button class="act" type="button" style="padding:4px 8px;font-size:11px" onclick="copyTicketScript(\''+safeId+'\')">Copiar script</button>':'')
+(safeId?'<button class="act ghost" type="button" style="padding:4px 8px;font-size:11px" onclick="toggleTicketScript(\''+safeId+'\')">Script</button>':'')
+(safeId?'<button class="act ghost" type="button" style="padding:4px 8px;font-size:11px" onclick="renameTicket(\''+safeId+'\')" data-tip="Renomear chamado">&#9998;</button>':'')
+(safeId?'<button class="act ghost danger" type="button" style="padding:4px 8px;font-size:11px" onclick="deleteTicket(\''+safeId+'\')" data-tip="Excluir chamado">&#128465;</button>':'')
+'</td></tr>';
if(safeId){
          h+='<tr id="tkScript_'+safeId+'" style="display:none"><td colspan="10"><pre style="white-space:pre-wrap;font-size:12px;margin:0">'+esc(t.script||'')+'</pre></td></tr>';
}
});
h+='</tbody></table></div><p class="hint" style="margin:8px 0 0">Dados faltantes (protocolo, solu&ccedil;&atilde;o, data de solu&ccedil;&atilde;o, n&uacute;mero do incidente) podem ser inseridos pelo chat: <code>serie XXX inserir protocolo abc</code>.</p>';
list.innerHTML=h;
}
}
}

async function loadTickets(){
tickets=mergeTicketLists(loadLocalTickets(),tickets);
renderTickets();
const acct=$('chamadosAcct');
if(acct)acct.textContent=drv.connected?(drv.account||'conta conectada'):'Google Drive n\u00e3o conectado (salvo localmente)';
if(!drv.connected){ticketsLastSync={ok:false,at:Date.now(),error:'desconectado'};return false;}
try{
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_tickets',client_id:CID})});
const j=await r.json();
if(j&&j.ok&&Array.isArray(j.tickets)){
tickets=mergeTicketLists(tickets,j.tickets);
saveLocalTickets(tickets);
renderTickets();
ticketsLastSync={ok:true,at:Date.now(),error:''};
return true;
}
ticketsLastSync={ok:false,at:Date.now(),error:(j&&j.error)||'resposta inv\u00e1lida'};
}catch(e){ticketsLastSync={ok:false,at:Date.now(),error:String(e)};}
return false;
}
async function saveTicketRecord(rec){
let r=normalizeTicketRecord(rec);
const key=r.drive_id||r.id;
const all=mergeTicketLists(loadLocalTickets(),tickets||[]);
const conflict=ticketFindConflict(r,all,[r.id,r.drive_id]);
if(conflict)return {ok:false,conflict:conflict,ticket:r};
tickets=mergeTicketLists([r],(tickets||[]).filter(x=>(x.drive_id||x.id)!==key));
saveLocalTickets(tickets);
renderTickets();
if(!drv.connected)return {ok:true,drive:false,ticket:r};
try{
const body={action:'save_ticket',client_id:CID,ticket_id:r.drive_id||'',title:r.title,script:r.script,data:r.data,serial:r.serial,ticket_number:r.ticket_number,created_at:r.created_at};
const resp=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const j=await resp.json();
if(j&&j.ok&&j.ticket){
const remote=normalizeTicketRecord(Object.assign({},r,j.ticket,{id:r.id,drive_id:j.ticket.id||r.drive_id,updated_at:j.ticket.updated_at||new Date().toISOString()}));
tickets=mergeTicketLists([remote],(tickets||[]).filter(x=>(x.drive_id||x.id)!==(remote.drive_id||remote.id)&&x.id!==r.id));
saveLocalTickets(tickets);
renderTickets();
return {ok:true,drive:true,ticket:remote};
}
return {ok:true,drive:false,ticket:r,error:(j&&j.error)||'falha ao salvar no Drive'};
}catch(e){return {ok:true,drive:false,ticket:r,error:String(e)}}
}
async function deleteTicket(id){
const key=String(id||'').trim();
if(!key)return false;
const t=(tickets||[]).find(x=>x.id===key||x.drive_id===key);
if(!t)return false;
if(typeof qConfirm==='function'&&!await qConfirm('Excluir este chamado da aba Chamados'+(drv.connected&&t.drive_id?' e mover o arquivo para a lixeira do Google Drive?':''),'Excluir chamado',true))return false;
tickets=(tickets||[]).filter(x=>x.id!==t.id&&x.drive_id!==t.drive_id);
saveLocalTickets(tickets);
if(curTicketId===t.id)curTicketId=null;
renderTickets();
if(drv.connected&&t.drive_id){
try{
const r=await qFetch('/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete_ticket',client_id:CID,ticket_id:t.drive_id})});
const j=await r.json();
if(j&&j.ok&&Array.isArray(j.tickets)){
tickets=mergeTicketLists(tickets,j.tickets);
saveLocalTickets(tickets);
renderTickets();
}
}catch(e){}
}
toast('Chamado removido');
return true;
}
async function renameTicket(id){
const key=String(id||'').trim();
if(!key)return false;
const t=(tickets||[]).find(x=>x.id===key||x.drive_id===key);
if(!t){toast('Chamado n\u00e3o encontrado');return false;}
const cur=String(t.title||'Chamado').trim();
const val=await qPrompt('Novo nome do chamado:',cur,'Salvar',cur);
if(val===null)return false;
const title=String(val).replace(/\s+/g,' ').trim().slice(0,80);
if(!title){toast('Informe um nome para o chamado');return false;}
if(title===cur){toast('Nenhuma altera\u00e7\u00e3o');return true;}
const now=new Date().toISOString();
const rec=normalizeTicketRecord(Object.assign({},t,{title:title,updated_at:now}));
const saved=await saveTicketRecord(rec);
if(saved&&saved.ok===false){
if(saved.conflict){toast('J\u00e1 existe chamado com a mesma s\u00e9rie e protocolo/incidente');return false;}
toast('Erro ao renomear chamado: '+(saved.error||'falha'));return false;
}
const savedRec=(saved&&saved.ticket)||rec;
if(ticketState&&(ticketState.ticketId===t.id||(t.drive_id&&ticketState.driveId===t.drive_id)))ticketState.title=title;
if(curTicketId===t.id)curTicketId=savedRec.id;
if(saved&&saved.drive===false&&saved.error)toast('Chamado renomeado localmente; Drive: '+saved.error);
else toast('Chamado renomeado: '+title);
return true;
}
function copyTicketScript(id){
const key=String(id||'').trim();
const t=(tickets||[]).find(x=>x.id===key||x.drive_id===key);
if(!t||!t.script){toast('Script do chamado n\u00e3o encontrado');return false;}
const done=()=>toast('Script copiado');
try{
if(typeof navigator!=='undefined'&&navigator.clipboard&&navigator.clipboard.writeText){
navigator.clipboard.writeText(t.script).then(done,()=>{toast('N\u00e3o foi poss\u00edvel copiar');});
return true;
}
}catch(e){}
try{
if(typeof document!=='undefined'){
const ta=document.createElement('textarea');
ta.value=t.script;document.body.appendChild(ta);ta.select();document.execCommand('copy');document.body.removeChild(ta);
done();return true;
}
}catch(e){}
toast('N\u00e3o foi poss\u00edvel copiar');
return false;
}
function toggleTicketScript(id){
if(typeof document==='undefined')return;
const key=String(id||'').replace(/[^a-zA-Z0-9_-]/g,'');
const el=document.getElementById('tkScript_'+key);
if(el)el.style.display=(el.style.display==='none'||!el.style.display)?'table-row':'none';
}
function openChamados(id){
if(id)curTicketId=String(id);
const btn=$('navChamados'),box=$('branchChamados');
if(box&&box.classList&&!box.classList.contains('open')){box.classList.add('open');if(btn&&btn.classList)btn.classList.add('exp');}
openPanel('pChamados');
}
function ticketSerialValid(s){
const t=String(s||'').trim();
return !!t&&ticketNorm(t)!=='nao informado';
}
function findTicketsBySerial(serial){
const key=ticketNorm(serial);
if(!key||key==='nao informado')return [];
const all=mergeTicketLists(loadLocalTickets(),tickets||[]);
return all.filter(t=>ticketNorm(t.serial||(t.data&&t.data.serie)||'')===key)
.sort((a,b)=>String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||'')));
}
function ticketSerialChoicePrompt(serial,existing){
const list=existing||[];
const t=list[0]||{};
const num=t.ticket_number?(' (chamado n\u00ba '+esc(t.ticket_number)+')'):'';
const dt=ticketDateLabel(t);
const extra=list.length>1?(' H\u00e1 '+list.length+' chamados para esta s\u00e9rie; vou considerar o mais recente.'):'';
return 'J\u00e1 existe chamado para a s\u00e9rie **'+esc(serial)+'**: **'+esc(t.title||'Chamado')+'**'+num+(dt?' \u2014 '+esc(dt):'')+'.'+extra+'\n\nDeseja **alimentar a sess\u00e3o da s\u00e9rie** (atualizar esse chamado existente) ou **criar um novo chamado** para a s\u00e9rie?\nResponda **alimentar** ou **novo** (ou "cancelar" para sair).';
}
function ticketSerialChoiceAnswer(text){
const fold=ticketFold(text);
if(!fold)return '';
if(/\b(?:novo|nova|criar|crie|outro|outra|separad[oa])\b/.test(fold)||/^(?:nao|n|2|b)$/.test(fold))return 'new';
if(/\b(?:alimentar|alimenta|atualizar|atualiza|sessao|existente|reaproveitar|adicionar)\b/.test(fold)||/^(?:sim|s|1|a)$/.test(fold))return 'feed';
return '';
}
async function checkTicketSerial(serial){
if(!ticketState||ticketState.serialChoice)return null;
const s=String(serial||'').trim();
if(!ticketSerialValid(s))return null;
const skey=ticketNorm(s);
if(ticketState.serialCheckedFor===skey)return null;
ticketState.serialCheckedFor=skey;
let existing=findTicketsBySerial(s);
if(!existing.length&&drv.connected){
try{await loadTickets();}catch(e){}
existing=findTicketsBySerial(s);
}
if(!existing.length)return null;
ticketState.serialChoice={serial:s,existing:existing.slice(0,5)};
return ticketState.serialChoice;
}
async function applyTicketSerialChoice(choice){
if(!ticketState||!ticketState.serialChoice)return false;
const sc=ticketState.serialChoice;
const serial=sc.serial;
const existing=sc.existing||[];
ticketState.serialChoice=null;
ticketState.serialCheckedFor=ticketNorm(serial);
if(choice==='feed'&&existing.length){
const target=existing[0];
ticketState.data=ticketMergeData(target.data||{},ticketState.data,true);
ticketState.ticketId=target.id;
ticketState.driveId=target.drive_id||'';
ticketState.ticketNumber=target.ticket_number||'';
ticketState.createdAt=target.created_at||ticketState.createdAt;
ticketState.title=target.title||ticketTitle(ticketState.data,ticketState.createdAt);
ticketState.updatingExisting=true;
add('bot','Vou alimentar a sess\u00e3o da s\u00e9rie **'+esc(serial)+'** (registro **'+esc(target.title||'Chamado')+'**'+(target.ticket_number?' \u2014 chamado n\u00ba '+esc(target.ticket_number):'')+').');
}else{
ticketState.driveId='';
ticketState.ticketNumber='';
ticketState.updatingExisting=false;
if(!ticketState.ticketId)ticketState.ticketId='tk_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7);
ticketState.title=ticketTitle(ticketState.data,ticketState.createdAt);
add('bot','Vou criar um novo chamado para a s\u00e9rie **'+esc(serial)+'**.');
}
await ticketContinue();
return true;
}
function ticketReportRequest(text){
const raw=String(text||'').trim();
if(!raw)return false;
const fold=ticketFold(raw);
if(/^\/\s*(?:relatorio|relatorios|chamados|tickets)\b/.test(fold))return true;
if(/^\s*relatorio\s*[.!]?\s*$/.test(fold))return true;
if(/^(?:(?:quero|preciso|pode|gostaria\s+de|vou|me)\s+)?(?:consultar|consulta|ver|mostrar|mostra|exibir|exibe|detalhar|detalha|detalhes)\s+(?:(?:o|os|um|do|da|dos|das|meu|minha|meus|minhas)\s+)?(?:chamados?|incidentes?|tickets?)\b/.test(fold))return true;
if(/\brelatorio\b/.test(fold)&&/\b(?:chamados?|tickets?)\b/.test(fold))return true;
if(/\b(?:listar|lista|listagem|exportar|exporte|baixar|baixe|gerar|gere|mostrar|mostre|exibir|exiba|imprimir|imprima|quais|quantos|ver|veja)\b/.test(fold)&&/\bchamados\b/.test(fold))return true;
if(/^\s*(?:gerar|gere|quero|me\s+(?:passe|mande|envie|mostre)|mostrar|mostre|exibir|exiba|baixar|baixe|exportar|exporte|imprimir)\s+(?:o\s+|um\s+)?relatorio(?:\s+(?:de|dos|das)\s+chamados?)?\s*[.!]?\s*$/.test(fold))return true;
if(/^\s*(?:os\s+|meus\s+|minhas\s+)?chamados\s+(?:salvos|abertos|registrados|cadastrados)\s*[.!]?\s*$/.test(fold))return true;
if(/\b(?:meus|minhas)\s+chamados\b/.test(fold))return true;
return false;
}
function ticketReportFilter(text){
const raw=String(text||'');
const fold=ticketFold(raw);
const f={};
const sm=raw.match(/s[e\u00e9]ries?\s*(?:da\s+impressora\s*)?[:#-]?\s*([A-Za-z0-9._-]{3,})/i);
if(sm)f.serial=sm[1].trim();
const inc=raw.match(/\b(?:incidente|chamados?)\s*(?:n[\u00ba\u00b0o.]*|numero|n\u00famero)?\s*[:#-]?\s*(\d{3,})\b/i);
if(inc)f.incidente=inc[1];
if(/\bsem\s+(?:numero|n\s*[\u00ba\u00b0o]\.?)\b/.test(fold))f.number='none';
else if(/\bcom\s+(?:numero|n\s*[\u00ba\u00b0o]\.?)\b/.test(fold))f.number='has';
const dm=fold.match(/\bultimos?\s+(\d{1,3})\s+dias?\b/);
if(dm){f.days=Math.max(1,Math.min(365,parseInt(dm[1],10)));f.periodLabel='\u00daltimos '+f.days+' dias';}
else if(/\bhoje\b/.test(fold)){f.days=1;f.periodLabel='Hoje';}
else if(/\b(?:esta|esse|este|nesta|nesse|neste|no)\s+semana\b/.test(fold)){f.days=7;f.periodLabel='\u00daltimos 7 dias';}
else if(/\b(?:este|esse|neste|nesse|no)\s+mes\b|\bmes\s+atual\b/.test(fold)){f.days=31;f.periodLabel='Este m\u00eas';}
const dep=raw.match(/departamento\s*[:#-]?\s*([^,;.\n]{2,40})/i);
if(dep)f.departamento=dep[1].replace(/^de\s+/i,'').trim();
return f;
}
function ticketReportFilterLabel(f){
const parts=[];
if(f&&f.serial)parts.push('S\u00e9rie: '+f.serial);
if(f&&f.incidente)parts.push('Incidente: '+f.incidente);
if(f&&f.number==='has')parts.push('Com n\u00famero');
if(f&&f.number==='none')parts.push('Sem n\u00famero');
if(f&&f.departamento)parts.push('Departamento: '+f.departamento);
if(f&&f.periodLabel)parts.push(f.periodLabel);
return parts.length?parts.join(' \u00b7 '):'Todos os chamados';
}
function ticketReportBool(v,empty){return typeof v==='boolean'?(v?'Sim':'N\u00e3o'):(empty===undefined?'-':empty);}
function buildTicketReport(list,filter){
const f=filter||{};
const now=Date.now();
let since=0;
if(f.days){
if(f.periodLabel==='Hoje'){const d=new Date();d.setHours(0,0,0,0);since=d.getTime();}
else if(f.periodLabel==='Este m\u00eas'){const d=new Date();d.setDate(1);d.setHours(0,0,0,0);since=d.getTime();}
else since=now-f.days*86400000;
}
const rows=(list||[]).map(normalizeTicketRecord).filter(t=>{
const d=t.data||{};
if(f.serial&&ticketNorm(t.serial||d.serie||'')!==ticketNorm(f.serial))return false;
if(f.incidente&&ticketIncidentVal(t.ticket_number||d.numero_incidente||d.incidente||'')!==ticketIncidentVal(f.incidente))return false;
if(f.number==='has'&&!t.ticket_number)return false;
if(f.number==='none'&&t.ticket_number)return false;
if(f.departamento&&ticketNorm(d.departamento||'').indexOf(ticketNorm(f.departamento))<0)return false;
if(since){const ts=Date.parse(t.updated_at||t.created_at||'');if(!isNaN(ts)&&ts<since)return false;}
return true;
}).sort((a,b)=>String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||'')));
const serialSet={};
rows.forEach(t=>{const k=ticketNorm(t.serial||(t.data&&t.data.serie)||'');if(k&&k!=='nao informado')serialSet[k]=1;});
const sync=(typeof ticketsLastSync!=='undefined'&&ticketsLastSync)?ticketsLastSync:null;
const source=drv.connected?(sync&&sync.ok?('Google Drive ('+(drv.account||'conectada')+') + locais'):('Locais (Google Drive conectado, mas a lista do Drive n\u00e3o foi carregada'+(sync&&sync.error?': '+sync.error:'')+')')):'Locais (Google Drive desconectado)';
const generatedAt=new Date(now).toISOString();
const filterLabel=ticketReportFilterLabel(f);
const summary={total:rows.length,withNumber:rows.filter(t=>!!t.ticket_number).length,withoutNumber:rows.filter(t=>!t.ticket_number).length,serials:Object.keys(serialSet).length,generatedAt:generatedAt,source:source,filter:f,filterLabel:filterLabel};
return {generatedAt:generatedAt,summary:summary,rows:rows,filter:f,filterLabel:filterLabel,source:source};
}
function ticketReportStamp(iso){
const d=iso?new Date(iso):new Date();
const dt=isNaN(d.getTime())?new Date():d;
const p=n=>('0'+n).slice(-2);
return dt.getFullYear()+'-'+p(dt.getMonth()+1)+'-'+p(dt.getDate())+'_'+p(dt.getHours())+p(dt.getMinutes());
}
function ticketReportDate(v,empty){
const s=String(v==null?'':v).trim();
if(!s)return empty===undefined?'-':empty;
const m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
if(m)return m[3]+'/'+m[2]+'/'+m[1];
if(/^\d{2}\/\d{2}\/\d{4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.test(s))return s;
try{const d=new Date(s);if(!isNaN(d.getTime()))return d.toLocaleString('pt-BR');}catch(e){}
return s;
}
const TICKET_REPORT_COLUMNS=['Data de abertura','N\u00famero do Incidente','Problema','Solu\u00e7\u00e3o','Protocolo','S\u00e9rie','Local','Data de solu\u00e7\u00e3o'];
function ticketReportFields(t){
const d=(t&&t.data&&typeof t.data==='object')?t.data:{};
const serial=String((t&&t.serial)||d.serie||'').trim();
const incident=String((t&&t.ticket_number)||ticketNormalizeIncident(d.numero_incidente||d.incidente||'')||'').trim();
const problema=String(d.defeito||d.problema||d.descricao||'').trim();
const solucao=String(d.solucao||d.testes||'').trim();
const protocolo=String(d.protocolo||'').trim();
const local=String(d.local||d.endereco||d.departamento||'').trim();
const abertura=String((t&&t.created_at)||d.data_abertura||'').trim();
const solucaoData=String(d.data_solucao||d.solucao_data||(t&&(t.resolved_at||t.closed_at))||'').trim();
return {
abertura:abertura,
aberturaLabel:ticketReportDate(abertura,'-'),
incidente:incident,
problema:problema,
solucao:solucao,
protocolo:protocolo,
serie:serial,
local:local,
solucaoData:solucaoData,
solucaoDataLabel:ticketReportDate(solucaoData,'-')
};
}
function ticketReportMarkdown(rep){
const s=rep.summary||{};
const lines=[];
lines.push('## Relat\u00f3rio de chamados');
lines.push('**Gerado em:** '+ticketDateLabel({updated_at:rep.generatedAt})+' \u00b7 **Total:** '+s.total+' \u00b7 **Com n\u00famero:** '+s.withNumber+' \u00b7 **Sem n\u00famero:** '+s.withoutNumber+' \u00b7 **S\u00e9ries:** '+s.serials);
lines.push('**Fonte:** '+String(rep.source||'-').replace(/\r?\n/g,' '));
if(rep.filterLabel&&rep.filterLabel!=='Todos os chamados')lines.push('**Filtro:** '+rep.filterLabel);
lines.push('');
if(!rep.rows.length){
lines.push('Nenhum chamado salvo encontrado'+(rep.filterLabel&&rep.filterLabel!=='Todos os chamados'?' para o filtro **'+rep.filterLabel+'**':'')+'.');
return lines.join('\n');
}
lines.push('| '+TICKET_REPORT_COLUMNS.join(' | ')+' |');
lines.push('|---|---|---|---|---|---|---|---|');
rep.rows.forEach(t=>{
const f=ticketReportFields(t);
const cells=[f.aberturaLabel,f.incidente||'-',f.problema||'-',f.solucao||'-',f.protocolo||'-',f.serie||'-',f.local||'-',f.solucaoDataLabel];
lines.push('| '+cells.map(c=>String(c==null?'':c).replace(/\|/g,'/').replace(/\r?\n/g,' ')).join(' | ')+' |');
});
lines.push('');
lines.push('**Arquivos gerados:** CSV, JSON, TXT, HTML e Markdown. Use os bot\u00f5es de download abaixo ou o painel **Relat\u00f3rio de chamados** aberto na tela.');
return lines.join('\n');
}
function ticketReportTxt(rep){
const s=rep.summary||{};
const lines=[];
lines.push('RELAT\u00d3RIO DE CHAMADOS');
lines.push('Gerado em: '+ticketDateLabel({updated_at:rep.generatedAt}));
lines.push('Fonte: '+rep.source);
lines.push('Filtro: '+rep.filterLabel);
lines.push('Total: '+s.total+' | Com n\u00famero: '+s.withNumber+' | Sem n\u00famero: '+s.withoutNumber+' | S\u00e9ries: '+s.serials);
lines.push('============================================================');
if(!rep.rows.length){lines.push('Nenhum chamado encontrado.');return lines.join('\n');}
rep.rows.forEach((t,i)=>{
const f=ticketReportFields(t);
lines.push((i+1)+') Data de abertura: '+f.aberturaLabel);
lines.push('   N\u00famero do Incidente: '+(f.incidente||'-'));
lines.push('   Problema: '+(f.problema||'-'));
lines.push('   Solu\u00e7\u00e3o: '+(f.solucao||'-'));
lines.push('   Protocolo: '+(f.protocolo||'-'));
lines.push('   S\u00e9rie: '+(f.serie||'-'));
lines.push('   Local: '+(f.local||'-'));
lines.push('   Data de solu\u00e7\u00e3o: '+f.solucaoDataLabel);
lines.push('------------------------------------------------------------');
});
return lines.join('\n');
}
function ticketReportHtml(rep){
const s=rep.summary||{};
const rows=rep.rows||[];
let tr='';
rows.forEach(t=>{
const f=ticketReportFields(t);
tr+='<tr><td>'+esc(f.aberturaLabel)+'</td><td>'+esc(f.incidente||'-')+'</td><td>'+esc(f.problema||'-')+'</td><td>'+esc(f.solucao||'-')+'</td><td>'+esc(f.protocolo||'-')+'</td><td>'+esc(f.serie||'-')+'</td><td>'+esc(f.local||'-')+'</td><td>'+esc(f.solucaoDataLabel)+'</td></tr>';
});
if(!tr)tr='<tr><td colspan="8">Nenhum chamado encontrado.</td></tr>';
return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relat\u00f3rio de chamados</title><style>'
+'body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;margin:0;padding:24px;background:#f8fafc;color:#0f172a}'
+'.wrap{max-width:1100px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:20px}'
+'h1{font-size:20px;margin:0 0 6px}.meta{color:#475569;font-size:12px;margin:0 0 14px}'
+'.cards{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px}.card{flex:1;min-width:120px;border:1px solid #e2e8f0;border-radius:10px;padding:10px}.card b{display:block;font-size:20px}.card span{font-size:11px;color:#64748b}'
+'.bar{margin:0 0 12px}button{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer}'
+'table{width:100%;border-collapse:collapse;font-size:12px}th,td{border-bottom:1px solid #e2e8f0;padding:7px 8px;text-align:left;vertical-align:top}th{background:#f1f5f9;font-weight:700}'
+'@media print{body{background:#fff;padding:0}.wrap{border:none;padding:0}.bar{display:none}}'
+'</style></head><body><div class="wrap"><h1>Relat\u00f3rio de chamados</h1>'
+'<p class="meta">Gerado em '+esc(ticketDateLabel({updated_at:rep.generatedAt}))+' \u00b7 Fonte: '+esc(rep.source)+' \u00b7 Filtro: '+esc(rep.filterLabel)+'</p>'
+'<div class="cards"><div class="card"><b>'+s.total+'</b><span>Total</span></div><div class="card"><b>'+s.withNumber+'</b><span>Com n\u00famero</span></div><div class="card"><b>'+s.withoutNumber+'</b><span>Sem n\u00famero</span></div><div class="card"><b>'+s.serials+'</b><span>S\u00e9ries distintas</span></div></div>'
+'<div class="bar"><button type="button" onclick="window.print()">Imprimir / salvar PDF</button></div>'
+'<table><thead><tr><th>Data de abertura</th><th>N\u00famero do Incidente</th><th>Problema</th><th>Solu\u00e7\u00e3o</th><th>Protocolo</th><th>S\u00e9rie</th><th>Local</th><th>Data de solu\u00e7\u00e3o</th></tr></thead><tbody>'+tr+'</tbody></table>'
+'<p class="meta" style="margin-top:14px">Arquivo gerado pelo Intelig\u00eancia CanalQb a partir da aba Chamados.</p>'
+'</div></body></html>';
}
function ticketReportFiles(rep){
const stamp=ticketReportStamp(rep.generatedAt);
const base='relatorio_chamados_'+stamp;
const rows=rep.rows||[];
const headers=TICKET_REPORT_COLUMNS.slice();
const reportRows=rows.map(t=>{
const f=ticketReportFields(t);
return [f.abertura?f.aberturaLabel:'',f.incidente||'',f.problema||'',f.solucao||'',f.protocolo||'',f.serie||'',f.local||'',f.solucaoData?f.solucaoDataLabel:''];
});
const csvRows=[headers].concat(reportRows);
const csv='\uFEFF'+csvRows.map(r=>r.map(c=>'"'+String(c==null?'':c).replace(/"/g,'""')+'"').join(';')).join('\r\n')+'\r\n';
const reportObjects=reportRows.map(r=>({
data_abertura:r[0],numero_incidente:r[1],problema:r[2],solucao:r[3],protocolo:r[4],serie:r[5],local:r[6],data_solucao:r[7]
}));
const json=JSON.stringify({generated_at:rep.generatedAt,source:rep.source,filter:rep.filter||{},filter_label:rep.filterLabel,summary:rep.summary,columns:headers,report_rows:reportObjects,tickets:rows},null,2);
return [
{ext:'csv',label:'CSV',filename:base+'.csv',lang:'csv',mime:'text/csv;charset=utf-8',content:csv},
{ext:'json',label:'JSON',filename:base+'.json',lang:'json',mime:'application/json;charset=utf-8',content:json},
{ext:'txt',label:'TXT',filename:base+'.txt',lang:'texto',mime:'text/plain;charset=utf-8',content:ticketReportTxt(rep)},
{ext:'html',label:'HTML',filename:base+'.html',lang:'html',mime:'text/html;charset=utf-8',content:ticketReportHtml(rep)},
{ext:'md',label:'MD',filename:base+'.md',lang:'markdown',mime:'text/markdown;charset=utf-8',content:ticketReportMarkdown(rep)}
];
}
function ticketReportRowMatches(t,q){
if(!q)return true;
const d=t.data||{};
const f=ticketReportFields(t);
const hay=ticketNorm([t.title,f.aberturaLabel,f.incidente,f.problema,f.solucao,f.protocolo,f.serie,f.local,f.solucaoDataLabel,d.descricao,d.departamento,d.contato,d.tel,d.endereco,d.horario].join(' '));
return q.split(/\s+/).every(w=>hay.indexOf(w)>=0);
}
function renderTicketReportTable(rows){
const box=$('ticketRepTable');if(!box)return;
const rep=lastTicketReport||{rows:rows||[],summary:{},filterLabel:'Todos os chamados',source:'',generatedAt:new Date().toISOString()};
const all=rep.rows||[];
const inp=$('ticketRepFilter');
const q=inp?ticketNorm(inp.value||''):'';
const list=(rows||all).filter(t=>ticketReportRowMatches(t,q));
const meta=$('ticketRepMeta');
if(meta)meta.textContent='Gerado em '+ticketDateLabel({updated_at:rep.generatedAt})+' \u00b7 '+rep.source+' \u00b7 Filtro: '+rep.filterLabel+(q?' \u00b7 Exibindo '+list.length+' de '+all.length:'');
if(!list.length){
box.innerHTML='<p class="hint">'+(all.length?'Nenhum chamado corresponde ao filtro digitado.':'Nenhum chamado salvo encontrado'+(rep.filterLabel&&rep.filterLabel!=='Todos os chamados'?' para o filtro '+esc(rep.filterLabel):'')+'.')+'</p>';
return;
}
let h='<div class="twrap" style="margin:0"><table class="trep-tbl"><thead><tr>'
+'<th>Data de abertura</th><th>N\u00famero do Incidente</th><th>Problema</th><th>Solu\u00e7\u00e3o</th><th>Protocolo</th><th>S\u00e9rie</th><th>Local</th><th>Data de solu\u00e7\u00e3o</th><th></th>'
+'</tr></thead><tbody>';
list.forEach(t=>{
const f=ticketReportFields(t);
const safeId=String(t.id||'').replace(/[^a-zA-Z0-9_-]/g,'');
h+='<tr>'
+'<td>'+esc(f.aberturaLabel)+'</td>'
+'<td>'+(f.incidente?'<span class="trep-badge">'+esc(f.incidente)+'</span>':'-')+'</td>'
+'<td>'+esc(f.problema||'-')+'</td>'
+'<td>'+esc(f.solucao||'-')+'</td>'
+'<td>'+esc(f.protocolo||'-')+'</td>'
+'<td>'+esc(f.serie||'-')+'</td>'
+'<td>'+esc(f.local||'-')+'</td>'
+'<td>'+esc(f.solucaoDataLabel)+'</td>'
+'<td style="white-space:nowrap">'
+(safeId?'<button class="act ghost" type="button" style="padding:4px 8px;font-size:11px" onclick="openChamados(\''+safeId+'\')">Abrir</button>':'')
+(t.script&&safeId?'<button class="act ghost" type="button" style="padding:4px 8px;font-size:11px" onclick="copyTicketScript(\''+safeId+'\')" data-tip="Copiar script">Copiar</button>':'')
+'</td>'
+'</tr>';
});
h+='</tbody></table></div>';
box.innerHTML=h;
}
function filterTicketReportTable(){
if(!lastTicketReport)return;
renderTicketReportTable(lastTicketReport.rows);
}
function renderTicketReport(rep){
lastTicketReport=rep;
const s=rep.summary||{};
const st=$('ticketRepSt');if(st)st.className='st'+(drv.connected&&typeof ticketsLastSync!=='undefined'&&ticketsLastSync&&ticketsLastSync.ok?' ok':'');
const stTxt=$('ticketRepStTxt');if(stTxt)stTxt.textContent='Relat\u00f3rio de chamados \u2014 '+s.total+' chamado(s)';
const title=$('ticketRepTitle');if(title)title.textContent='Relat\u00f3rio de chamados';
const meta=$('ticketRepMeta');if(meta)meta.textContent='Gerado em '+ticketDateLabel({updated_at:rep.generatedAt})+' \u00b7 '+rep.source+' \u00b7 Filtro: '+rep.filterLabel;
const sum=$('ticketRepSummary');
if(sum){
sum.innerHTML=''
+'<div class="trep-card"><b>'+s.total+'</b><span>Total</span></div>'
+'<div class="trep-card"><b>'+s.withNumber+'</b><span>Com n\u00famero</span></div>'
+'<div class="trep-card"><b>'+s.withoutNumber+'</b><span>Sem n\u00famero</span></div>'
+'<div class="trep-card"><b>'+s.serials+'</b><span>S\u00e9ries distintas</span></div>';
}
const inp=$('ticketRepFilter');if(inp)inp.value='';
renderTicketReportTable(rep.rows);
}
function downloadTicketReport(fmt){
const rep=lastTicketReport;
if(!rep){toast('Gere um relat\u00f3rio primeiro');return false;}
const files=ticketReportFiles(rep);
const f=files.find(x=>x.ext===String(fmt||'').toLowerCase());
if(!f){toast('Formato inv\u00e1lido');return false;}
downloadBlob(f.filename,f.content,f.mime);
return true;
}
function addTicketReportMessage(rep){
const md=ticketReportMarkdown(rep);
const d=add('bot',md);
try{
if(d&&typeof d.querySelector==='function'){
const bar=d.querySelector('.mbar');
if(bar&&typeof document!=='undefined'&&document.createElement){
const files=ticketReportFiles(rep);
files.forEach(f=>{
const aid=_arts.length;
_arts.push({filename:f.filename,lang:f.lang,content:f.content,mime:f.mime,kind:'code'});
const b=document.createElement('button');
b.type='button';
b.setAttribute('data-tip','Baixar '+f.filename);
b.innerHTML='&#11015; '+esc(f.label);
b.onclick=()=>dlArt(aid);
bar.appendChild(b);
});
const ob=document.createElement('button');
ob.type='button';
ob.setAttribute('data-tip','Abrir relat\u00f3rio na tela');
ob.innerHTML='&#128202; Relat\u00f3rio';
ob.onclick=()=>openTicketReportPanel();
bar.appendChild(ob);
}
}
}catch(e){}
if(typeof syncToolbar==='function')syncToolbar();
return d;
}
async function openTicketReport(text){
const f=ticketReportFilter(text||'');
await loadTickets();
const rep=buildTicketReport(tickets,f);
renderTicketReport(rep);
openPanel('pChamadosReport');
return rep;
}
function openTicketReportPanel(){
if(!lastTicketReport){openTicketReport();return;}
openPanel('pChamadosReport');
}
async function startTicketReport(text){
if(curSharedProjId)exitSharedProject();
const rep=await openTicketReport(text);
addTicketReportMessage(rep);
toast(rep.rows.length?(rep.rows.length+' chamado(s) no relat\u00f3rio'):'Nenhum chamado encontrado');
return rep;
}
async function finishTicket(userMsg){
if(!ticketState)return;
const st=ticketState;
st.awaitConfirm=false;
st.data=await ticketNormalizeData(st.data,false);
const script=ticketBuildScript(st.data);
const updating=!!st.updatingExisting;
const now=new Date().toISOString();
const title=updating?(st.title||ticketTitle(st.data,st.createdAt||now)):ticketTitle(st.data,st.createdAt||now);
const serial=String(st.data.serie||'').trim();
const serialOk=ticketSerialValid(serial);
const ticketNumber=String(st.ticketNumber||st.data.numero_incidente||'').trim();
if(ticketNumber)st.data.numero_incidente=ticketNumber;
const rec=normalizeTicketRecord({
id:st.ticketId||'',
title:title,
script:script,
data:Object.assign({},st.data),
serial:serialOk?serial:'',
ticket_number:ticketNumber,
created_at:st.createdAt||now,
updated_at:now,
drive_id:st.driveId||''
});
const conflict=ticketFindConflict(rec,mergeTicketLists(loadLocalTickets(),tickets||[]),[st.ticketId,st.driveId,rec.id,rec.drive_id]);
if(conflict){
add('bot',ticketConflictMessage(conflict,serial));
return;
}
const out='Chamado preenchido. Copie o script abaixo:\n\n```text:chamado.txt\n'+script+'\n```';
add('bot',out);
const saved=await saveTicketRecord(rec);
if(saved&&saved.ok===false){
if(saved.conflict){add('bot',ticketConflictMessage(saved.conflict,serial));return;}
add('err','N\u00e3o foi poss\u00edvel salvar o chamado: '+esc(saved.error||'falha desconhecida'));
return;
}
const savedRec=(saved&&saved.ticket)||rec;
const label=updating?'Chamado da s\u00e9rie **'+esc(serial)+'** atualizado':'Chamado salvo';
if(saved&&saved.drive){
add('bot',label+' na aba **Chamados** e no Google Drive da conta **'+esc(drv.account||'conectada')+'** (`CanalQb_AI/chamados/`).');
}else if(drv.connected){
add('bot',label+' na aba **Chamados** deste navegador. N\u00e3o foi poss\u00edvel sincronizar com o Google Drive agora'+(saved&&saved.error?': '+esc(saved.error):'')+'.');
}else{
add('bot',label+' na aba **Chamados** deste navegador (Google Drive desconectado).');
}
if(serialOk){
pushTicketHistory({serial:serial,ticketId:savedRec.id,driveId:savedRec.drive_id||'',title:savedRec.title,data:Object.assign({},st.data),ts:now});
const numMsg=ticketNumber?(' Chamado n\u00ba **'+esc(ticketNumber)+'** mantido no registro.'):' Quando tiver o n\u00famero do chamado, informe (ex.: "chamado 123456") para vincular ao registro da s\u00e9rie e acompanhar.';
const feedHint=' Para completar dados faltantes depois (protocolo, solu\u00e7\u00e3o, data de solu\u00e7\u00e3o, incidente), envie ex.: "serie '+esc(serial)+' inserir protocolo abc".';
add('bot',(updating?'S\u00e9rie **'+esc(serial)+'** atualizada na aba **Chamados**.':'S\u00e9rie **'+esc(serial)+'** registrada na aba **Chamados**.')+numMsg+feedHint);
}
ticketState=null;
}
async function startTicket(initialText,fromModal){
if(!ticketEnabled()){const m='Ative o prompt de abertura de chamado em Configura\u00e7\u00f5es > Personaliza\u00e7\u00e3o.';toast(m);add('err',m);return false;}
if(curSharedProjId)exitSharedProject();
const raw=String(initialText||'');
const rest=raw.replace(/^\s*(?:(?:quero|preciso|vou|pode|gostaria\s+de)\s+)?(?:\/chamado|abrir\s+(?:um\s+)?chamado|novo\s+chamado)\b[:\s-]*/i,'').trim();
const labeled=ticketParseData(rest);
let data=Object.assign({},labeled);
if(rest){
const heur=ticketHeuristicParse(rest);
data=ticketMergeData(data,heur,false);
const feed=ticketFeedParseFields(rest);
if(feed&&feed.fields){
const ff=Object.assign({},feed.fields);
if(ff.numero_incidente){data.numero_incidente=ticketNormalizeIncident(ff.numero_incidente);delete ff.numero_incidente;}
data=ticketMergeData(data,ff,false);
}
if(!data.testes){const td=ticketExtractTestsDone(rest);if(td)data.testes=td;}
const needAI=!Object.keys(labeled).length||(Object.keys(labeled).length<2&&(ticketLooksMultiField(rest)||ticketLooksLikeMultipleValues(rest)));
if(needAI){
const t=add('bot typing','analisando os dados do chamado...');
try{
const ai=await ticketExtractAI(rest,data);
data=ticketApplyAI(data,ai);
}finally{if(t&&t.remove)t.remove();}
}
data=await ticketNormalizeData(data,true);
}
if(!data.contato){const dc=ticketDefaultContact();if(dc)data.contato=dc;}
const ticketNumber=String(data.numero_incidente||'').trim();
const createdAt=new Date().toISOString();
ticketState={data:data,title:ticketTitle(data,createdAt),startedAt:Date.now(),ticketId:'tk_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7),createdAt:createdAt,ticketNumber:ticketNumber,kb:null,kbKey:'',awaitConfirm:false};
const acct=esc(drv.account||'conectada');
const dest=drv.connected?'na aba **Chamados** e no Google Drive da conta **'+acct+'** (`CanalQb_AI/chamados/`)':'na aba **Chamados** (Google Drive desconectado; salvamento local neste navegador)';
const techubInfo='\n\n**Portal Techub:** https://portal.techub.com.br/#/user/login\n- Lexmark e Xerox: escolha **TECNOSET**.\n- Zebra do cliente: escolha **TRSERVICE**.';
const miss=ticketMissing(data);
const filled=TICKET_FIELDS.length-miss.length;
const intro='Vou abrir o chamado e salvar '+dest+'. '+(miss.length?('Identifiquei '+filled+' de '+TICKET_FIELDS.length+' campos. Vou perguntar todas as informa\u00e7\u00f5es que faltam de uma vez.'):'Todos os dados foram fornecidos.')+techubInfo;
const sc=await checkTicketSerial(data.serie);
if(sc){
add('bot',intro);
add('bot',ticketSerialChoicePrompt(sc.serial,sc.existing));
return true;
}
add('bot',intro);
await ticketContinue();
return true;
}
async function ticketAnswer(text){
if(!ticketState)return false;
const t=String(text||'').trim();
if(ticketCommand(t)){ticketState=null;return await startTicket(t);}
if(/^(cancelar|sair|parar|cancel)$/.test(ticketNorm(t))){
ticketState=null;
add('bot','Abertura de chamado cancelada.');
return true;
}
if(ticketState.serialChoice){
const choice=ticketSerialChoiceAnswer(t);
if(!choice){
add('bot','Responda **alimentar** para atualizar o chamado existente da s\u00e9rie ou **novo** para criar um novo chamado (ou "cancelar" para sair).');
return true;
}
return await applyTicketSerialChoice(choice);
}
if(ticketState.awaitConfirm){
const fold=ticketNorm(t);
if(/^(?:confirmar|confirmo|confirmado|confirmamos|sim|s|ok|okay|pode|pode abrir|abrir|abra|gerar|gere|finalizar|finalize|yes|y)$/.test(fold)||/\b(?:confirmar|confirmo|pode abrir|abrir chamado|gerar chamado|finalizar)\b/.test(fold)){
await finishTicket(t);
return true;
}
if(/^(?:nao|n|cancelar|voltar|corrigir|editar)$/.test(fold)){
ticketState.awaitConfirm=false;
add('bot','Certo. Envie a corre\u00e7\u00e3o no formato **Campo: valor** (ex.: `defeito: atolamento de papel`) ou diga **cancelar** para sair.');
return true;
}
const changed=await ticketApplyText(t,true);
if(changed){
ticketState.awaitConfirm=false;
const sc=await checkTicketSerial(ticketState.data.serie);
if(sc){add('bot',ticketSerialChoicePrompt(sc.serial,sc.existing));return true;}
await ticketContinue();
}else{
add('bot','N\u00e3o entendi a corre\u00e7\u00e3o. Envie no formato **Campo: valor** (ex.: `tel: 11 97705-8071`) ou responda **confirmar** para abrir o chamado ou **cancelar** para sair.');
}
return true;
}
const nt=ticketNorm(t);
if(/^(pular|nao informado|n\/a|-)$/.test(nt)){
const miss=ticketMissing(ticketState.data);
const f=miss.find(x=>!x.bool);
if(f){ticketState.data[f.key]='N\u00e3o informado';ticketState.data=await ticketNormalizeData(ticketState.data,true);}
else add('bot','N\u00e3o h\u00e1 campo de texto pendente para pular; responda Sim ou N\u00e3o para os campos pendentes.');
}else if(/^pular tudo$/.test(nt)){
const miss=ticketMissing(ticketState.data);
const txt=miss.filter(x=>!x.bool);
if(txt.length){txt.forEach(f=>{ticketState.data[f.key]='N\u00e3o informado';});ticketState.data=await ticketNormalizeData(ticketState.data,true);}
}else{
const changed=await ticketApplyText(t,false);
if(!changed){
const miss=ticketMissing(ticketState.data);
if(miss.length){
const f=miss[0];
if(f.bool){
const b=ticketStrictBool(t);
if(b!==null){ticketState.data[f.key]=b;ticketState.data=await ticketNormalizeData(ticketState.data,true);}
else{add('bot','Responda **Sim** ou **N\u00e3o** para '+f.label+'.');return true;}
}else if(f.key==='tel'){
add('bot','Informe um telefone v\u00e1lido com DDD (ex.: 11 97705-8071) ou digite **pular**.');
return true;
}
}
}
}
const sc=await checkTicketSerial(ticketState.data.serie);
if(sc){
add('bot',ticketSerialChoicePrompt(sc.serial,sc.existing));
return true;
}
await ticketContinue();
return true;
}
function ticketCommand(text){
return /^\s*(?:\/chamado|abrir\s+(?:um\s+)?chamado|novo\s+chamado)\b/i.test(String(text||''));
}
function ticketLooksLikeRequest(text){
const raw=String(text||'').trim();
if(!raw)return false;
if(ticketCommand(raw))return true;
if(ticketFeedCommand(raw))return false;
if(ticketNumberCommand(raw))return false;
if(/\?\s*$/.test(raw))return false;
const fold=ticketFold(raw);
if(/^(qual|quais|como|onde|quando|quem|por que|porque|o que|me (?:passe|informe|diga|envie)|preciso (?:do|de|saber)|quero (?:saber|o|a)|link|portal)\b/.test(fold))return false;
const quick=techubQuickReply(raw);
const h=ticketHeuristicParse(raw);
const keys=Object.keys(h);
if(!keys.length)return false;
if(quick&&keys.length<2)return false;
const strong=['serie','endereco','defeito','backup','testes','contato','tel','departamento','horario','integracao','presencial'];
const strongCount=keys.filter(k=>strong.indexOf(k)>=0).length;
if(strongCount>=3)return true;
if(strongCount>=2){
const onlySerieDefeito=strongCount===2&&keys.indexOf('serie')>=0&&keys.indexOf('defeito')>=0;
if(!onlySerieDefeito)return true;
if(/\b(?:impressora|atolamento|atolando|papel|erro|codigo|backup|cep|endereco|rua|av|testes|chamado|contato|tel|departamento|horario|presencial|integracao|nao liga|nao imprime|sem energia|toner|cartucho)\b/.test(fold))return true;
}
if(/\bchamado\b/.test(fold)&&(keys.length>=2||/\b(?:abrir|abre|novo|nova|abertura|preciso|quero|vou|pode|gostaria|solicitar|solicito)\b/.test(fold)))return true;
if(keys.indexOf('serie')>=0&&/\b(?:impressora|atolamento|atolando|papel|sem energia|nao liga|nao imprime|erro|codigo|backup|testes|endereco|cep)\b/.test(fold))return true;
if(keys.indexOf('defeito')>=0&&/\b(?:impressora|atolamento|atolando|papel|sem energia|nao liga|nao imprime|erro|codigo|backup|testes|endereco|cep)\b/.test(fold))return true;
if(keys.indexOf('endereco')>=0&&/\b(?:impressora|atolamento|papel|defeito|serie|backup|testes|cep|chamado)\b/.test(fold))return true;
if(keys.indexOf('backup')>=0&&/\b(?:impressora|atolamento|papel|defeito|serie|testes|cep|endereco|chamado)\b/.test(fold))return true;
if(keys.indexOf('testes')>=0&&/\b(?:impressora|atolamento|papel|defeito|serie|backup|cep|endereco|chamado)\b/.test(fold))return true;
if(keys.indexOf('contato')>=0&&/\b(?:impressora|defeito|serie|tel|telefone|cep|endereco|chamado)\b/.test(fold))return true;
if(keys.indexOf('tel')>=0&&/\b(?:impressora|defeito|serie|contato|cep|endereco|chamado)\b/.test(fold))return true;
if(keys.indexOf('departamento')>=0&&/\b(?:impressora|defeito|serie|cep|endereco|backup|chamado)\b/.test(fold))return true;
if(keys.indexOf('horario')>=0&&/\b(?:impressora|defeito|serie|cep|endereco|chamado)\b/.test(fold))return true;
return false;
}
function ticketNumberCommand(text){
const raw=String(text||'').trim();
if(!raw)return null;
const t=ticketNorm(raw);
let m=t.match(/(?:(?:n[\u00ba\u00b0o.]*|numero)\s+(?:do\s+)?)?chamado\s*(?:(?:n[\u00ba\u00b0o.]*|numero)\s*)?[:#-]?\s*(\d{3,})/);
if(!m)m=raw.match(/^#(\d{3,})$/);
return m?m[1]:null;
}
function ticketSerialFromText(text){
const m=String(text||'').match(/s[e\u00e9]ries?\s*(?:da\s+impressora)?\s*[:#-]?\s*([A-Za-z0-9._-]{3,})/i);
return m?m[1].trim():'';
}
function ticketFoldMap(raw){
const s=String(raw||'');
let out='',map=[];
for(let i=0;i<s.length;i++){
const f=s.charAt(i).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
for(let j=0;j<f.length;j++){out+=f.charAt(j);map.push(i);}
}
map.push(s.length);
return {fold:out,map:map};
}
function ticketFeedFieldRegex(){
if(!ticketFeedReSrc)ticketFeedReSrc='\\b(?:'+TICKET_FEED_DEFS.map(d=>'('+d.re+')').join('|')+')(?![a-z0-9])';
return new RegExp(ticketFeedReSrc,'g');
}
function ticketFeedParseFields(raw){
const fm=ticketFoldMap(raw);
const fold=fm.fold,map=fm.map;
const re=ticketFeedFieldRegex();
const hits=[];
let m;
while((m=re.exec(fold))){
if(!m[0]){re.lastIndex++;continue;}
let key='';
for(let i=0;i<TICKET_FEED_DEFS.length;i++){if(m[i+1]!==undefined){key=TICKET_FEED_DEFS[i].key;break;}}
if(!key)continue;
const start=m.index,end=start+m[0].length;
hits.push({key:key,rawStart:map[start],rawEnd:map[end]});
}
const fields={},empty=[];
for(let i=0;i<hits.length;i++){
const h=hits[i];
const next=hits[i+1];
const rawEnd=next?next.rawStart:String(raw||'').length;
let val=String(raw||'').slice(h.rawEnd,rawEnd);
val=val.replace(/^[\s,;:=#-]+/,'').replace(/[\s,;.]+$/,'').replace(/\s+(?:e|com|mais)$/i,'').trim();
if(h.key==='numero_incidente'){
const inc=ticketNormalizeIncident(val);
if(!inc||!/\d/.test(inc)){continue;}
fields.numero_incidente=inc;
continue;
}
if(!val){empty.push(h.key);continue;}
if(h.key==='backup'||h.key==='integracao'||h.key==='presencial'){
const b=ticketBool(val);
if(b===null){empty.push(h.key);continue;}
fields[h.key]=b;
continue;
}
if(h.key==='defeito'||h.key==='descricao'||h.key==='testes'||h.key==='solucao')val=ticketFixAccents(ticketSentenceCase(val));
else if(h.key==='contato'||h.key==='departamento')val=ticketTitleCase(ticketFixAccents(val));
fields[h.key]=val;
}
return {fields:fields,empty:empty};
}
function ticketFeedCommand(text){
const raw=String(text||'').trim();
if(!raw)return null;
const sm=raw.match(/s[e\u00e9]ries?\s*(?:da\s+impressora\s*)?[:#-]?\s*([A-Za-z0-9._-]{3,})/i);
if(!sm)return null;
const serial=sm[1].trim();
if(!ticketSerialValid(serial))return null;
const restText=(raw.slice(0,sm.index)+' '+raw.slice(sm.index+sm[0].length)).trim();
const hasVerb=TICKET_FEED_VERB_RE.test(ticketFold(restText));
const parsed=ticketFeedParseFields(restText);
const keys=Object.keys(parsed.fields);
const optKeys=['protocolo','solucao','data_solucao','local','numero_incidente'];
const onlyOpt=keys.length>0&&keys.every(k=>optKeys.indexOf(k)>=0);
if(!hasVerb&&!onlyOpt)return null;
if(!hasVerb&&keys.length===1&&keys[0]==='numero_incidente'&&ticketNumberCommand(raw))return null;
return {serial:serial,fields:parsed.fields,empty:parsed.empty,hasVerb:hasVerb};
}
async function applyTicketFeed(text){
const cmd=ticketFeedCommand(text);
if(!cmd)return false;
const serial=cmd.serial;
const fields=cmd.fields||{};
const keys=Object.keys(fields);
if(!keys.length){
const empty=(cmd.empty||[]).map(k=>{
const f=TICKET_OPT_FIELDS.concat(TICKET_FIELDS).find(x=>x.key===k);
return f?f.label:k;
});
const hint='Informe o campo e o valor que deseja inserir no \u00faltimo chamado da s\u00e9rie **'+esc(serial)+'**, ex.: `serie '+esc(serial)+' inserir protocolo abc`'+(empty.length?' (campo sem valor: '+esc(empty.join(', '))+')':'')+'.';
add('bot',hint);
return true;
}
let list=findTicketsBySerial(serial);
if(!list.length&&drv.connected){
try{await loadTickets();}catch(e){}
list=findTicketsBySerial(serial);
}
if(!list.length){
add('bot','N\u00e3o encontrei chamado salvo para a s\u00e9rie **'+esc(serial)+'** para inserir os dados. Abra o chamado primeiro (ex.: "abrir chamado s\u00e9rie '+esc(serial)+' ...") ou confira a s\u00e9rie.');
return true;
}
const target=list[0];
const now=new Date().toISOString();
const beforeData=target.data||{};
const newData=Object.assign({},beforeData);
let newTicketNumber=target.ticket_number||beforeData.numero_incidente||'';
const rawFields=Object.assign({},fields);
const hasIncident=Object.prototype.hasOwnProperty.call(rawFields,'numero_incidente');
if(hasIncident){
newTicketNumber=ticketNormalizeIncident(rawFields.numero_incidente);
newData.numero_incidente=newTicketNumber;
delete rawFields.numero_incidente;
}
const normFields=await ticketNormalizeData(rawFields,false);
Object.keys(normFields).forEach(k=>{
const v=normFields[k];
if(v===undefined||v===null)return;
if(typeof v==='string'&&!v.trim())return;
newData[k]=v;
});
if(newData.serie===undefined||!String(newData.serie||'').trim())newData.serie=serial;
const script=ticketBuildScript(newData);
const rec=normalizeTicketRecord({
id:target.id,
drive_id:target.drive_id||'',
title:target.title||ticketTitle(newData,target.created_at||now),
script:script,
data:newData,
serial:target.serial||serial,
ticket_number:newTicketNumber,
created_at:target.created_at||now,
updated_at:now
});
const all=mergeTicketLists(loadLocalTickets(),tickets||[]);
const conflict=ticketFindConflict(rec,all,[target.id,target.drive_id]);
if(conflict){
add('bot',ticketConflictMessage(conflict,serial));
return true;
}
const labelFor=k=>{
const allF=TICKET_FIELDS.concat(TICKET_OPT_FIELDS);
const f=allF.find(x=>x.key===k);
return f?f.label:(k==='numero_incidente'?'N\u00famero do Incidente':k);
};
const changes=[];
Object.keys(normFields).forEach(k=>{
const after=normFields[k];
const before=beforeData[k];
const emptyBefore=before===undefined||before===null||String(before).trim()===''||ticketNorm(before)==='nao informado';
const same=!emptyBefore&&ticketNorm(before)===ticketNorm(after);
changes.push({key:k,label:labelFor(k),before:before,after:after,kind:same?'same':(emptyBefore?'filled':'updated')});
});
if(hasIncident){
const before=target.ticket_number||beforeData.numero_incidente||'';
const emptyBefore=!String(before).trim();
const same=!emptyBefore&&ticketNormalizeIncident(before)===newTicketNumber;
changes.push({key:'numero_incidente',label:'N\u00famero do Incidente',before:before,after:newTicketNumber,kind:same?'same':(emptyBefore?'filled':'updated')});
}
const effective=changes.filter(c=>c.kind!=='same');
if(!effective.length){
add('bot','O \u00faltimo chamado da s\u00e9rie **'+esc(serial)+'** j\u00e1 estava com esses dados: '+changes.map(c=>'**'+esc(c.label)+':** '+esc(c.after)).join(' \u00b7 ')+'. Nada foi alterado.');
return true;
}
const saved=await saveTicketRecord(rec);
if(saved&&saved.ok===false){
if(saved.conflict){add('bot',ticketConflictMessage(saved.conflict,serial));return true;}
add('err','N\u00e3o foi poss\u00edvel salvar o chamado: '+esc(saved.error||'falha desconhecida'));
return true;
}
const savedRec=(saved&&saved.ticket)||rec;
const lines=effective.map(c=>{
const aft=ticketDisplayValue(c.key,c.after);
const bef=ticketDisplayValue(c.key,c.before);
if(c.kind==='filled')return '- '+c.label+': '+aft+' (preenchido)';
return '- '+c.label+': '+aft+' (atualizado; antes: '+bef+')';
});
const dt=ticketDateLabel(savedRec);
const num=savedRec.ticket_number?(' \u2014 chamado n\u00ba **'+esc(savedRec.ticket_number)+'**'):'';
add('bot','\u00daltimo chamado da s\u00e9rie **'+esc(serial)+'** atualizado (**'+esc(savedRec.title||'Chamado')+'**'+num+(dt?' \u2014 '+esc(dt):'')+'):\n'+lines.join('\n'));
if(saved&&saved.drive){
add('bot','Altera\u00e7\u00f5es salvas na aba **Chamados** e no Google Drive da conta **'+esc(drv.account||'conectada')+'** (`CanalQb_AI/chamados/`).');
}else if(drv.connected){
add('bot','Altera\u00e7\u00f5es salvas na aba **Chamados** deste navegador. N\u00e3o foi poss\u00edvel sincronizar com o Google Drive agora'+(saved&&saved.error?': '+esc(saved.error):'')+'.');
}else{
add('bot','Altera\u00e7\u00f5es salvas na aba **Chamados** deste navegador (Google Drive desconectado).');
}
pushTicketHistory({serial:serial,ticketId:savedRec.id,driveId:savedRec.drive_id||'',title:savedRec.title,data:Object.assign({},newData),ts:now});
openChamados(savedRec.id);
toast('Chamado da s\u00e9rie '+serial+' atualizado');
return true;
}
function loadTicketHistory(){
try{const r=localStorage.getItem('qb_ticket_history');const a=r?JSON.parse(r):[];return Array.isArray(a)?a:[]}catch(e){return []}
}
function saveTicketHistory(a){
try{localStorage.setItem('qb_ticket_history',JSON.stringify((a||[]).slice(0,20)))}catch(e){}
}
function pushTicketHistory(entry){
if(!entry||!entry.serial)return;
const a=loadTicketHistory().filter(x=>!(String(x.serial||'').toUpperCase()===String(entry.serial||'').toUpperCase()&&(x.ticketId||x.sessionId||'')===(entry.ticketId||entry.sessionId||'')));
a.unshift(entry);saveTicketHistory(a);
}
function loadTicketLinks(){
try{const r=localStorage.getItem('qb_ticket_links');const o=r?JSON.parse(r):{};return o&&typeof o==='object'?o:{}}catch(e){return {}}
}
function saveTicketLink(num,serial,ticketId,title){
try{
const o=loadTicketLinks();
o[String(num)]={serial:serial,ticketId:ticketId,title:title,ts:new Date().toISOString()};
const keys=Object.keys(o);
if(keys.length>50){keys.sort().slice(0,keys.length-50).forEach(k=>delete o[k]);}
localStorage.setItem('qb_ticket_links',JSON.stringify(o));
}catch(e){}
}
function buildSerialRecord(num,serial,entry){
const d=(entry&&entry.data)||{};
const lines=['**Chamado n\u00ba '+num+' \u2014 S\u00e9rie '+serial+'**'];
if(d.contato)lines.push('- Contato: '+d.contato);
if(d.tel)lines.push('- Tel.: '+d.tel);
if(d.defeito)lines.push('- Defeito: '+d.defeito);
if(d.descricao)lines.push('- Descri\u00e7\u00e3o: '+d.descricao);
if(d.departamento)lines.push('- Departamento: '+d.departamento);
if(entry&&entry.title)lines.push('- Registro: '+entry.title);
lines.push('- Registrado em: '+new Date().toISOString());
return lines.join('\n');
}
async function finishTicketLink(num,serial,entry){
const s=String(serial||'').trim();
if(!s){toast('S\u00e9rie inv\u00e1lida');return false;}
const hist=loadTicketHistory();
const e=entry||{};
const tid=String(e.ticketId||e.sessionId||'').trim();
const all=mergeTicketLists(loadLocalTickets(),tickets||[]);
const serialKey=ticketKeyVal(s);
const numKey=ticketIncidentVal(num);
let same=null;
if(serialKey&&numKey){
same=all.find(x=>ticketSerialVal(x)===serialKey&&ticketIncidentOf(x)===numKey)||null;
}
if(same){
saveTicketLink(num,s,same.id,same.title);
add('bot','Chamado n\u00ba **'+num+'** j\u00e1 estava vinculado \u00e0 s\u00e9rie **'+esc(s)+'** (**'+esc(same.title||'Chamado')+'**). Nada foi alterado.');
openChamados(same.id);
toast('Chamado n\u00ba '+num+' j\u00e1 vinculado \u00e0 s\u00e9rie '+s);
return true;
}
let target=null;
if(tid){
target=all.find(x=>x.id===tid||x.drive_id===tid)||null;
}
if(!target){
target=all.find(x=>ticketSerialVal(x)===serialKey&&!ticketIncidentOf(x))||all.find(x=>ticketSerialVal(x)===serialKey)||null;
}
const now=new Date().toISOString();
let rec;
if(target){
rec=normalizeTicketRecord(Object.assign({},target,{
ticket_number:num,
serial:target.serial||s,
data:Object.assign({},target.data||{},e.data||{}),
updated_at:now
}));
}else{
const title=ticketTitle({serie:s},now);
rec=normalizeTicketRecord({
title:title,
script:buildSerialRecord(num,s,e),
data:Object.assign({},e.data||{},{serie:s}),
serial:s,
ticket_number:num,
created_at:now,
updated_at:now
});
}
const conflict=ticketFindConflict(rec,all,[target&&target.id,target&&target.drive_id,rec.id,rec.drive_id]);
if(conflict){
add('bot',ticketConflictMessage(conflict,s));
return true;
}
const saved=await saveTicketRecord(rec);
if(saved&&saved.ok===false){
if(saved.conflict){add('bot',ticketConflictMessage(saved.conflict,s));return true;}
add('err','N\u00e3o foi poss\u00edvel salvar o chamado: '+esc(saved.error||'falha desconhecida'));
return true;
}
const savedRec=(saved&&saved.ticket)||rec;
saveTicketLink(num,s,savedRec.id,savedRec.title);
if(e&&(e.serial||e.ticketId||e.sessionId)){
e.ticketNumber=num;e.ticketId=savedRec.id;e.driveId=savedRec.drive_id||'';
pushTicketHistory(e);
}else{
const existing=hist.find(x=>String(x.serial||'').toUpperCase()===s.toUpperCase());
if(existing){existing.ticketNumber=num;existing.ticketId=savedRec.id;existing.driveId=savedRec.drive_id||'';pushTicketHistory(existing);}
}
add('bot','Chamado n\u00ba **'+num+'** vinculado \u00e0 s\u00e9rie **'+esc(s)+'**. Registro atualizado na aba **Chamados**: **'+esc(savedRec.title)+'**.');
openChamados(savedRec.id);
toast('Chamado n\u00ba '+num+' vinculado \u00e0 s\u00e9rie '+s+' \u2014 registro aberto na aba Chamados');
return true;
}
async function linkTicketNumber(text){
const num=ticketNumberCommand(text);
if(!num)return false;
if(curSharedProjId)exitSharedProject();
const serialIn=ticketSerialFromText(text);
const hist=loadTicketHistory();
let entry=null;
if(serialIn){
entry=hist.find(x=>String(x.serial||'').toUpperCase()===serialIn.toUpperCase())||null;
if(!entry)entry={serial:serialIn,ticketId:'',data:{},ts:new Date().toISOString()};
}else if(hist.length){
entry=hist[0];
}
if(!entry){
ticketLinkPending={number:num};
add('bot','Informe a s\u00e9rie do equipamento para vincular ao chamado n\u00ba '+num+'.');
return true;
}
return await finishTicketLink(num,entry.serial,entry);
}
async function ticketLinkAnswer(text){
if(!ticketLinkPending)return false;
const t=String(text||'').trim();
if(/^(cancelar|sair|parar|cancel)$/.test(ticketNorm(t))){
ticketLinkPending=null;
add('bot','V\u00ednculo de chamado cancelado.');
return true;
}
const serial=ticketSerialFromText(t)||t.split(/\s+/)[0].replace(/[:;,.]+$/,'');
const num=ticketLinkPending.number;
ticketLinkPending=null;
if(!serial){add('bot','S\u00e9rie inv\u00e1lida. Informe a s\u00e9rie do equipamento.');ticketLinkPending={number:num};return true;}
return await finishTicketLink(num,serial,{serial:serial,ticketId:'',data:{},ts:new Date().toISOString()});
}
function cleanPortalTarget(s){
let t=ticketNorm(s||'').trim();
let prev='';
while(t&&t!==prev){
prev=t;
t=t.replace(/^(?:o|a|os|as|do|da|dos|das|de|no|na|em|para|pra|portal|portais|sistema|servidor)\s+/,'').trim();
}
return t;
}
function portalRefInText(low){
if(/\b(?:portal|portais|almaq|nextcloud|webdav)\b/.test(low))return true;
if(typeof portals!=='undefined'&&Array.isArray(portals)){
for(const p of portals){
const n=ticketNorm(p.name||'');const s=String(p.slug||'').toLowerCase();
if((n&&low.includes(n))||(s&&low.includes(s)))return true;
}
}
return false;
}
function splitPortalAndPath(rest){
const raw=String(rest||'').trim();
const low=ticketNorm(raw);
if(typeof portals!=='undefined'&&Array.isArray(portals)){
for(const p of portals){
const names=[ticketNorm(p.name||''),String(p.slug||'').toLowerCase()].filter(Boolean);
for(const n of names){
const escN=n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const re=new RegExp('^(?:(?:o|a|do|da|de|no|na)\\s+)?(?:(?:portal|portais)\\s+)?'+escN+'(?:\\s+|$)');
const m=low.match(re);
if(m)return {target:n,path:raw.slice(m[0].length).trim()};
}
}
}
const cleaned=raw.replace(/^(?:(?:o|a|do|da|de|no|na)\s+)?(?:(?:portal|portais)\s+)?/i,'').trim();
const sp=cleaned.search(/\s/);
return {target:sp<0?cleaned:cleaned.slice(0,sp),path:sp<0?'':cleaned.slice(sp+1).trim()};
}
function portalOrigSlice(raw,fm,start,end){
const n=raw.length;
const s=fm.map[Math.max(0,Math.min(start,fm.map.length-1))];
const e=fm.map[Math.max(0,Math.min(end,fm.map.length-1))];
return raw.slice(Math.min(s,n),Math.min(e,n));
}
function portalCommand(text){
const raw=String(text||'').trim();
if(!raw)return null;
const fm=ticketFoldMap(raw);
const fold=fm.fold;
if(!fold)return null;
let m=raw.match(/^\/porta(?:l|is)(?:\s+(.*))?$/i);
if(m){
const rest=(m[1]||'').trim();
if(!rest)return {action:'list'};
const parts=rest.split(/\s+/);
const verb=ticketNorm(parts[0]||'');
const after=rest.replace(/^\S+\s*/,'').trim();
if(/^(listar|liste|lista|arquivos|pastas|pasta|diretorio|diretorios|ls|dav|webdav)$/.test(verb)){
let after2=after;
if(/^(listar|liste|lista|mostrar|mostre|mostra|ver|veja)$/.test(verb)){
const m2=after2.match(/^(?:os\s+|as\s+)?(?:arquivos|pastas|pasta|diretorio|diretorios|documentos|conteudo)\s+(.*)$/i);
if(m2)after2=m2[1].trim();
}
const sp=splitPortalAndPath(after2);
return {action:'list_files',target:sp.target,path:sp.path};
}
if(/^(testar|teste|testa|status|ping)$/.test(verb))return {action:'test',target:cleanPortalTarget(after)};
if(/^(pagina|fetch|abrir-pagina)$/.test(verb)){
const sp=splitPortalAndPath(after);
return {action:'fetch',target:sp.target,path:sp.path};
}
if(/^(abrir|abra|acessar|acesse|entrar|entre|open)$/.test(verb))return {action:'open',target:cleanPortalTarget(after)};
return {action:'open',target:cleanPortalTarget(rest)};
}
if(/\bchamados?\b/.test(fold))return null;
if(/(?:portal\.techub\.com\.br|webmail|claramail|reembolso|portalmeurh|cloudtotvs|beta-portal|sistema de ponto|ponto eletronico|marcacao de ponto)/.test(fold))return null;
const hasRef=portalRefInText(fold);
if(!hasRef)return null;
const bare=fold.replace(/^(?:portal|portais)\s+/,'').trim();
if(/^(?:almaq|nextcloud|webdav)$/.test(bare))return {action:'open',target:bare};
if(typeof portals!=='undefined'&&Array.isArray(portals)){
const found=portals.find(p=>ticketNorm(p.name||'')===fold||String(p.slug||'').toLowerCase()===fold||ticketNorm(p.name||'')===bare||String(p.slug||'').toLowerCase()===bare);
if(found)return {action:'open',target:found.slug||found.name};
}
m=fold.match(/^(?:listar|liste|lista|mostrar|mostre|mostra|ver|veja)\s+(?:os\s+|as\s+)?(?:arquivos|pastas|pasta|diretorio|diretorios|documentos|conteudo)\s+(?:do\s+|de\s+|da\s+|no\s+|na\s+)?(.+)$/);
if(m){
const capStart=m.index+m[0].length-m[1].length;
const orig=portalOrigSlice(raw,fm,capStart,m.index+m[0].length);
const sp=splitPortalAndPath(orig);
return {action:'list_files',target:sp.target,path:sp.path};
}
if(/\bo que (?:tem|ha|existe)\b/.test(fold)&&hasRef){
const tail=raw.match(/(?:^|\s)(?:no|na|do|da|em|de)\s+(.+)$/i);
const sp=splitPortalAndPath(tail?tail[1]:raw);
return {action:'list_files',target:sp.target||cleanPortalTarget(raw),path:sp.path};
}
m=fold.match(/^(?:testar|teste|testa|status|ping)\s+(?:do\s+|de\s+|da\s+|no\s+|na\s+)?(.+)$/);
if(m)return {action:'test',target:cleanPortalTarget(m[1])};
m=fold.match(/^(?:acessar|acesse|abrir|abra|abre|entrar|entre|conectar|conecte|open)\s+(.+)$/);
if(m)return {action:'open',target:cleanPortalTarget(m[1])};
m=fold.match(/^porta(?:l|is)\s+(.+)$/);
if(m)return {action:'open',target:cleanPortalTarget(m[1])};
return null;
}
async function runPortalCommand(text){
const cmd=portalCommand(text);
if(!cmd)return;
if(!portals.length){
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list',client_id:CID})});
const j=await safeJson(r);
if(j.ok&&Array.isArray(j.portals)){portals=j.portals;portalsMeta={ok:true,error:'',has_key:j.has_key!==false};}
else portalsMeta={ok:false,error:j.error||'falha ao consultar portais',has_key:j.has_key!==false};
}catch(e){portalsMeta={ok:false,error:'Falha ao consultar /api/portals: '+e,has_key:true};}
}
if(cmd.action==='list'){
if(!portals.length){
if(portalsMeta.error)add('bot','Nao foi possivel consultar os portais: '+portalsMeta.error);
else add('bot','Nenhum portal cadastrado ainda. O administrador pode cadastrar em **Configuracoes > Portais / Credenciais**.');
return;
}
const lines=portals.map(p=>'- **'+p.name+'** (`'+(p.slug||'')+'`) - '+p.url+' - login: '+(p.username||'-')+' - senha: '+(p.has_password?(p.password_hint||'********'):'nao cadastrada'));
add('bot','**Portais cadastrados** (senhas criptografadas no banco, nunca exibidas):\n'+lines.join('\n')+'\n\nPara usar: `acessar <nome>`, `listar arquivos <nome>` ou `testar <nome>`.');
return;
}
let target=cleanPortalTarget(cmd.target||'');
if(target==='portal'||target==='portais')target='';
let p=null;
if(target){
p=portals.find(x=>String(x.id||'').toLowerCase()===target||String(x.slug||'').toLowerCase()===target||ticketNorm(x.name||'')===target)||portals.find(x=>ticketNorm(x.name||'').includes(target)||String(x.slug||'').toLowerCase().includes(target));
}else if(portals.length===1){
p=portals[0];
}
if(!p){
if(!portals.length&&portalsMeta.error){add('bot','Nao foi possivel consultar os portais: '+portalsMeta.error);return}
if(!target&&portals.length>1){add('bot','Informe qual portal deseja usar: '+portals.map(x=>x.name+' (`'+x.slug+'`)').join(', ')+'.');return}
const avail=portals.map(x=>x.name+' ('+x.slug+')').join(', ')||'nenhum';
add('bot','Portal "'+(cmd.target||'')+'" nao encontrado. Portais cadastrados: '+avail+'.');
return;
}
if(cmd.action==='open'){
add('bot','Abrindo portal **'+p.name+'**: '+p.url+'\n- Login: '+(p.username||'-')+'\n- Senha: protegida no banco (nao exibida). Use `testar '+p.slug+'` para validar a conexao.');
try{window.open(p.url,'_blank','noopener')}catch(e){}
return;
}
if(cmd.action==='test'){
const ty=add('bot typing','testando portal '+p.name+'...');
let j=null;
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'test',client_id:CID,id:p.id})});
j=await safeJson(r);
}catch(e){j={ok:false,error:'Falha ao consultar /api/portals: '+e};}
finally{if(ty&&ty.remove)ty.remove();}
if(j&&j.ok){
const lines=['**Teste do portal '+p.name+'**','- Acesso: OK (HTTP '+j.status+')'];
if(j.title)lines.push('- Titulo: '+j.title);
if(j.kind==='nextcloud'&&j.user)lines.push('- Usuario: '+(j.user.displayname||j.user.id)+(j.user.email?' <'+j.user.email+'>':''));
if(j.kind==='nextcloud')lines.push('- WebDAV: '+(j.dav_ok?('OK ('+(j.files_count||0)+' item(ns) na raiz)'):'indisponivel'));
if(j.authenticated===false)lines.push('- Atencao: a pagina abriu mas parece ser tela de login.');
lines.push('- Senha: protegida no banco (nao exibida).');
add('bot',lines.join('\n'));
}else{
add('bot','**Teste do portal '+p.name+'**\n- Falha: '+((j&&j.error)||'erro desconhecido')+((j&&j.tls_error)?'\n- Dica: o administrador pode marcar "Permitir certificado TLS autoassinado" em Configuracoes > Portais / Credenciais.':''));
}
return;
}
if(cmd.action==='list_files'){
const ty=add('bot typing','listando arquivos de '+p.name+'...');
let j=null;
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list_files',client_id:CID,id:p.id,path:cmd.path||''})});
j=await safeJson(r);
}catch(e){j={ok:false,error:'Falha ao consultar /api/portals: '+e};}
finally{if(ty&&ty.remove)ty.remove();}
if(j&&j.ok){
const entries=j.entries||[];
const lines=entries.map(e=>'- '+(e.is_dir?'[Pasta] ':'[Arquivo] ')+e.name+(e.is_dir?'':' ('+portalFmtSize(e.size)+')'));
const head='**Arquivos do portal '+p.name+'**'+(cmd.path?' / '+cmd.path:'')+' ('+(j.total||0)+' item(ns)'+(j.truncated?', exibindo '+entries.length:'')+')';
add('bot',head+'\n'+(lines.length?lines.join('\n'):'- pasta vazia'));
}else{
add('bot','**Arquivos do portal '+p.name+'**\n- Falha: '+((j&&j.error)||'erro desconhecido'));
}
return;
}
if(cmd.action==='fetch'){
const ty=add('bot typing','consultando pagina do portal '+p.name+'...');
let j=null;
try{
const r=await qFetch('/api/portals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'fetch',client_id:CID,id:p.id,path:cmd.path||''})});
j=await safeJson(r);
}catch(e){j={ok:false,error:'Falha ao consultar /api/portals: '+e};}
finally{if(ty&&ty.remove)ty.remove();}
if(j&&j.ok){
const lines=['**Pagina do portal '+p.name+'**','- URL: '+(j.final_url||p.url),'- HTTP: '+j.status];
if(j.title)lines.push('- Titulo: '+j.title);
if(j.snippet)lines.push('- Trecho: '+String(j.snippet).slice(0,600));
lines.push('- Senha: protegida no banco (nao exibida).');
add('bot',lines.join('\n'));
}else{
add('bot','**Pagina do portal '+p.name+'**\n- Falha: '+((j&&j.error)||'erro desconhecido'));
}
}
}
function techubQuickReply(text){
const raw=String(text||'').trim();
const low=ticketNorm(raw);
if(!low)return null;
const hasTechub=/\btechub\b/.test(low);
if(/(webmail|claramail|e\s*-?\s*mail|correio)/.test(low)&&(hasTechub||/webmail|claramail/.test(low))){
return 'Link de acesso ao e-mail da Techub: https://webmail.claramail.com.br/';
}
if(/(sistema de ponto|ponto eletronico|marcacao de ponto|ponto)/.test(low)&&(hasTechub||/sistema de ponto|portalmeurh|cloudtotvs/.test(low))){
return 'Sistema de ponto da Techub: https://tecnosetinformatica144050.rm.cloudtotvs.com.br/FrameHTML/web/app/RH/PortalMeuRH/#/login';
}
if(/reembolso/.test(low)&&(hasTechub||/solicitar reembolso|pedir reembolso|link.*reembolso/.test(low))){
return 'Link para solicitar reembolso da Techub: https://beta-portal.techub.com.br/select-company';
}
if((/(link|portal|endereco|site|url)/.test(low)&&/chamado/.test(low))||/portal.*techub/.test(low)||/(preciso|quero|vou|como|onde|abrir).*chamado/.test(low)||/chamado.*(techub|impressora|lexmark|xerox|zebra)/.test(low)){
return 'Portal de chamados da Techub: https://portal.techub.com.br/#/user/login\n- Impressoras atendidas: Lexmark, Xerox e Zebra.\n- Para Lexmark e Xerox, escolha **TECNOSET**.\n- Para impressoras Zebra do cliente, escolha **TRSERVICE**.';
}
if(/chamado/.test(low)&&/(lexmark|xerox|zebra|tecnoset|trservice)/.test(low)){
return 'Portal de chamados da Techub: https://portal.techub.com.br/#/user/login\n- Para Lexmark e Xerox, escolha **TECNOSET**.\n- Para impressoras Zebra do cliente, escolha **TRSERVICE**.';
}
if(/(lexmark|xerox|zebra).*(tecnoset|trservice)|(tecnoset|trservice).*(lexmark|xerox|zebra)/.test(low)){
return 'Para chamados de impressora na Techub: https://portal.techub.com.br/#/user/login\n- Lexmark e Xerox: escolha **TECNOSET**.\n- Impressoras Zebra do cliente: escolha **TRSERVICE**.';
}
const up=raw.toUpperCase();
const codes=[];
if(/\bBRXSP18\b/.test(up))codes.push('BRXSP18');
if(/\bBRSP33\b/.test(up))codes.push('BRSP33');
if(/\bBRSP31\b/.test(up))codes.push('BRSP31');
if(/\bBRSP38\b/.test(up))codes.push('BRSP38');
if(codes.length){
const lines=[];
if(codes.includes('BRXSP18'))lines.push('**BRXSP18** \u2014 unidade log\u00edstica Cross Docking (XD) do Mercado Livre em Santo Andr\u00e9 (SP), voltada a acelerar entregas na Grande S\u00e3o Paulo (incluindo Same Day e Next Day).\nEndere\u00e7o: Av. Ant\u00f4nio Cardoso, 319, Bang\u00fa, Santo Andr\u00e9 - SP, CEP 09280-570.');
if(codes.includes('BRSP33')||codes.includes('BRSP31'))lines.push('**BRSP33 / BRSP31** \u2014 Centro de Distribui\u00e7\u00e3o (CD) do Mercado Livre em S\u00e3o Bernardo do Campo (SP).\nEndere\u00e7o: Rua Capivari, 200 \u2013 Bairro Batistini, S\u00e3o Bernardo do Campo - SP, CEP 09843-200.');
if(codes.includes('BRSP38'))lines.push('**BRSP38** \u2014 Centro de Distribui\u00e7\u00e3o (CD) do Mercado Livre em S\u00e3o Bernardo do Campo (SP).\nEndere\u00e7o: R. Maria Loprete, 20 - Batistini, S\u00e3o Bernardo do Campo - SP, CEP 09850-550.');
return lines.join('\n\n');
}
return null;
}
const KB_DEFAULT_URL='http://192.168.0.2:8772';
let kbState={ok:null,at:0,error:''};
function kbUrl(){
try{
if(typeof prefs!=='undefined'&&prefs&&prefs.kb_url)return String(prefs.kb_url).replace(/\/+$/,'');
if(typeof localStorage!=='undefined'){const v=localStorage.getItem('qb_kb_url');if(v)return String(v).replace(/\/+$/,'');}
}catch(e){}
return KB_DEFAULT_URL;
}
function kbImageUrl(url){
const u=String(url||'').trim();
if(!u)return '';
if(/^https?:\/\//i.test(u))return u;
if(u.indexOf('/images/')===0){
const file=u.slice('/images/'.length);
if(typeof location!=='undefined'&&location.protocol==='https:')return '/api/knowledge/image?file='+encodeURIComponent(file)+'&kb_url='+encodeURIComponent(kbUrl());
return kbUrl()+u;
}
return u;
}
async function kbFetchTimed(fetcher,url,opt,ms){
let ctrl=null,timer=null;
const o=Object.assign({},opt||{});
try{
if(typeof AbortController==='function'){ctrl=new AbortController();o.signal=ctrl.signal;timer=setTimeout(function(){try{ctrl.abort()}catch(e){}},ms||9000);}
return await fetcher(url,o);
}finally{if(timer)clearTimeout(timer);}
}
async function knowledgeRequest(path,body,timeoutMs){
if(typeof window==='undefined')return null;
const ms=timeoutMs||9000;
const method=body?'POST':'GET';
let proxyErr='';
try{
const pf=(typeof qFetch==='function')?qFetch:fetch;
const r=await kbFetchTimed(pf,'/api/knowledge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kb_url:kbUrl(),path:path,method:method,body:body||{}})},ms);
if(r&&r.ok){
const j=await r.json();
if(j&&j.ok){kbState={ok:true,at:Date.now(),error:''};return (j.data&&typeof j.data==='object'&&j.data.ok)?j.data:j;}
proxyErr=(j&&j.error)||'';
}else if(r){proxyErr='HTTP '+r.status;}
}catch(e){proxyErr=String(e&&e.message?e.message:e);}
try{
const opt={method:method,headers:{'Content-Type':'application/json'}};
if(method==='POST')opt.body=JSON.stringify(body||{});
const r=await kbFetchTimed(fetch,kbUrl()+path,opt,ms);
if(r&&r.ok){
const j=await r.json();
if(j&&j.ok){kbState={ok:true,at:Date.now(),error:''};return (j.data&&typeof j.data==='object'&&j.data.ok)?j.data:j;}
const err=(j&&j.error)||'resposta invalida da base de manuais';
kbState={ok:false,at:Date.now(),error:err};
return j||{ok:false,error:err};
}
const err='HTTP '+(r?r.status:'sem resposta')+(proxyErr?' (proxy: '+proxyErr+')':'');
kbState={ok:false,at:Date.now(),error:err};
return {ok:false,error:err};
}catch(e){
const err=String(e&&e.message?e.message:e)+(proxyErr?' (proxy: '+proxyErr+')':'');
kbState={ok:false,at:Date.now(),error:err};
return {ok:false,error:err};
}
}
async function knowledgeSearch(query,opts){
const q=String(query||'').trim();
if(!q)return {ok:false,error:'Consulta vazia'};
const o=Object.assign({},opts||{});
const ms=o.timeout_ms||12000;delete o.timeout_ms;
const body=Object.assign({query:q,top_k:6},o);
return await knowledgeRequest('/search',body,ms);
}
function knowledgeCommand(text){
const raw=String(text||'').trim();
if(!raw)return null;
let m=raw.match(/^\s*\/(?:manual|manuais|kb|conhecimento|diagnostico|diagn\u00f3stico|assistente|ajuda\s+tecnica|ajuda\s+t\u00e9cnica|buscar\s+manual|consultar\s+manual)\b[\s:,-]*(.*)$/i);
if(!m)m=raw.match(/^\s*(?:consultar|consulta|buscar|busque|pesquisar|pesquise|procurar|procure|ver|mostrar|mostre)\s+(?:nos\s+|no\s+|na\s+|o\s+|os\s+|um\s+)?(?:manuais|manual|base\s+de\s+manuais|conhecimento|kb)\b[\s:,-]*(.*)$/i);
if(!m)m=raw.match(/^\s*(?:manual|manuais)\s*[:#-]\s*(.+)$/i);
if(!m)m=raw.match(/^\s*(?:qual|quais|o\s+que\s+diz|me\s+(?:diga|passe|informe|mostre))\s+(?:o\s+|os\s+)?(?:manual|manuais)\b[\s:,-]*(.*)$/i);
if(!m)m=raw.match(/^\s*(?:procedimento|procedimentos|diagnostico|diagn\u00f3stico|part\s*number|partnumber|codigo\s+da\s+peca|c\u00f3digo\s+da\s+pe\u00e7a|pecas?|pe\u00e7as?|imagem\s+do\s+manual|imagens\s+do\s+manual)\b[\s:,-]*(.*)$/i);
if(!m)return null;
let q=String(m[1]||'').trim().replace(/^(?:para|de|do|da|dos|das|sobre|no|na)\s+/i,'');
return {query:q,raw:raw};
}
function knowledgeFormat(res,query,opts){
const o=opts||{};
const q=String(query||(res&&res.query)||'').trim();
if(!res||res.ok===false){
const err=(res&&res.error)?String(res.error):'sem resposta do servi\u00e7o de manuais';
return '**Base de manuais indispon\u00edvel** \u2014 n\u00e3o consegui consultar o Knowledge Agent agora ('+err+').\n\nVerifique se o servi\u00e7o est\u00e1 rodando (`ferramentas/iniciar-knowledge-agent.bat`) e se a **Base de manuais (Knowledge API)** est\u00e1 configurada em Configura\u00e7\u00f5es > Personaliza\u00e7\u00e3o (padr\u00e3o `'+KB_DEFAULT_URL+'`). Em p\u00e1ginas HTTPS, o proxy `/api/knowledge` do ESP32 (FW 0.8.10+) precisa estar ativo.';
}
const lines=[];
if(o.compact)lines.push('**Assistente t\u00e9cnico (manuais locais)** \u2014 '+q);
else lines.push('**Consulta t\u00e9cnica nos manuais** \u2014 '+q);
const eq=res.equipment||{};
if(eq.manufacturer||eq.model)lines.push('**Equipamento identificado:** '+[eq.manufacturer,eq.model].filter(Boolean).join(' '));
const clean=s=>String(s||'').replace(/\s+/g,' ').replace(/`/g,"'").trim();
const cut=(s,n)=>{s=clean(s);return s.length>n?s.slice(0,n-1)+'...':s;};
const procs=Array.isArray(res.procedures)?res.procedures:[];
if(procs.length){
lines.push('','**Procedimentos e trechos encontrados**');
procs.slice(0,o.compact?3:5).forEach((p,i)=>{
const src=[p.document,p.page?('p. '+p.page):''].filter(Boolean).join(', ');
lines.push((i+1)+'. **'+clean(p.name||'Procedimento')+'**'+(src?' ('+src+')':'')+': '+cut(p.description,o.compact?180:260));
});
}
const parts=Array.isArray(res.parts)?res.parts:[];
if(parts.length){
lines.push('','**Pe\u00e7as e Part Numbers encontrados**');
const seen={};
let n=0;
parts.forEach(p=>{
const pn=clean(p.part_number||'');
const name=clean(p.name||p.original_name||'Pe\u00e7a');
const key=(pn||'')+'|'+name;
if(seen[key]||n>=(o.compact?4:6))return;
seen[key]=1;n++;
const src=[p.document,p.page?('p. '+p.page):''].filter(Boolean).join(', ');
lines.push('- **'+name+'**'+(pn?' \u2014 Part Number: `'+pn+'`':'')+(src?' ('+src+')':''));
});
}
const imgs=Array.isArray(res.images)?res.images:[];
if(imgs.length){
lines.push('','**Imagens dos manuais**');
imgs.slice(0,o.compact?2:3).forEach(im=>{
const u=kbImageUrl(im.url);
if(!u)return;
const cap=[im.caption,im.document,im.page?('p. '+im.page):''].filter(Boolean).join(' - ')||'Imagem do manual';
lines.push('!['+clean(cap).replace(/[\[\]()]/g,' ')+']('+u+')');
});
}
const srcs=Array.isArray(res.sources)?res.sources:[];
if(srcs.length){
lines.push('','**Fontes**');
const seen={};
srcs.slice(0,o.compact?3:5).forEach(s=>{
const key=[s.document,s.page,s.section].join('|');
if(seen[key])return;seen[key]=1;
lines.push('- '+clean(s.document||'Documento')+(s.page?', p. '+s.page:'')+(s.section?' \u2014 '+cut(s.section,90):'')+(s.source_url?' ('+s.source_url+')':''));
});
}
if(!procs.length&&!parts.length&&!imgs.length){
lines.push('','Nenhum trecho relevante encontrado nos manuais indexados para essa consulta. Tente informar modelo, c\u00f3digo de erro ou nome da pe\u00e7a.');
}
if(o.compact){
lines.push('','Esses testes s\u00e3o **recomenda\u00e7\u00f5es dos manuais** e n\u00e3o s\u00e3o registrados como realizados at\u00e9 voc\u00ea confirmar (ex.: "j\u00e1 fiz ...").');
}else{
lines.push('','**Observa\u00e7\u00e3o:** os testes acima s\u00e3o recomenda\u00e7\u00f5es baseadas nos manuais e **n\u00e3o** s\u00e3o registrados automaticamente como realizados. Para registrar testes j\u00e1 feitos, informe no chamado (ex.: "j\u00e1 fiz ...") ou use `serie XXX inserir testes ...`.');
}
return lines.join('\n');
}
async function runKnowledgeCommand(text){
const cmd=knowledgeCommand(text);
const q=cmd&&cmd.query?cmd.query:'';
if(!q){
add('bot','**Consulta t\u00e9cnica nos manuais**\nUse, por exemplo:\n- `/manual Lexmark M3350 atolamento de papel 23.04`\n- `consultar manual Zebra ZT411 erro de m\u00eddia`\n- `part number fusor Lexmark MS631`\n- `procedimento para atolamento de papel MB2236`');
return;
}
const ty=add('bot typing','consultando os manuais...');
let res=null;
try{res=await knowledgeSearch(q,{top_k:6});}finally{if(ty&&ty.remove)ty.remove();}
add('bot',knowledgeFormat(res,q));
if(res&&res.ok)toast('Consulta t\u00e9cnica conclu\u00edda');else toast('Base de manuais indispon\u00edvel');
}
function foldSearchText(s){
return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}
function cleanSearchQuery(text){
let s=String(text||'').replace(/\s+/g,' ').trim();
if(!s)return '';
const strip=x=>x.replace(/^[\s"'`]+|[\s"'`?!.,;:]+$/g,'');
s=strip(s);
const pre=[
/^(?:por\s+favor[, ]*)?(?:ol[\u00e1a][, ]*)?/i,
/^(?:eu\s+)?(?:quero|queria|gostaria\s+de|preciso|precisava|necessito)\s+(?:de\s+)?(?:saber\s+)?(?:sobre\s+|a\s+respeito\s+de\s+|acerca\s+de\s+)?/i,
/^(?:voc[\u00ea]|vc)\s+(?:pode|poderia|consegue)?\s*(?:me\s+)?(?:dizer|informar|explicar|falar|ajudar\s+a\s+entender)\s+(?:sobre\s+)?/i,
/^(?:me\s+)?(?:diga|diz|explique|explica|informe|informa|mostre|mostra|fale\s+sobre|fala\s+sobre|conte\s+sobre|conta\s+sobre)\s+(?:sobre\s+)?/i,
/^(?:qual|quais|o\s+que|que)\s+(?:[\u00e9e]|eh|s[\u00e3a]o|significa|quer\s+dizer)\s+(?:o\s+|a\s+|os\s+|as\s+)?/i,
/^(?:como\s+)?(?:resolver|solucionar|corrigir|arrumar|consertar|tratar)\s+(?:o\s+|a\s+|os\s+|as\s+)?/i,
/^(?:como\s+)?(?:funciona|funcionam)\s+(?:o\s+|a\s+|os\s+|as\s+)?/i,
/^(?:como\s+)?(?:fazer|faz)\s+(?:para\s+|pra\s+)?/i,
/^(?:o\s+que\s+fazer\s+(?:com|sobre|para\s+resolver)\s+)/i,
/^(?:sobre|a\s+respeito\s+de|acerca\s+de)\s+/i,
/^(?:o|a|os|as)\s+/i
];
for(let i=0;i<6;i++){
let changed=false;
for(const re of pre){
const n=strip(s.replace(re,''));
if(n!==s&&n.length>=2){s=n;changed=true;}
}
if(!changed)break;
}
s=strip(s).replace(/\s+/g,' ').trim();
if(!s)return String(text||'').replace(/\s+/g,' ').trim().slice(0,160);
return s.slice(0,160);
}
function extractErrorCodes(text){
const out=[];
const re=/\b(\d{2,3}[.-]\d{2})\b/g;
let m;
while((m=re.exec(String(text||'')))!==null){
const c=m[1].replace('-','.');
if(out.indexOf(c)<0)out.push(c);
if(out.length>=4)break;
}
return out;
}
function isSmallTalk(text){
const f=foldSearchText(text).replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
if(!f)return true;
return /^(?:(?:oi+|ola|opa|eai|e ai|bom dia|boa tarde|boa noite)(?:\s+tudo\s+bem)?|tudo\s+bem|como\s+vai|obrigad[oa]|valeu|ok|okay|certo|entendi|blz|beleza|tchau|ate\s+mais|sim|nao)$/.test(f);
}
function decodeHtmlEntities(s){
return String(s||'')
.replace(/&#x([0-9a-f]+);/gi,(m,h)=>{try{return String.fromCharCode(parseInt(h,16))}catch(e){return m}})
.replace(/&#(\d+);/g,(m,d)=>{try{return String.fromCharCode(parseInt(d,10))}catch(e){return m}})
.replace(/&nbsp;/gi,' ')
.replace(/&amp;/gi,'&')
.replace(/&lt;/gi,'<')
.replace(/&gt;/gi,'>')
.replace(/&quot;/gi,'"')
.replace(/&#39;|&apos;/gi,"'");
}
function htmlToPlain(s){
let t=String(s||'');
t=t.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi,' ');
t=t.replace(/<[^>]+>/g,' ');
t=decodeHtmlEntities(t);
return t.replace(/\s+/g,' ').trim();
}
function canalqbParseFeed(data,maxResults){
const lim=Math.max(1,Math.min(10,Number(maxResults)||4));
if(!data||typeof data!=='object'||!data.feed)return {ok:false,error:'resposta invalida do feed do CanalQb',items:[],total:0};
const feed=data.feed;
const total=Number((feed.openSearch$totalResults&&feed.openSearch$totalResults.$t)||0)||0;
let raw=feed.entry||[];
if(!Array.isArray(raw))raw=raw?[raw]:[];
const items=[];
for(const e of raw){
if(items.length>=lim)break;
if(!e||typeof e!=='object')continue;
const title=htmlToPlain((e.title&&e.title.$t)||'');
let link='';
const links=Array.isArray(e.link)?e.link:[];
for(const l of links){if(l&&l.rel==='alternate'&&l.href){link=String(l.href);break;}}
if(!link&&e.id&&e.id.$t)link=String(e.id.$t);
const body=htmlToPlain((e.content&&e.content.$t)||(e.summary&&e.summary.$t)||'');
const published=String((e.published&&e.published.$t)||'');
const snippet=body.length>220?body.slice(0,219)+'...':body;
if(title||link)items.push({title:title||'Post do CanalQb',link:link,published:published,snippet:snippet,plain:foldSearchText(title+' '+body)});
}
return {ok:true,items:items,total:total};
}
let _cqbSeq=0;
function canalqbSearch(query,maxResults,timeoutMs){
return new Promise(resolve=>{
if(typeof document==='undefined'||typeof window==='undefined'){resolve({ok:false,error:'ambiente sem navegador'});return;}
const q=String(query||'').trim();
if(!q){resolve({ok:false,error:'Consulta vazia'});return;}
const lim=Math.max(1,Math.min(10,Number(maxResults)||4));
const ms=Number(timeoutMs)||5000;
const cb='__cqbSearch_'+(++_cqbSeq)+'_'+Date.now();
let done=false,timer=null,script=null;
const finish=res=>{
if(done)return;done=true;
if(timer)clearTimeout(timer);
try{delete window[cb]}catch(e){try{window[cb]=undefined}catch(e2){}}
if(script&&script.parentNode)script.parentNode.removeChild(script);
resolve(res);
};
window[cb]=function(data){
let out;
try{out=canalqbParseFeed(data,lim);}catch(e){out={ok:false,error:String(e&&e.message?e.message:e),items:[],total:0};}
finish(out);
};
timer=setTimeout(()=>finish({ok:false,error:'timeout ao consultar o CanalQb'}),ms);
try{
script=document.createElement('script');
script.async=true;
script.src='https://www.canalqb.com.br/feeds/posts/default?q='+encodeURIComponent(q)+'&alt=json-in-script&max-results='+lim+'&callback='+encodeURIComponent(cb);
script.onerror=function(){finish({ok:false,error:'falha ao carregar a busca do CanalQb'});};
(document.head||document.documentElement||document.body).appendChild(script);
}catch(e){finish({ok:false,error:String(e&&e.message?e.message:e)});}
});
}
function canalqbFormatContext(query,res){
const q=String(query||'').trim();
const searchUrl='https://www.canalqb.com.br/search?q='+encodeURIComponent(q);
if(!res||res.ok===false){
const err=(res&&res.error)?String(res.error):'sem resposta da busca do CanalQb';
return {
ok:false,count:0,
summary:'indispon\u00edvel ('+err+')',
context:'\n\nContexto da busca interna CanalQb ('+searchUrl+'): INDISPON\u00cdVEL ('+err+'). N\u00e3o afirme que consultou o CanalQb nem invente artigos ou links; avise o usu\u00e1rio que a busca no CanalQb n\u00e3o p\u00f4de ser conclu\u00edda.'
};
}
const items=Array.isArray(res.items)?res.items:[];
const stop={'a':1,'o':1,'e':1,'de':1,'da':1,'do':1,'das':1,'dos':1,'em':1,'na':1,'no':1,'nas':1,'nos':1,'para':1,'por':1,'com':1,'sem':1,'sobre':1,'que':1,'qual':1,'quais':1,'como':1,'onde':1,'quando':1,'porque':1,'uma':1,'um':1,'uns':1,'umas':1,'os':1,'as':1,'ao':1,'aos':1,'se':1,'me':1,'meu':1,'minha':1,'seu':1,'sua':1,'the':1,'and':1,'for':1,'with':1,'this':1,'that':1,'is':1,'are':1};
const generic={'erro':1,'erros':1,'problema':1,'problemas':1,'defeito':1,'falha':1,'ajuda':1,'socorro':1,'duvida':1,'duvidas':1,'pergunta':1,'manual':1,'manuais':1,'codigo':1,'codigos':1,'impressora':1,'impressoras':1,'resolver':1,'solucionar':1,'corrigir':1,'fazer':1,'funciona':1,'funcionando':1,'guia':1,'dica':1,'dicas':1,'tutorial':1,'passo':1,'passos':1,'significa':1};
const tokens=[];
foldSearchText(q).replace(/[^a-z0-9.\s-]/g,' ').split(/\s+/).forEach(t=>{
t=t.replace(/^[.-]+|[.-]+$/g,'');
if(!t||t.length<2||stop[t])return;
if(tokens.indexOf(t)<0)tokens.push(t);
});
const strong=tokens.filter(t=>!generic[t]);
const checkTerms=strong.length?strong:tokens;
const relevant=[];
items.forEach(it=>{
const hay=it.plain||foldSearchText((it.title||'')+' '+(it.snippet||''));
let hit=false;
for(const t of checkTerms){
if(t.indexOf('.')>=0||t.indexOf('-')>=0){
const parts=t.split(/[.-]+/).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
const re=new RegExp(parts.join('[.-]'),'i');
if(re.test(hay)){hit=true;break;}
}else if(hay.indexOf(t)>=0){hit=true;break;}
}
if(hit)relevant.push(it);
});
if(!items.length||!relevant.length){
const detail=items.length?('a busca retornou '+items.length+' item(ns), mas nenhum relacionado a "'+q+'".'):('nenhum artigo encontrado para "'+q+'".');
return {
ok:true,count:0,
summary:'sem resultado relevante',
context:'\n\nContexto da busca interna CanalQb ('+searchUrl+'): NENHUM RESULTADO RELEVANTE \u2014 '+detail+' Informe ao usu\u00e1rio que a busca interna do CanalQb n\u00e3o trouxe resultado relevante e n\u00e3o invente artigos ou links. S\u00f3 use conhecimento geral depois de deixar claro que o CanalQb n\u00e3o retornou resultado relevante.'
};
}
const lines=['\n\nContexto da busca interna CanalQb ('+searchUrl+'; resultados do feed de busca do CanalQb; use como evid\u00eancia prim\u00e1ria e cite o link quando usar):'];
relevant.slice(0,4).forEach(it=>{
const dt=String(it.published||'').slice(0,10);
lines.push('- ['+(it.title||'Post do CanalQb')+']('+(it.link||searchUrl)+')'+(dt?' ('+dt+')':'')+(it.snippet?': '+String(it.snippet).replace(/\s+/g,' ').slice(0,220):''));
});
return {
ok:true,count:relevant.length,
summary:'ok ('+relevant.length+' resultado(s) relevante(s))',
context:lines.join('\n').slice(0,2000)
};
}
async function canalqbSearchContext(text){
if(typeof window==='undefined')return {context:'',summary:'n\u00e3o executado',ok:null,count:0};
const raw=String(text||'').trim();
if(!raw||raw.length<2||isSmallTalk(raw))return {context:'',summary:'n\u00e3o se aplica',ok:null,count:0};
const q=cleanSearchQuery(raw)||raw.slice(0,160);
let res=null;
try{res=await canalqbSearch(q,4,5000);}catch(e){res={ok:false,error:String(e&&e.message?e.message:e)};}
return canalqbFormatContext(q,res);
}
function knowledgeFormatContext(raw,query,res){
const q=String(query||(res&&res.query)||'').trim();
const clean=s=>String(s||'').replace(/\s+/g,' ').replace(/[`|]/g,' ').trim();
const cut=(s,n)=>{s=clean(s);return s.length>n?s.slice(0,n-1)+'...':s;};
if(!res||res.ok===false){
const err=(res&&res.error)?String(res.error):'sem resposta do servi\u00e7o de manuais';
return {
ok:false,count:0,
summary:'indispon\u00edvel ('+err+')',
context:'\n\nContexto dos manuais locais (consulta "'+q+'"): INDISPON\u00cdVEL ('+err+'). N\u00e3o afirme que consultou os manuais nem invente procedimentos, c\u00f3digos ou part numbers; avise o usu\u00e1rio que a base de manuais n\u00e3o p\u00f4de ser consultada.'
};
}
const eq=res.equipment||{};
const eqTxt=[eq.manufacturer,eq.model].filter(Boolean).map(clean).join(' ');
const chunks=Array.isArray(res.chunks)?res.chunks:[];
const procs=Array.isArray(res.procedures)?res.procedures:[];
const parts=Array.isArray(res.parts)?res.parts:[];
const srcs=Array.isArray(res.sources)?res.sources:[];
const codes=extractErrorCodes(raw);
const codeRes=codes.map(code=>new RegExp('(?:^|[^0-9a-z])'+code.replace('.','[.-]')+'(?![0-9a-z])','i'));
const hasCode=s=>{if(!codes.length)return true;const f=foldSearchText(s);return codeRes.some(re=>re.test(f));};
const seenChunk={};
const seenChunkPage={};
const chunkLines=[];
chunks.forEach(c=>{
if(chunkLines.length>=4)return;
if(!hasCode([c.document,c.section,c.snippet,c.text,c.error_codes].join(' ')))return;
const doc=clean(c.document||c.rel_path||'manual');
const pg=c.page?('p. '+c.page):'';
const sec=clean(c.section||'');
const key=doc+'|'+pg+'|'+sec;
if(seenChunk[key])return;seenChunk[key]=1;
seenChunkPage[doc+'|'+pg]=1;
const txt=cut(c.snippet||c.text||'',240);
if(!txt)return;
chunkLines.push('- ['+doc+(pg?', '+pg:'')+(sec?' \u2014 '+cut(sec,70):'')+'] '+txt);
});
const procLines=[];
const seenProc={};
procs.forEach(p=>{
if(procLines.length>=3)return;
if(!hasCode([p.name,p.description].join(' ')))return;
const doc=clean(p.document||'manual');
const pg=p.page?('p. '+p.page):'';
const key=doc+'|'+pg;
if(seenChunkPage[key]||seenProc[key])return;seenProc[key]=1;
const desc=cut(p.description||'',200);
if(!desc)return;
procLines.push('- **'+clean(p.name||'Procedimento')+'** ('+doc+(pg?', '+pg:'')+'): '+desc);
});
const partLines=[];
const seenPart={};
parts.forEach(p=>{
if(partLines.length>=4)return;
if(!hasCode([p.name,p.original_name,p.part_number].join(' ')))return;
const pn=clean(p.part_number||'');
if(!pn)return;
const name=clean(p.name||p.original_name||'Pe\u00e7a');
const key=pn+'|'+name;
if(seenPart[key])return;seenPart[key]=1;
const doc=clean(p.document||'');
const pg=p.page?('p. '+p.page):'';
partLines.push('- **'+name+'** \u2014 Part Number: `'+pn+'`'+(doc?' ('+doc+(pg?', '+pg:'')+')':''));
});
const srcLines=[];
const seenSrc={};
srcs.forEach(s=>{
if(srcLines.length>=3)return;
const doc=clean(s.document||'Documento');
const pg=s.page?('p. '+s.page):'';
const sec=clean(s.section||'');
const key=doc+'|'+pg+'|'+sec;
if(seenSrc[key])return;seenSrc[key]=1;
srcLines.push('- '+doc+(pg?', '+pg:'')+(sec?' \u2014 '+cut(sec,80):''));
});
const hay=foldSearchText([
eqTxt,
chunks.map(c=>[c.document,c.section,c.snippet,c.text,c.error_codes].join(' ')).join(' '),
procs.map(p=>[p.name,p.description].join(' ')).join(' '),
parts.map(p=>[p.name,p.original_name,p.part_number].join(' ')).join(' '),
srcs.map(s=>[s.document,s.section].join(' ')).join(' ')
].join(' '));
const missing=[];
codes.forEach((code,i)=>{
if(!codeRes[i].test(hay))missing.push(code);
});
const count=chunkLines.length+procLines.length+partLines.length;
const codeWarn=missing.length?('AVISO IMPORTANTE: o(s) c\u00f3digo(s) de erro '+missing.join(', ')+' N\u00c3O foi/foram localizado(s) nos trechos retornados dos manuais indexados. Informe isso explicitamente ao usu\u00e1rio e n\u00e3o apresente procedimentos gen\u00e9ricos como se fossem do manual.'):'';
if(!count){
const docs=[];
const addDoc=d=>{const x=clean(d||'');if(x&&docs.indexOf(x)<0)docs.push(x);};
chunks.forEach(c=>addDoc(c.document||c.rel_path));
procs.forEach(p=>addDoc(p.document));
srcs.forEach(s=>addDoc(s.document));
const docLine=docs.length?(' Documentos retornados pela busca (sem o conte\u00fado solicitado): '+docs.slice(0,4).join('; ')+'.'):'';
return {
ok:true,count:0,
summary:'sem trecho relevante'+(missing.length?(' (c\u00f3digo '+missing.join(', ')+' n\u00e3o localizado)'):''),
context:'\n\nContexto dos manuais locais (consulta "'+q+'"): NENHUM TRECHO RELEVANTE encontrado nos manuais indexados.'+(eqTxt?' Equipamento identificado na base: '+eqTxt+'.':'')+(codeWarn?' '+codeWarn:'')+docLine+' Informe ao usu\u00e1rio que os manuais consultados n\u00e3o trouxeram resultado para essa consulta; n\u00e3o invente procedimentos, c\u00f3digos ou part numbers.'
};
}
const lines=['\n\nContexto dos manuais locais (consulta "'+q+'"; use como evid\u00eancia documental prim\u00e1ria; cite documento e p\u00e1gina; n\u00e3o invente part numbers; testes recomendados n\u00e3o s\u00e3o testes realizados):'];
if(eqTxt)lines.push('Equipamento identificado na base: '+eqTxt);
if(codeWarn)lines.push(codeWarn);
if(chunkLines.length){lines.push('Trechos dos manuais:');chunkLines.forEach(l=>lines.push(l));}
if(procLines.length){lines.push('Procedimentos:');procLines.forEach(l=>lines.push(l));}
if(partLines.length){lines.push('Pe\u00e7as e Part Numbers:');partLines.forEach(l=>lines.push(l));}
if(srcLines.length){lines.push('Fontes:');srcLines.forEach(l=>lines.push(l));}
return {
ok:true,count:count,
summary:'ok ('+count+' trecho(s))'+(missing.length?('; c\u00f3digo '+missing.join(', ')+' n\u00e3o localizado'):''),
context:lines.join('\n').slice(0,2600)
};
}
async function knowledgeContextForPrompt(text){
if(typeof window==='undefined')return {context:'',summary:'n\u00e3o executado',ok:null,count:0};
const raw=String(text||'').trim();
if(!raw||raw.length<2||isSmallTalk(raw))return {context:'',summary:'n\u00e3o se aplica',ok:null,count:0};
const query=cleanSearchQuery(raw)||raw.slice(0,160);
if(kbState.ok===false&&Date.now()-kbState.at<15000){
return knowledgeFormatContext(raw,query,{ok:false,error:kbState.error||'falha recente na base de manuais'});
}
const codes=extractErrorCodes(raw);
const queries=[];
if(codes.length)queries.push(codes.join(' '));
if(query&&queries.indexOf(query)<0)queries.push(query);
let bestFmt=null,bestScore=-1;
for(const q of queries){
let res=null;
try{res=await knowledgeSearch(q,{top_k:4,timeout_ms:4500});}catch(e){res={ok:false,error:String(e&&e.message?e.message:e)};}
const fmt=knowledgeFormatContext(raw,q,res);
if(fmt.ok===false)return fmt;
const docs=((res&&res.chunks)||[]).length+((res&&res.procedures)||[]).length+((res&&res.sources)||[]).length;
const score=fmt.count*1000+docs;
if(score>bestScore){bestScore=score;bestFmt=fmt;}
if(fmt.count>0)break;
}
return bestFmt||knowledgeFormatContext(raw,query,{ok:false,error:'sem resposta do servi\u00e7o de manuais'});
}
function trimPromptContext(s,max){
const t=String(s||'');
const lim=Math.max(0,Number(max)||0);
if(t.length<=lim)return t;
if(lim<80)return '';
let cut=t.slice(0,lim-3);
const nl=cut.lastIndexOf('\n');
if(nl>lim*0.55)cut=cut.slice(0,nl);
return cut.replace(/\s+$/,'')+'...';
}
async function send(ev){
ev.preventDefault();
const q=$('q');const text=q.value.trim();if(!text||busy)return;
const tCmd=ticketCommand(text);
const tRep=tCmd?false:ticketReportRequest(text);
const tFeed=(tCmd||tRep||ticketLinkPending||curSharedProjId)?null:ticketFeedCommand(text);
const tNum=(tCmd||tRep||tFeed)?null:ticketNumberCommand(text);
const pCmd=(!ticketState&&!ticketLinkPending&&!curSharedProjId&&!tCmd&&!tRep&&!tFeed&&!tNum)?portalCommand(text):null;
const kCmd=(!ticketState&&!ticketLinkPending&&!curSharedProjId&&!tCmd&&!tRep&&!tFeed&&!tNum&&!pCmd)?knowledgeCommand(text):null;
const tLooks=(!ticketState&&!tNum&&!tFeed&&!ticketLinkPending&&!tCmd&&!tRep&&!kCmd&&!pCmd&&!curSharedProjId)?ticketLooksLikeRequest(text):false;
const tQuick=(!ticketState&&!tNum&&!tFeed&&!ticketLinkPending&&!tCmd&&!tLooks&&!tRep&&!kCmd&&!pCmd&&!curSharedProjId)?techubQuickReply(text):null;
if(ticketState||tNum||tFeed||ticketLinkPending||tCmd||tLooks||tQuick||tRep||kCmd||pCmd){
q.value='';q.style.height='auto';add('user',text);
busy=true;$('btn').disabled=true;
try{
if(tRep){ticketState=null;ticketLinkPending=null;await startTicketReport(text);}
else if(tFeed){ticketState=null;ticketLinkPending=null;await applyTicketFeed(text);}
else if(ticketState)await ticketAnswer(text);
else if(tNum)await linkTicketNumber(text);
else if(ticketLinkPending)await ticketLinkAnswer(text);
else if(pCmd)await runPortalCommand(text);
else if(tCmd||tLooks)await startTicket(text);
else if(kCmd)await runKnowledgeCommand(text);
else if(tQuick){add('bot',tQuick);await saveTurnToSession(text,tQuick,'sistema');}
}catch(e){add('err','Falha no atendimento: '+e);}
busy=false;$('btn').disabled=false;q.focus();loadStatus();
return;
}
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
const t=add('bot typing','validando manuais e CanalQb...');
let kr={context:'',summary:'n\u00e3o executado',ok:null,count:0};
let sr={context:'',summary:'n\u00e3o executado',ok:null,count:0};
try{
const pair=await Promise.all([
knowledgeContextForPrompt(text).catch(e=>({context:'',summary:'indispon\u00edvel ('+String(e&&e.message?e.message:e)+')',ok:false,count:0})),
canalqbSearchContext(text).catch(e=>({context:'',summary:'indispon\u00edvel ('+String(e&&e.message?e.message:e)+')',ok:false,count:0}))
]);
kr=pair[0]||kr;sr=pair[1]||sr;
}catch(e){}
const kbCtx0=(kr&&kr.context)||'';
const siteCtx0=(sr&&sr.context)||'';
const validationLine=((kr&&kr.ok!==null)||(sr&&sr.ok!==null))
?('\n\n---\n**Valida\u00e7\u00e3o pr\u00e9via:** Manuais: '+((kr&&kr.summary)||'n\u00e3o executado')+' \u00b7 CanalQb: '+((sr&&sr.summary)||'n\u00e3o executado'))
:'';
const basePrompt=buildClientPrompt();
let netCtx=injectNetworkMentions(text);
if(netCtx.length>1200)netCtx=trimPromptContext(netCtx,1200);
const MAX_SYS=4700;
let kbCtx=kbCtx0;
let siteCtx=siteCtx0;
const remaining=Math.max(0,MAX_SYS-basePrompt.length-netCtx.length);
if(kbCtx.length+siteCtx.length>remaining){
const kbMax=Math.min(kbCtx.length,Math.max(0,Math.floor(remaining*0.65)));
const siteMax=Math.max(0,remaining-kbMax);
kbCtx=trimPromptContext(kbCtx,kbMax);
siteCtx=trimPromptContext(siteCtx,siteMax);
}
const payload=JSON.stringify({
message:text,
model:prefs.selected_model||st.selected_model||'',
client_id:CID,
system_prompt:basePrompt+netCtx+kbCtx+siteCtx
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
const rawReply=j.reply||'';
lastBotReply=(rawReply||'(resposta vazia)')+validationLine;
add('bot',lastBotReply);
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
if($('pAutoSpeak').checked&&rawReply)speakText(rawReply);
if($('pNotif').checked&&document.hidden&&'Notification'in window&&Notification.permission==='granted'){
new Notification('Intelig\u00eancia CanalQb',{body:rawReply.slice(0,120)});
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
oauthClosePopup();closeOverlay();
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
tickets=mergeTicketLists(loadLocalTickets(),tickets);renderTickets();
renderSessions();renderProjects();renderNetwork();renderBluetooth();
btInitAvailability();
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
