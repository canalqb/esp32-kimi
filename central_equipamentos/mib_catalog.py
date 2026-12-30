"""Catalogo embutido de MIBs padrao, OIDs e PENs de fabricantes.

Os OIDs padronizados abaixo correspondem a RFCs oficiais (SNMPv2-MIB, IF-MIB,
IP-MIB, TCP-MIB, UDP-MIB, HOST-RESOURCES-MIB, ENTITY-MIB, ENTITY-SENSOR-MIB,
BRIDGE-MIB, LLDP-MIB, IEEE8021-Q-BRIDGE-MIB e Printer-MIB). Para MIBs
proprietarias de cada fabricante, o catalogo registra apenas a subarvore PEN
IANA e orienta importar o arquivo MIB oficial em ``central_equipamentos/mibs/``.
Nao inventamos OIDs proprietarios nao confirmados.
"""

from __future__ import annotations

from .models import MibEntry

# PENs IANA verificados/amplamente documentados.
PEN_CATALOG: dict[str, int] = {
    "Zebra Technologies": 10642,
    "Lexmark": 641,
    "Xerox": 253,
    "HP": 11,
    "Hewlett-Packard": 11,
    "Aruba/HPE": 14823,
    "Cisco": 9,
    "Dell": 674,
    "Canon": 1602,
    "Brother": 2435,
    "Epson": 1248,
    "Ricoh": 367,
    "Kyocera": 1347,
    "Samsung": 236,
    "Sharp": 238,
    "OKI": 2001,
    "MikroTik": 14988,
    "TP-Link": 11863,
    "Ubiquiti": 41112,
    "Netgear": 4526,
    "D-Link": 171,
    "Zyxel": 890,
    "Huawei": 2011,
    "Juniper": 2636,
    "Fortinet": 12356,
    "Ruckus": 25053,
    "VMware": 6876,
    "Microsoft": 311,
    "Apple": 63,
    "Intel": 343,
    "Intelbras": 10834,
}

PEN_TO_MANUFACTURER: dict[int, str] = {
    10642: "Zebra Technologies",
    641: "Lexmark",
    253: "Xerox",
    11: "HP",
    14823: "Aruba/HPE",
    9: "Cisco",
    674: "Dell",
    1602: "Canon",
    2435: "Brother",
    1248: "Epson",
    367: "Ricoh",
    1347: "Kyocera",
    236: "Samsung",
    238: "Sharp",
    2001: "OKI",
    14988: "MikroTik",
    11863: "TP-Link",
    41112: "Ubiquiti",
    4526: "Netgear",
    171: "D-Link",
    890: "Zyxel",
    2011: "Huawei",
    2636: "Juniper",
    12356: "Fortinet",
    25053: "Ruckus",
    6876: "VMware",
    311: "Microsoft",
    63: "Apple",
    343: "Intel",
    10834: "Intelbras",
}

# (module, name, oid, syntax, max_access, description, unit, device_types)
_STD_OIDS: list[tuple[str, str, str, str, str, str, str, list[str]]] = [
    # SNMPv2-MIB (RFC 3418)
    ("SNMPv2-MIB", "sysDescr", "1.3.6.1.2.1.1.1", "DisplayString", "read-only", "Descricao textual do sistema/equipamento", "", ["*"]),
    ("SNMPv2-MIB", "sysObjectID", "1.3.6.1.2.1.1.2", "ObjectIdentifier", "read-only", "OID do fabricante/modelo (PEN)", "", ["*"]),
    ("SNMPv2-MIB", "sysUpTime", "1.3.6.1.2.1.1.3", "TimeTicks", "read-only", "Tempo desde a ultima inicializacao", "centesimos de segundo", ["*"]),
    ("SNMPv2-MIB", "sysContact", "1.3.6.1.2.1.1.4", "DisplayString", "read-write", "Contato administrativo", "", ["*"]),
    ("SNMPv2-MIB", "sysName", "1.3.6.1.2.1.1.5", "DisplayString", "read-write", "Nome administrativo do equipamento", "", ["*"]),
    ("SNMPv2-MIB", "sysLocation", "1.3.6.1.2.1.1.6", "DisplayString", "read-write", "Localizacao fisica", "", ["*"]),
    ("SNMPv2-MIB", "sysServices", "1.3.6.1.2.1.1.7", "Integer32", "read-only", "Camadas de servicos suportadas", "", ["*"]),
    # IF-MIB (RFC 2863)
    ("IF-MIB", "ifNumber", "1.3.6.1.2.1.2.1", "Integer32", "read-only", "Numero de interfaces de rede", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifIndex", "1.3.6.1.2.1.2.2.1.1", "Integer32", "read-only", "Indice unico da interface", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifDescr", "1.3.6.1.2.1.2.2.1.2", "DisplayString", "read-only", "Descricao da interface", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifType", "1.3.6.1.2.1.2.2.1.3", "IANAifType", "read-only", "Tipo da interface (Ethernet, Wi-Fi, loopback...)", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifMtu", "1.3.6.1.2.1.2.2.1.4", "Integer32", "read-only", "MTU da interface", "bytes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifSpeed", "1.3.6.1.2.1.2.2.1.5", "Gauge32", "read-only", "Velocidade nominal da interface", "bps", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifPhysAddress", "1.3.6.1.2.1.2.2.1.6", "PhysAddress", "read-only", "Endereco MAC da interface", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifAdminStatus", "1.3.6.1.2.1.2.2.1.7", "INTEGER", "read-write", "Estado administrativo (up/down/testing)", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifOperStatus", "1.3.6.1.2.1.2.2.1.8", "INTEGER", "read-only", "Estado operacional (up/down/testing)", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifInOctets", "1.3.6.1.2.1.2.2.1.10", "Counter32", "read-only", "Octetos recebidos na interface", "bytes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifInUcastPkts", "1.3.6.1.2.1.2.2.1.11", "Counter32", "read-only", "Pacotes unicast recebidos", "pacotes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifInDiscards", "1.3.6.1.2.1.2.2.1.13", "Counter32", "read-only", "Pacotes recebidos descartados", "pacotes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifInErrors", "1.3.6.1.2.1.2.2.1.14", "Counter32", "read-only", "Erros de recepcao", "pacotes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifOutOctets", "1.3.6.1.2.1.2.2.1.16", "Counter32", "read-only", "Octetos transmitidos na interface", "bytes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifOutUcastPkts", "1.3.6.1.2.1.2.2.1.17", "Counter32", "read-only", "Pacotes unicast transmitidos", "pacotes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifOutDiscards", "1.3.6.1.2.1.2.2.1.19", "Counter32", "read-only", "Pacotes transmitidos descartados", "pacotes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifOutErrors", "1.3.6.1.2.1.2.2.1.20", "Counter32", "read-only", "Erros de transmissao", "pacotes", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifName", "1.3.6.1.2.1.31.1.1.1.1", "DisplayString", "read-only", "Nome textual da interface", "", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifHighSpeed", "1.3.6.1.2.1.31.1.1.1.15", "Gauge32", "read-only", "Velocidade da interface em Mbps", "Mbps", ["router", "switch", "printer", "server"]),
    ("IF-MIB", "ifAlias", "1.3.6.1.2.1.31.1.1.1.18", "DisplayString", "read-write", "Apelido/descricao operacional da interface", "", ["router", "switch"]),
    # IP-MIB (RFC 4293)
    ("IP-MIB", "ipForwarding", "1.3.6.1.2.1.4.1", "INTEGER", "read-write", "Indica se o equipamento atua como roteador", "", ["router", "switch", "server"]),
    ("IP-MIB", "ipDefaultTTL", "1.3.6.1.2.1.4.2", "Integer32", "read-write", "TTL padrao para datagramas IP", "", ["router", "switch", "server"]),
    ("IP-MIB", "ipAddressTable", "1.3.6.1.2.1.4.34.1", "SEQUENCE OF IpAddressEntry", "not-accessible", "Tabela de enderecos IP atribuidos", "", ["router", "switch", "server"]),
    # TCP-MIB (RFC 4022)
    ("TCP-MIB", "tcpMaxConn", "1.3.6.1.2.1.6.4", "Integer32", "read-only", "Limite de conexoes TCP simultaneas", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpActiveOpens", "1.3.6.1.2.1.6.5", "Counter32", "read-only", "Aberturas ativas de conexoes TCP", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpPassiveOpens", "1.3.6.1.2.1.6.6", "Counter32", "read-only", "Aberturas passivas de conexoes TCP", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpAttemptFails", "1.3.6.1.2.1.6.7", "Counter32", "read-only", "Tentativas de conexao TCP falhas", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpEstabResets", "1.3.6.1.2.1.6.8", "Counter32", "read-only", "Conexoes TCP estabelecidas reiniciadas", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpCurrEstab", "1.3.6.1.2.1.6.9", "Gauge32", "read-only", "Conexoes TCP atualmente estabelecidas", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpInSegs", "1.3.6.1.2.1.6.10", "Counter32", "read-only", "Segmentos TCP recebidos", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpOutSegs", "1.3.6.1.2.1.6.11", "Counter32", "read-only", "Segmentos TCP transmitidos", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpRetransSegs", "1.3.6.1.2.1.6.12", "Counter32", "read-only", "Segmentos TCP retransmitidos", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpInErrs", "1.3.6.1.2.1.6.14", "Counter32", "read-only", "Segmentos TCP recebidos com erro", "", ["router", "switch", "server"]),
    ("TCP-MIB", "tcpOutRsts", "1.3.6.1.2.1.6.15", "Counter32", "read-only", "Segmentos TCP com flag RST transmitidos", "", ["router", "switch", "server"]),
    # UDP-MIB (RFC 4113)
    ("UDP-MIB", "udpInDatagrams", "1.3.6.1.2.1.7.1", "Counter32", "read-only", "Datagramas UDP recebidos", "", ["router", "switch", "server"]),
    ("UDP-MIB", "udpNoPorts", "1.3.6.1.2.1.7.2", "Counter32", "read-only", "Datagramas UDP recebidos sem porta destino", "", ["router", "switch", "server"]),
    ("UDP-MIB", "udpInErrors", "1.3.6.1.2.1.7.3", "Counter32", "read-only", "Erros de recepcao UDP", "", ["router", "switch", "server"]),
    ("UDP-MIB", "udpOutDatagrams", "1.3.6.1.2.1.7.4", "Counter32", "read-only", "Datagramas UDP transmitidos", "", ["router", "switch", "server"]),
    # HOST-RESOURCES-MIB (RFC 2790)
    ("HOST-RESOURCES-MIB", "hrSystemUptime", "1.3.6.1.2.1.25.1.1", "TimeTicks", "read-only", "Tempo de atividade do host", "centesimos de segundo", ["server", "workstation", "printer"]),
    ("HOST-RESOURCES-MIB", "hrSystemDate", "1.3.6.1.2.1.25.1.2", "DateAndTime", "read-write", "Data e hora do sistema", "", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrSystemNumUsers", "1.3.6.1.2.1.25.1.5", "Gauge32", "read-only", "Numero de usuarios logados", "", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrSystemProcesses", "1.3.6.1.2.1.25.1.6", "Gauge32", "read-only", "Numero de processos em execucao", "", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrSystemMaxProcesses", "1.3.6.1.2.1.25.1.7", "Integer32", "read-only", "Maximo de processos suportado", "", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrMemorySize", "1.3.6.1.2.1.25.2.2", "Integer32", "read-only", "Memoria fisica principal", "KB", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrStorageIndex", "1.3.6.1.2.1.25.2.3.1.1", "Integer32", "read-only", "Indice da area de armazenamento", "", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrStorageType", "1.3.6.1.2.1.25.2.3.1.2", "OID", "read-only", "Tipo da area de armazenamento", "", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrStorageDescr", "1.3.6.1.2.1.25.2.3.1.3", "DisplayString", "read-only", "Descricao da area de armazenamento", "", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrStorageAllocationUnits", "1.3.6.1.2.1.25.2.3.1.4", "Integer32", "read-only", "Tamanho da unidade de alocacao", "bytes", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrStorageSize", "1.3.6.1.2.1.25.2.3.1.5", "Integer32", "read-only", "Tamanho total da area de armazenamento", "unidades", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrStorageUsed", "1.3.6.1.2.1.25.2.3.1.6", "Integer32", "read-only", "Espaco utilizado na area de armazenamento", "unidades", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrDeviceDescr", "1.3.6.1.2.1.25.3.2.1.3", "DisplayString", "read-only", "Descricao do dispositivo de hardware", "", ["server", "workstation", "printer"]),
    ("HOST-RESOURCES-MIB", "hrDeviceStatus", "1.3.6.1.2.1.25.3.2.1.5", "INTEGER", "read-only", "Estado do dispositivo (unknown/running/warning/testing/down)", "", ["server", "workstation", "printer"]),
    ("HOST-RESOURCES-MIB", "hrDeviceErrors", "1.3.6.1.2.1.25.3.2.1.6", "Counter32", "read-only", "Contagem de erros do dispositivo", "", ["server", "workstation", "printer"]),
    ("HOST-RESOURCES-MIB", "hrProcessorLoad", "1.3.6.1.2.1.25.3.3.1.2", "Integer32", "read-only", "Carga media do processador", "%", ["server", "workstation"]),
    ("HOST-RESOURCES-MIB", "hrSWRunName", "1.3.6.1.2.1.25.4.2.1.2", "DisplayString", "read-only", "Nome do processo/software em execucao", "", ["server", "workstation"]),
    # ENTITY-MIB (RFC 6933)
    ("ENTITY-MIB", "entPhysicalDescr", "1.3.6.1.2.1.47.1.1.1.1.2", "DisplayString", "read-only", "Descricao textual do componente fisico", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalClass", "1.3.6.1.2.1.47.1.1.1.1.5", "INTEGER", "read-only", "Classe do componente (chassis, modulo, sensor, fonte...)", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalName", "1.3.6.1.2.1.47.1.1.1.1.7", "DisplayString", "read-only", "Nome do componente fisico", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalHardwareRev", "1.3.6.1.2.1.47.1.1.1.1.8", "DisplayString", "read-only", "Revisao de hardware", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalFirmwareRev", "1.3.6.1.2.1.47.1.1.1.1.9", "DisplayString", "read-only", "Revisao de firmware", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalSoftwareRev", "1.3.6.1.2.1.47.1.1.1.1.10", "DisplayString", "read-only", "Revisao de software", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalSerialNum", "1.3.6.1.2.1.47.1.1.1.1.11", "DisplayString", "read-write", "Numero de serie do componente", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalMfgName", "1.3.6.1.2.1.47.1.1.1.1.12", "DisplayString", "read-only", "Nome do fabricante do componente", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-MIB", "entPhysicalModelName", "1.3.6.1.2.1.47.1.1.1.1.13", "DisplayString", "read-only", "Nome do modelo do componente", "", ["router", "switch", "printer", "server"]),
    # ENTITY-SENSOR-MIB (RFC 3433)
    ("ENTITY-SENSOR-MIB", "entPhySensorType", "1.3.6.1.2.1.99.1.1.1.1", "INTEGER", "read-only", "Tipo do sensor fisico (other/unknown/voltsDC/celsius/rpm...)", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-SENSOR-MIB", "entPhySensorScale", "1.3.6.1.2.1.99.1.1.1.2", "INTEGER", "read-only", "Escala do valor do sensor", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-SENSOR-MIB", "entPhySensorPrecision", "1.3.6.1.2.1.99.1.1.1.3", "Integer32", "read-only", "Precisao decimal do sensor", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-SENSOR-MIB", "entPhySensorValue", "1.3.6.1.2.1.99.1.1.1.4", "Integer32", "read-only", "Valor atual do sensor", "", ["router", "switch", "printer", "server"]),
    ("ENTITY-SENSOR-MIB", "entPhySensorOperStatus", "1.3.6.1.2.1.99.1.1.1.5", "INTEGER", "read-only", "Estado operacional do sensor", "", ["router", "switch", "printer", "server"]),
    # BRIDGE-MIB (RFC 4188)
    ("BRIDGE-MIB", "dot1dBaseBridgeAddress", "1.3.6.1.2.1.17.1.1", "MacAddress", "read-only", "Endereco MAC base da bridge", "", ["switch", "router"]),
    ("BRIDGE-MIB", "dot1dBaseNumPorts", "1.3.6.1.2.1.17.1.2", "Integer32", "read-only", "Numero de portas da bridge", "", ["switch", "router"]),
    ("BRIDGE-MIB", "dot1dBaseType", "1.3.6.1.2.1.17.1.3", "INTEGER", "read-only", "Tipo de bridge", "", ["switch", "router"]),
    ("BRIDGE-MIB", "dot1dStpVersion", "1.3.6.1.2.1.17.2.1", "INTEGER", "read-only", "Versao do Spanning Tree", "", ["switch", "router"]),
    ("BRIDGE-MIB", "dot1dStpPriority", "1.3.6.1.2.1.17.2.2", "Integer32", "read-write", "Prioridade da bridge no STP", "", ["switch", "router"]),
    ("BRIDGE-MIB", "dot1dTpFdbAddress", "1.3.6.1.2.1.17.4.3.1.1", "MacAddress", "read-only", "MAC aprendido na tabela de repasse", "", ["switch", "router"]),
    ("BRIDGE-MIB", "dot1dTpFdbPort", "1.3.6.1.2.1.17.4.3.1.2", "Integer32", "read-only", "Porta associada ao MAC na tabela de repasse", "", ["switch", "router"]),
    ("BRIDGE-MIB", "dot1dTpFdbStatus", "1.3.6.1.2.1.17.4.3.1.3", "INTEGER", "read-only", "Estado da entrada na tabela de repasse", "", ["switch", "router"]),
    # LLDP-MIB (IEEE 802.1AB)
    ("LLDP-MIB", "lldpLocChassisIdSubtype", "0.0.8802.1.1.2.1.3.1", "INTEGER", "read-only", "Subtipo do Chassis ID local", "", ["switch", "router"]),
    ("LLDP-MIB", "lldpLocChassisId", "0.0.8802.1.1.2.1.3.2", "OCTET STRING", "read-only", "Chassis ID local", "", ["switch", "router"]),
    ("LLDP-MIB", "lldpLocSysName", "0.0.8802.1.1.2.1.3.3", "DisplayString", "read-only", "Nome do sistema local", "", ["switch", "router"]),
    ("LLDP-MIB", "lldpLocSysDesc", "0.0.8802.1.1.2.1.3.4", "DisplayString", "read-only", "Descricao do sistema local", "", ["switch", "router"]),
    ("LLDP-MIB", "lldpRemChassisId", "0.0.8802.1.1.2.1.4.1.1.5", "OCTET STRING", "read-only", "Chassis ID do vizinho remoto", "", ["switch", "router"]),
    ("LLDP-MIB", "lldpRemPortId", "0.0.8802.1.1.2.1.4.1.1.7", "OCTET STRING", "read-only", "Port ID do vizinho remoto", "", ["switch", "router"]),
    ("LLDP-MIB", "lldpRemSysName", "0.0.8802.1.1.2.1.4.1.1.9", "DisplayString", "read-only", "Nome do sistema vizinho remoto", "", ["switch", "router"]),
    ("LLDP-MIB", "lldpRemSysDesc", "0.0.8802.1.1.2.1.4.1.1.10", "DisplayString", "read-only", "Descricao do sistema vizinho remoto", "", ["switch", "router"]),
    # IEEE8021-Q-BRIDGE-MIB
    ("IEEE8021-Q-BRIDGE-MIB", "ieee8021QBridgeMib", "1.3.111.2.802.1.1.3", "MODULE-IDENTITY", "not-accessible", "Raiz do modulo IEEE 802.1Q Bridge MIB", "", ["switch", "router"]),
    ("IEEE8021-Q-BRIDGE-MIB", "ieee8021QBridgeVlanStaticTable", "1.3.111.2.802.1.1.3.2.1.3", "SEQUENCE OF", "not-accessible", "Tabela estatica de VLANs", "", ["switch", "router"]),
    ("IEEE8021-Q-BRIDGE-MIB", "ieee8021QBridgeVlanStaticName", "1.3.111.2.802.1.1.3.2.1.3.1.2", "SnmpAdminString", "read-create", "Nome da VLAN", "", ["switch", "router"]),
    ("IEEE8021-Q-BRIDGE-MIB", "ieee8021QBridgeVlanStaticEgressPorts", "1.3.111.2.802.1.1.3.2.1.3.1.3", "PortList", "read-create", "Portas de saida da VLAN", "", ["switch", "router"]),
    ("IEEE8021-Q-BRIDGE-MIB", "ieee8021QBridgeVlanCurrentTable", "1.3.111.2.802.1.1.3.2.1.5", "SEQUENCE OF", "not-accessible", "Tabela atual de VLANs", "", ["switch", "router"]),
    # Printer-MIB (RFC 3805)
    ("Printer-MIB", "prtGeneralCurrentLocalization", "1.3.6.1.2.1.43.5.1.1.2", "Integer32", "read-write", "Localizacao atual da impressora", "", ["printer"]),
    ("Printer-MIB", "prtGeneralConfigChanges", "1.3.6.1.2.1.43.5.1.1.3", "Counter32", "read-only", "Contagem de alteracoes de configuracao", "", ["printer"]),
    ("Printer-MIB", "prtGeneralReset", "1.3.6.1.2.1.43.5.1.1.6", "INTEGER", "read-write", "Reinicializacao da impressora (escrita proibida por padrao)", "", ["printer"]),
    ("Printer-MIB", "prtGeneralPrinterName", "1.3.6.1.2.1.43.5.1.1.15", "DisplayString", "read-write", "Nome da impressora", "", ["printer"]),
    ("Printer-MIB", "prtGeneralSerialNumber", "1.3.6.1.2.1.43.5.1.1.17", "DisplayString", "read-write", "Numero de serie da impressora", "", ["printer"]),
    ("Printer-MIB", "prtMarkerSuppliesType", "1.3.6.1.2.1.43.11.1.1.5", "INTEGER", "read-only", "Tipo de suprimento (toner, tinta, papel...)", "", ["printer"]),
    ("Printer-MIB", "prtMarkerSuppliesDescription", "1.3.6.1.2.1.43.11.1.1.6", "DisplayString", "read-only", "Descricao do suprimento", "", ["printer"]),
    ("Printer-MIB", "prtMarkerSuppliesMaxCapacity", "1.3.6.1.2.1.43.11.1.1.8", "Integer32", "read-only", "Capacidade maxima do suprimento", "", ["printer"]),
    ("Printer-MIB", "prtMarkerSuppliesLevel", "1.3.6.1.2.1.43.11.1.1.9", "Integer32", "read-only", "Nivel atual do suprimento", "", ["printer"]),
    ("Printer-MIB", "prtMarkerLifeCount", "1.3.6.1.2.1.43.10.2.1.4", "Counter32", "read-only", "Contador de vida do marcador (paginas/impressoes)", "", ["printer"]),
    ("Printer-MIB", "prtMarkerPowerOnCount", "1.3.6.1.2.1.43.10.2.1.5", "Counter32", "read-only", "Contagem de ciclos de energia do marcador", "", ["printer"]),
    ("Printer-MIB", "prtConsoleDisplayBufferText", "1.3.6.1.2.1.43.16.5.1.2", "DisplayString", "read-only", "Texto exibido no painel da impressora", "", ["printer"]),
    ("Printer-MIB", "prtAlertDescription", "1.3.6.1.2.1.43.18.1.1.8", "DisplayString", "read-only", "Descricao de alerta ativo da impressora", "", ["printer"]),
]

# OIDs de coleta padrao para auditoria (scalars com .0 e tabelas com walk).
AUDIT_SCALAR_OIDS: list[tuple[str, str]] = [
    ("1.3.6.1.2.1.1.1.0", "sysDescr"),
    ("1.3.6.1.2.1.1.2.0", "sysObjectID"),
    ("1.3.6.1.2.1.1.3.0", "sysUpTime"),
    ("1.3.6.1.2.1.1.4.0", "sysContact"),
    ("1.3.6.1.2.1.1.5.0", "sysName"),
    ("1.3.6.1.2.1.1.6.0", "sysLocation"),
]

AUDIT_WALK_ROOTS: list[tuple[str, str]] = [
    ("1.3.6.1.2.1.2.2.1", "IF-MIB ifTable"),
    ("1.3.6.1.2.1.31.1.1.1", "IF-MIB ifXTable"),
    ("1.3.6.1.2.1.25.1", "HOST-RESOURCES-MIB hrSystem"),
    ("1.3.6.1.2.1.25.2.3.1", "HOST-RESOURCES-MIB hrStorageTable"),
    ("1.3.6.1.2.1.25.3.3.1", "HOST-RESOURCES-MIB hrProcessorTable"),
    ("1.3.6.1.2.1.47.1.1.1", "ENTITY-MIB entPhysicalTable"),
    ("1.3.6.1.2.1.99.1.1", "ENTITY-SENSOR-MIB entPhySensorTable"),
    ("1.3.6.1.2.1.43.5.1", "Printer-MIB prtGeneralTable"),
    ("1.3.6.1.2.1.43.11.1", "Printer-MIB prtMarkerSuppliesTable"),
    ("1.3.6.1.2.1.43.10.2", "Printer-MIB prtMarkerTable"),
    ("1.3.6.1.2.1.17.1", "BRIDGE-MIB dot1dBase"),
    ("1.3.6.1.2.1.17.2", "BRIDGE-MIB dot1dStp"),
    ("0.0.8802.1.1.2.1.3", "LLDP-MIB lldpLocPortTable"),
    ("0.0.8802.1.1.2.1.4.1.1", "LLDP-MIB lldpRemTable"),
]


def builtin_mib_entries() -> list[MibEntry]:
    """Retorna todas as entradas do catalogo embutido (MIBs padrao + PENs)."""
    entries: list[MibEntry] = []
    for module, name, oid, syntax, access, descr, unit, dtypes in _STD_OIDS:
        entries.append(
            MibEntry(
                module=module,
                name=name,
                oid=oid,
                syntax=syntax,
                max_access=access,
                status="current",
                description=descr,
                manufacturer="",
                device_types=dtypes,
                source="builtin",
                doc_url="",
                unit=unit,
                extra={"standard": True, "scalar": "." not in oid[oid.find("1.3"):] if oid.startswith("1.3") else False},
            )
        )
    for manufacturer, pen in sorted(PEN_CATALOG.items(), key=lambda kv: kv[1]):
        if manufacturer in {"Hewlett-Packard"}:
            continue
        entries.append(
            MibEntry(
                module="IANA-PEN",
                name=f"pen-{pen}-{manufacturer.lower().replace(' ', '-').replace('/', '-')}",
                oid=f"1.3.6.1.4.1.{pen}",
                syntax="OBJECT IDENTIFIER",
                max_access="not-accessible",
                status="current",
                description=(
                    f"Subarvore privada (PEN IANA {pen}) de {manufacturer}. "
                    "Importe a MIB oficial do fabricante em central_equipamentos/mibs/ "
                    "para consultar OIDs proprietarios."
                ),
                manufacturer=manufacturer,
                device_types=["*"],
                source="builtin-pen",
                doc_url="https://www.iana.org/assignments/enterprise-numbers/",
                unit="",
                extra={"pen": pen, "root": True},
            )
        )
    return entries


def normalize_manufacturer(name: str) -> str:
    return (name or "").strip().lower()


def pen_for_manufacturer(manufacturer: str) -> int | None:
    target = normalize_manufacturer(manufacturer)
    if not target:
        return None
    for name, pen in PEN_CATALOG.items():
        norm = normalize_manufacturer(name)
        if norm == target or norm in target or target in norm:
            return pen
    return None


def manufacturer_from_pen(pen: int) -> str:
    return PEN_TO_MANUFACTURER.get(int(pen), "")


def manufacturer_from_oid(oid: str) -> str:
    """Extrai fabricante a partir de 1.3.6.1.4.1.<PEN>."""
    parts = [p for p in str(oid or "").strip(".").split(".") if p]
    if len(parts) >= 7 and parts[:6] == ["1", "3", "6", "1", "4", "1"]:
        try:
            return manufacturer_from_pen(int(parts[6]))
        except ValueError:
            return ""
    return ""
