/* CanalQb — consentimento de cookies.
   Sem dependencia externa. Grava a escolha em cookie de 12 meses e libera
   apenas os scripts marcados com data-consent quando o usuario autoriza.
   API publica: window.qbConsent.revoke() / window.qbConsent.open() */
(function () {
  "use strict";

  var COOKIE = "qb_consent";
  var VERSAO = "1";
  var MESES = 12;

  function lerCookie(nome) {
    var alvo = nome + "=";
    var partes = document.cookie ? document.cookie.split("; ") : [];
    for (var i = 0; i < partes.length; i++) {
      if (partes[i].indexOf(alvo) === 0) return decodeURIComponent(partes[i].slice(alvo.length));
    }
    return null;
  }

  function gravarCookie(nome, valor) {
    var d = new Date();
    d.setTime(d.getTime() + MESES * 30 * 24 * 60 * 60 * 1000);
    document.cookie = nome + "=" + encodeURIComponent(valor) + "; expires=" + d.toUTCString() + "; path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
  }

  function apagarCookie(nome) {
    document.cookie = nome + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  }

  function escolhaSalva() {
    var bruto = lerCookie(COOKIE);
    if (!bruto) return null;
    try {
      var obj = JSON.parse(bruto);
      if (obj && obj.v === VERSAO) return obj;
    } catch (e) { /* cookie corrompido: pedir de novo */ }
    return null;
  }

  function liberar(categorias) {
    var scripts = document.querySelectorAll('script[type="text/plain"][data-consent]');
    for (var i = 0; i < scripts.length; i++) {
      var s = scripts[i];
      var cat = s.getAttribute("data-consent");
      if (categorias.indexOf(cat) === -1) continue;
      if (s.getAttribute("data-loaded") === "1") continue;
      var novo = document.createElement("script");
      if (s.src) novo.src = s.src;
      else novo.textContent = s.textContent;
      novo.async = true;
      s.setAttribute("data-loaded", "1");
      s.parentNode.insertBefore(novo, s.nextSibling);
    }
    document.documentElement.setAttribute("data-consent-ads", categorias.indexOf("ads") !== -1 ? "1" : "0");
    document.documentElement.setAttribute("data-consent-analytics", categorias.indexOf("analytics") !== -1 ? "1" : "0");
  }

  function aplicar(obj) {
    gravarCookie(COOKIE, JSON.stringify(obj));
    liberar(obj.categorias || []);
  }

  function fechar() {
    var b = document.getElementById("qb-banner");
    if (b && b.parentNode) b.parentNode.removeChild(b);
  }

  function montar() {
    if (document.getElementById("qb-banner")) return;
    var box = document.createElement("div");
    box.id = "qb-banner";
    box.className = "qb-banner";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "false");
    box.setAttribute("aria-labelledby", "qb-banner-titulo");
    box.setAttribute("aria-describedby", "qb-banner-texto");
    box.innerHTML =
      '<h2 id="qb-banner-titulo">Cookies e privacidade</h2>' +
      '<p id="qb-banner-texto">Usamos cookies essenciais para o site funcionar. Cookies de medição e de publicidade (Google AdSense) só entram se você aceitar. ' +
      'Detalhes na <a href="/cookies.html">Política de Cookies</a>.</p>' +
      '<div class="qb-acoes">' +
      '<button type="button" class="qb-btn" data-qb="tudo">Aceitar tudo</button>' +
      '<button type="button" class="qb-btn ghost" data-qb="essencial">Só essenciais</button>' +
      '<button type="button" class="qb-btn ghost" data-qb="detalhe" aria-expanded="false">Escolher</button>' +
      '</div>' +
      '<div class="qb-detalhe" id="qb-detalhe" hidden>' +
      '<label><input type="checkbox" id="qb-cat-ads" checked> Publicidade (Google AdSense)</label>' +
      '<label><input type="checkbox" id="qb-cat-an" checked> Medição de audiência</label>' +
      '<button type="button" class="qb-btn" data-qb="salvar">Salvar escolha</button>' +
      '</div>';

    box.addEventListener("click", function (ev) {
      var alvo = ev.target;
      if (!alvo || !alvo.getAttribute) return;
      var acao = alvo.getAttribute("data-qb");
      if (!acao) return;
      if (acao === "tudo") {
        aplicar({ v: VERSAO, categorias: ["ads", "analytics"], em: new Date().toISOString() });
        fechar();
      } else if (acao === "essencial") {
        aplicar({ v: VERSAO, categorias: [], em: new Date().toISOString() });
        fechar();
      } else if (acao === "detalhe") {
        var det = document.getElementById("qb-detalhe");
        var abrir = det.hasAttribute("hidden");
        if (abrir) det.removeAttribute("hidden"); else det.setAttribute("hidden", "");
        alvo.setAttribute("aria-expanded", abrir ? "true" : "false");
      } else if (acao === "salvar") {
        var cats = [];
        if (document.getElementById("qb-cat-ads").checked) cats.push("ads");
        if (document.getElementById("qb-cat-an").checked) cats.push("analytics");
        aplicar({ v: VERSAO, categorias: cats, em: new Date().toISOString() });
        fechar();
      }
    });

    document.body.appendChild(box);
    var primeiro = box.querySelector("button");
    if (primeiro) primeiro.focus();
  }

  function iniciar() {
    var salvo = escolhaSalva();
    if (salvo) {
      liberar(salvo.categorias || []);
      return;
    }
    // Global Privacy Control: respeitado sem perguntar.
    if (navigator.globalPrivacyControl === true) {
      aplicar({ v: VERSAO, categorias: [], em: new Date().toISOString(), gpc: true });
      return;
    }
    montar();
  }

  window.qbConsent = {
    revoke: function () {
      apagarCookie(COOKIE);
      document.documentElement.setAttribute("data-consent-ads", "0");
      document.documentElement.setAttribute("data-consent-analytics", "0");
      montar();
    },
    open: function () { montar(); },
    state: function () { return escolhaSalva(); }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
