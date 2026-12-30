"""Testes do catalogo MIB/OID, parser ASN.1 e repositorio MIB."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from central_equipamentos.config import MIBS_DIR
from central_equipamentos.database import Database
from central_equipamentos.mib_catalog import (
    PEN_CATALOG,
    builtin_mib_entries,
    manufacturer_from_oid,
    manufacturer_from_pen,
    pen_for_manufacturer,
)
from central_equipamentos.mib_parser import (
    parse_mib_file,
    parse_mib_text,
    resolve_oid_symbol,
)
from central_equipamentos.mib_repository import MibRepository

CUSTOM_MIB = """
-- Comentario de cabecalho
TEST-VENDOR-MIB DEFINITIONS ::= BEGIN

IMPORTS
    MODULE-IDENTITY, OBJECT-TYPE, Integer32, enterprises
        FROM SNMPv2-SMI;

testVendorMIB MODULE-IDENTITY
    DESCRIPTION "MIB de teste -- com tracos dentro de string"
    ::= { enterprises 55555 }

testVendorObjects OBJECT IDENTIFIER ::= { testVendorMIB 1 }

testVendorTemp OBJECT-TYPE
    SYNTAX Integer32
    MAX-ACCESS read-only
    STATUS current
    UNITS "celsius"
    DESCRIPTION "Temperatura -- valor atual"
    ::= { testVendorObjects 1 }

testVendorAlarm NOTIFICATION-TYPE
    STATUS current
    DESCRIPTION "Alarme de teste"
    ::= { testVendorObjects 2 }

END
"""


class MibTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.db = Database(self.tmp / "inv.db")

    def tearDown(self) -> None:
        self.db.close()
        self._tmp.cleanup()

    def test_builtin_catalog(self) -> None:
        entries = builtin_mib_entries()
        self.assertGreater(len(entries), 130)
        by_name = {e.name: e for e in entries}
        self.assertEqual(by_name["prtGeneralPrinterName"].oid, "1.3.6.1.2.1.43.5.1.1.15")
        self.assertEqual(by_name["prtGeneralSerialNumber"].oid, "1.3.6.1.2.1.43.5.1.1.17")
        self.assertEqual(by_name["sysDescr"].oid, "1.3.6.1.2.1.1.1")
        self.assertEqual(by_name["entPhySensorValue"].oid, "1.3.6.1.2.1.99.1.1.1.4")
        self.assertEqual(by_name["lldpRemSysName"].oid, "0.0.8802.1.1.2.1.4.1.1.9")
        self.assertEqual(by_name["hrProcessorLoad"].oid, "1.3.6.1.2.1.25.3.3.1.2")
        zebra = by_name["pen-10642-zebra-technologies"]
        self.assertEqual(zebra.oid, "1.3.6.1.4.1.10642")
        self.assertEqual(zebra.manufacturer, "Zebra Technologies")
        self.assertEqual(zebra.source, "builtin-pen")

    def test_pen_helpers(self) -> None:
        self.assertEqual(manufacturer_from_oid("1.3.6.1.4.1.10642.1.1"), "Zebra Technologies")
        self.assertEqual(manufacturer_from_oid("1.3.6.1.4.1.641.6"), "Lexmark")
        self.assertEqual(manufacturer_from_oid("1.3.6.1.2.1.1.1"), "")
        self.assertEqual(manufacturer_from_pen(253), "Xerox")
        self.assertEqual(manufacturer_from_pen(999999), "")
        self.assertEqual(pen_for_manufacturer("Zebra Technologies"), 10642)
        self.assertEqual(pen_for_manufacturer("Lexmark"), 641)
        self.assertEqual(pen_for_manufacturer("Xerox"), 253)
        self.assertIsNone(pen_for_manufacturer("Fabricante Inexistente"))
        self.assertEqual(PEN_CATALOG["Zebra Technologies"], 10642)

    def test_parse_sample_mib_file(self) -> None:
        path = MIBS_DIR / "SAMPLE-PRINTER-MIB.mib"
        self.assertTrue(path.is_file())
        entries = parse_mib_file(path)
        self.assertEqual(len(entries), 5)
        by_name = {e.name: e for e in entries}
        self.assertEqual(by_name["samplePrinterMIB"].oid, "1.3.6.1.4.1.99999")
        self.assertEqual(by_name["samplePrinterMIB"].syntax, "MODULE-IDENTITY")
        self.assertIn("exemplo", by_name["samplePrinterMIB"].description.lower())
        self.assertEqual(by_name["samplePrinterObjects"].oid, "1.3.6.1.4.1.99999.1")
        self.assertEqual(by_name["samplePrinterObjects"].syntax, "OBJECT IDENTIFIER")
        name_entry = by_name["samplePrinterName"]
        self.assertEqual(name_entry.oid, "1.3.6.1.4.1.99999.1.1")
        self.assertIn("DisplayString", name_entry.syntax)
        self.assertEqual(name_entry.max_access, "read-only")
        self.assertIn("Nome amigavel", name_entry.description)
        pages = by_name["samplePrinterPageCount"]
        self.assertEqual(pages.oid, "1.3.6.1.4.1.99999.1.2")
        self.assertEqual(pages.unit, "pages")
        self.assertEqual(pages.syntax, "Integer32")
        status = by_name["samplePrinterStatus"]
        self.assertEqual(status.oid, "1.3.6.1.4.1.99999.1.3")
        self.assertIn("INTEGER", status.syntax)
        self.assertEqual(status.source, "file:SAMPLE-PRINTER-MIB.mib")

    def test_parse_custom_mib_text_comments_and_strings(self) -> None:
        entries = parse_mib_text(CUSTOM_MIB, module_hint="TEST-VENDOR-MIB")
        self.assertEqual(len(entries), 4)
        by_name = {e.name: e for e in entries}
        self.assertEqual(by_name["testVendorMIB"].oid, "1.3.6.1.4.1.55555")
        self.assertIn("--", by_name["testVendorMIB"].description)
        self.assertEqual(by_name["testVendorObjects"].oid, "1.3.6.1.4.1.55555.1")
        temp = by_name["testVendorTemp"]
        self.assertEqual(temp.oid, "1.3.6.1.4.1.55555.1.1")
        self.assertEqual(temp.unit, "celsius")
        self.assertEqual(temp.max_access, "read-only")
        self.assertIn("Temperatura -- valor atual", temp.description)
        alarm = by_name["testVendorAlarm"]
        self.assertEqual(alarm.oid, "1.3.6.1.4.1.55555.1.2")
        self.assertEqual(alarm.syntax, "NOTIFICATION-TYPE")

    def test_parse_unresolved_parent(self) -> None:
        text = """
UNKNOWN-MIB DEFINITIONS ::= BEGIN
foo OBJECT-TYPE
    SYNTAX Integer32
    MAX-ACCESS read-only
    STATUS current
    DESCRIPTION "x"
    ::= { paiDesconhecido 5 }
END
"""
        entries = parse_mib_text(text)
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0].oid, "")
        self.assertEqual(entries[0].extra.get("unresolved_parent"), "paiDesconhecido")
        self.assertEqual(entries[0].extra.get("subid"), "5")

    def test_resolve_oid_symbol(self) -> None:
        self.assertEqual(resolve_oid_symbol("sysDescr"), "1.3.6.1.2.1.1.1")
        self.assertEqual(resolve_oid_symbol("enterprises"), "1.3.6.1.4.1")
        self.assertIsNone(resolve_oid_symbol("simbolo-inexistente"))
        self.assertEqual(
            resolve_oid_symbol("custom", {"custom": "1.3.6.1.4.1.77777"}), "1.3.6.1.4.1.77777"
        )

    def test_mib_repository_sync_import_search(self) -> None:
        repo = MibRepository(self.db, mibs_dir=self.tmp / "mibs")
        builtin_count = repo.sync_builtin()
        self.assertGreater(builtin_count, 130)
        imported = repo.import_mib_file(MIBS_DIR / "SAMPLE-PRINTER-MIB.mib")
        self.assertEqual(len(imported), 5)
        found = repo.search(query="prtGeneralSerialNumber")
        self.assertGreaterEqual(len(found), 1)
        self.assertEqual(found[0].oid, "1.3.6.1.2.1.43.5.1.1.17")
        printer_oids = repo.search(oid="1.3.6.1.2.1.43.5.1.1")
        self.assertGreaterEqual(len(printer_oids), 2)
        resolved = repo.get_oid_info("1.3.6.1.2.1.43.5.1.1.17.1")
        self.assertIsNotNone(resolved)
        self.assertEqual(resolved.name, "prtGeneralSerialNumber")
        self.assertIsNone(repo.get_oid_info("1.3.6.1.2.1.99.999"))
        stats = repo.stats()
        self.assertEqual(stats["total"], self.db.count_mib_entries())
        self.assertIn("SNMPv2-MIB", stats["by_module"])

    def test_mib_repository_import_text(self) -> None:
        repo = MibRepository(self.db, mibs_dir=self.tmp / "mibs")
        entries = repo.import_mib_text(CUSTOM_MIB, name="test-vendor")
        self.assertEqual(len(entries), 4)
        self.assertTrue(all(e.source == "text:test-vendor" for e in entries))
        found = repo.search(query="testVendorTemp")
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0].oid, "1.3.6.1.4.1.55555.1.1")

    def test_match_device(self) -> None:
        repo = MibRepository(self.db, mibs_dir=self.tmp / "mibs")
        repo.sync_builtin()
        repo.import_mib_file(MIBS_DIR / "SAMPLE-PRINTER-MIB.mib")
        zebra = repo.match_device(
            manufacturer="Zebra Technologies",
            model="ZT411",
            sys_object_id="1.3.6.1.4.1.10642.1.1",
            sys_descr="Zebra ZT411-203dpi",
        )
        self.assertEqual(zebra["pen"], 10642)
        self.assertIn("Printer-MIB", zebra["mibs"])
        self.assertIn("SNMPv2-MIB", zebra["mibs"])
        self.assertIn("IF-MIB", zebra["mibs"])
        cisco = repo.match_device(
            manufacturer="Cisco",
            model="Catalyst 2960",
            sys_object_id="1.3.6.1.4.1.9.1.1208",
        )
        self.assertEqual(cisco["pen"], 9)
        self.assertIn("BRIDGE-MIB", cisco["mibs"])
        self.assertIn("LLDP-MIB", cisco["mibs"])
        sample = repo.match_device(
            manufacturer="",
            model="",
            sys_object_id="1.3.6.1.4.1.99999.1.1",
            sys_descr="Impressora de exemplo",
        )
        self.assertEqual(sample["pen"], 99999)
        self.assertGreaterEqual(sample["imported_entries"], 5)
        self.assertIn("SAMPLE-PRINTER-MIB", sample["mibs"])


if __name__ == "__main__":
    unittest.main()
