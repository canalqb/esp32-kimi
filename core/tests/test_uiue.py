"""Bateria obrigatoria de testes de aceitacao UIUE (Secao 13: 10 categorias + 12 avancados)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from core import ContextMemory, UniversalIntentSystem


class TestUniversalIntentEngine(unittest.TestCase):
    def setUp(self) -> None:
        self.sys = UniversalIntentSystem()

    def test_10_mandatory_categories_accuracy_ge_95_percent(self):
        cases = [
            # 1. Criacao de post
            ("Crie um post sobre ESP32", "create_content"),
            ("Faca um post para o blog", "create_content"),
            ("Escreva um artigo tecnico", "create_content"),
            ("Produza um artigo sobre SNMP", "create_content"),
            ("Monte uma postagem agora", "create_content"),
            # 2. Geracao de audio
            ("Fale isso para mim", "speak_tts"),
            ("Leia esse texto", "speak_tts"),
            ("Narre esse resumo", "speak_tts"),
            ("Transforme em voz", "speak_tts"),
            # 3. Envio de audio
            ("Envie esse audio pelo WhatsApp", "send_whatsapp"),
            ("Encaminhe pelo WhatsApp", "send_whatsapp"),
            ("Mande um audio pelo WhatsApp", "send_whatsapp"),
            # 4. Internet
            ("Pesquise na internet sobre Bluetooth", "web_research"),
            ("Acesse esse site https://example.com", "web_research"),
            ("Procure online preco de toner", "web_research"),
            # 5. Portais
            ("Verifique as informacoes nos portais", "consult_portals"),
            ("Consulte esse portal", "consult_portals"),
            ("Extraia dados do portal de chamados", "consult_portals"),
            # 6. MCP
            ("Conecte-se ao MCP disponivel", "use_mcp"),
            ("Abra o MCP", "use_mcp"),
            ("Execute essa ferramenta MCP", "use_mcp"),
            # 7. Chamados
            ("Veja se existem chamados novos", "manage_tickets"),
            ("Liste os chamados de hoje", "manage_tickets"),
            ("Atualize o chamado 99X000000001", "manage_tickets"),
            # 8. Equipamentos
            ("Descubra quais equipamentos estao na rede", "audit_equipment"),
            ("Audite a rede local", "audit_equipment"),
            ("Identifique os dispositivos Bluetooth", "audit_equipment"),
            # 9. Desenvolvimento
            ("Implemente essa funcao em Python", "dev_projects"),
            ("Corrija o bug no script", "dev_projects"),
            # 10. Continuidade
            ("Consulte novamente", "orchestrate_continue"),
            ("Verifique se funcionou", "orchestrate_continue"),
            ("Refaca diferente", "orchestrate_continue"),
        ]
        hits = 0
        for prompt, expected in cases:
            res = self.sys.simulate(prompt)["interpretation"]
            if res["primary_capability"] == expected:
                hits += 1
        accuracy = (hits / len(cases)) * 100.0
        self.assertGreaterEqual(accuracy, 95.0, f"Acuracia {accuracy:.1f}% abaixo de 95% ({hits}/{len(cases)})")

    def test_advanced_12_scenarios(self):
        # 1. Erros ortograficos
        r1 = self.sys.simulate("peskise na intrnet sobre zebra")["interpretation"]
        self.assertEqual(r1["primary_capability"], "web_research")

        # 2. Solicitacao muito curta
        r2 = self.sys.simulate("repita")["interpretation"]
        self.assertEqual(r2["primary_capability"], "orchestrate_continue")

        # 3. Linguagem informal
        r3 = self.sys.simulate("jogue isso em audio")["interpretation"]
        self.assertEqual(r3["primary_capability"], "speak_tts")

        # 4. Varias tarefas simultaneas (composta)
        r4 = self.sys.simulate("Pesquise nos portais, crie um relatorio em PDF e envie pelo WhatsApp")
        self.assertTrue(r4["plan"]["is_composite"])
        step_caps = [s["capability_id"] for s in r4["plan"]["steps"]]
        self.assertIn("consult_portals", step_caps)
        self.assertIn("create_content", step_caps)
        self.assertIn("send_whatsapp", step_caps)
        self.assertLess(step_caps.index("consult_portals"), step_caps.index("send_whatsapp"))

        # 5. Depende do contexto anterior
        ctx = ContextMemory(last_capability="create_content", last_topic="ESP32", last_recipient="+5511999999999")
        r5 = self.sys.simulate("envie para ele", context=ctx)["interpretation"]
        self.assertTrue(r5["resolved_from_context"])
        self.assertEqual(r5["parameters"].get("recipient"), "+5511999999999")

        # 6. Nome tecnico incorreto / recuperacao via MCP conectado
        self.sys.registry.register_mcp_tool("jira_srv", "fetch_incidents", "lista incidentes corporativos", connected=True)
        r6 = self.sys.simulate("buscar incidentes corporativos")["interpretation"]
        self.assertEqual(r6["primary_capability"], "use_mcp")
        self.assertEqual(r6["parameters"].get("recovered_mcp_tool"), "jira_srv/fetch_incidents")

        # 7. Ferramenta indisponivel
        self.sys.registry.set_tool_available("doc-job", False)
        self.sys.registry.set_tool_available("ai-router", False)
        plan7 = self.sys.simulate("Crie um post sobre IoT")["plan"]
        exec7 = self.sys.executor.execute_plan(plan7)
        self.assertFalse(exec7["ok"])
        self.assertEqual(exec7["status"], "tool_unavailable")
        self.sys.registry.set_tool_available("doc-job", True)
        self.sys.registry.set_tool_available("ai-router", True)

        # 8. MCP desconectado
        self.sys.registry.register_mcp_tool("offline_mcp", "run_magic_widget", "widget especial", connected=False)
        r8 = self.sys.simulate("ativar widget especial")["interpretation"]
        self.assertTrue(any("desconectado" in n for n in r8["notes"]))

        # 9 & 10. Falha de autenticacao / resposta incompleta com retry
        attempts = {"n": 0}
        def flaky(_ctx):
            attempts["n"] += 1
            if attempts["n"] == 1:
                return {"ok": False, "error": "auth expired / incomplete response"}
            return {"ok": True, "data": "done"}
        self.sys.executor.register_handler("create_content", flaky)
        plan9 = self.sys.simulate("Crie um post sobre Wi-Fi")["plan"]
        exec9 = self.sys.executor.execute_plan(plan9)
        self.assertTrue(exec9["ok"])
        self.assertEqual(exec9["results"][0]["attempts"], 2)

        # 11. Capacidades semelhantes (transcrever vs gerar audio)
        r11 = self.sys.simulate("Transcreva esse audio")["interpretation"]
        self.assertEqual(r11["primary_capability"], "transcribe_audio")

        # 12. Falta de permissao para acao externa
        plan12 = self.sys.simulate("Envie pelo WhatsApp")["plan"]
        exec12 = self.sys.executor.execute_plan(plan12, authorized_external=False)
        self.assertFalse(exec12["ok"])
        self.assertEqual(exec12["status"], "permission_required")

    def test_learning_database_and_backup(self):
        with tempfile.TemporaryDirectory() as tmp:
            sys_l = UniversalIntentSystem(learning_path=Path(tmp) / "learned.json")
            entry = sys_l.learning.register_expression("speak_tts", "solta a voz nisso", validated=True)
            self.assertIn("solta a voz nisso", entry["expressions"])
            self.assertTrue(sys_l.learning.remove_expression("speak_tts", "solta a voz nisso"))
            backup = sys_l.learning.export_backup()
            self.assertEqual(len(backup["history"]), 2)


if __name__ == "__main__":
    unittest.main()
