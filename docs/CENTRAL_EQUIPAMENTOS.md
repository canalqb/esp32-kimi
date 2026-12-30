# Central Universal de Equipamentos (`central_equipamentos/`)

Sistema local modular de **descoberta, identificação inteligente, auditoria obrigatória MIB/OID/SNMP, inventário persistente e gerenciamento de equipamentos**, independente da tecnologia de conexão.

> **Nuvem vs. PC Local:** a Central roda **100% no computador local (Python)** para acessar interfaces físicas (Ethernet, Wi-Fi, Bluetooth/BLE, USB, portas COM/seriais e LAN privada) sem ocupar Flash do ESP32 (já em 93,5% no FW 0.8.123). Recursos em nuvem permanecem no Supabase (`supabase/functions/`).

---

## 1. Arquitetura modular

O núcleo (`central_equipamentos/`) é separado dos adaptadores de descoberta e protocolo:

| Módulo | Responsabilidade |
|---|---|
| `config.py` | Configurações persistentes (`data/config.json`) e variáveis `CENTRAL_EQUIP_*` (padrão `read_only=true`, `allow_set=false`). |
| `models.py` | Dataclasses padronizadas (`Device`, `InterfaceInfo`, `ProtocolInfo`, `ServiceInfo`, `SnmpValue`, `MibEntry`, `AuditResult`, `DiscoveryResult`, `CredentialInfo`). |
| `crypto.py` | Cofre local criptografado (Fernet / AES-128-CBC + HMAC-SHA256) com chave em `data/vault.key` (nunca versionada). |
| `database.py` | Inventário central SQLite (`data/inventory.db`) com 10 tabelas (`devices`, `interfaces`, `protocols`, `services`, `snmp_data`, `mib_repository`, `audit_history`, `credentials`, `monitoring`, `authorized_remote_targets`) e deduplicação multi-identificador (UID, serial, MAC não aleatório, IP, endereço local). |
| `oui.py` | Normalização de MAC, detecção de MAC aleatório/multicast e lookup OUI de fabricantes. |
| `mib_catalog.py` | Catálogo embutido (~130 OIDs padrão: SNMPv2-MIB, IF-MIB, IP-MIB, TCP-MIB, UDP-MIB, HOST-RESOURCES-MIB, ENTITY-MIB, ENTITY-SENSOR-MIB, BRIDGE-MIB, LLDP-MIB, IEEE8021-Q-BRIDGE-MIB, Printer-MIB) + catálogo PEN IANA. |
| `mib_parser.py` | Parser ASN.1 SMIv1/SMIv2 em Python puro (`MODULE-IDENTITY`, `OBJECT-TYPE`, `OBJECT IDENTIFIER`, `OBJECT-IDENTITY`, `NOTIFICATION-TYPE`, `TRAP-TYPE`). |
| `mib_repository.py` | Sincronização de MIBs embutidas e importação de arquivos `.mib`/`.txt`/`.my` em `central_equipamentos/mibs/`, busca e `match_device`. |
| `snmp_codec.py` | Codec ASN.1 BER + SNMP v1/v2c/v3 USM em Python puro (`noAuthNoPriv`, `authNoPriv` MD5/SHA/SHA224/256/384/512, `authPriv` AES-128-CFB / AES-256-CFB). |
| `snmp_client.py` | Cliente SNMP (`GET`, `GETNEXT`, `GETBULK`, `WALK`, `SET` bloqueado por padrão), rate limit, transporte UDP/TCP, `probe`, `collect_standard` e interpretação de interfaces, CPU, memória, entidades, sensores (RFC 3433), suprimentos/contadores de impressora, bridge e LLDP. |
| `identification.py` | Motor de identificação multi-fonte com evidências, nível (`identified`/`partial`/`unknown`) e confiança (0–100%), incluindo regras obrigatórias de séries de impressoras. |
| `security.py` | Validação de escopo (`validate_target`, `validate_scan_range` até `/24` privado), bloqueio de varredura pública e exigência de autorização explícita para escrita/SET. |
| `reports.py` | Geração de relatórios individuais e gerais em Markdown, JSON e HTML (`data/reports/`). |
| `scheduler.py` | Agendador leve de monitoramento periódico (thread daemon). |
| `audit_engine.py` | Orquestrador do fluxo completo de auditoria (interfaces → descoberta → portas → HTTP/SSH/MQTT/Modbus → SNMP → MIB/OID → identificação → inventário → relatório → monitoramento). |
| `server.py` + `static/index.html` | API REST FastAPI (`127.0.0.1:8795`) + SPA **Central de Equipamentos** com 17 áreas e ficha do equipamento com 10 abas e indicadores visuais. |
| `discovery/` | Adaptadores independentes: `lan.py`, `wifi.py`, `bluetooth.py`, `usb.py`, `serial_ports.py`, `remote.py`, `http_probe.py`, `ssh_probe.py`, `mqtt.py`, `modbus.py`, `legacy.py` (reutiliza `ferramentas/network-local-agent.py` e `ferramentas/bt-local-agent.py`). |

---

## 2. Instalação e execução

```powershell
pip install -r ferramentas/requirements-central-equipamentos.txt
python -m central_equipamentos init
python -m central_equipamentos serve
# ou clique duas vezes em: ferramentas\iniciar-central-equipamentos.bat
```

Acesse a interface em: `http://127.0.0.1:8795`

### Comandos CLI principais

```powershell
python -m central_equipamentos init
python -m central_equipamentos interfaces
python -m central_equipamentos discover --adapter usb
python -m central_equipamentos discover --adapter serial
python -m central_equipamentos discover --adapter wifi
python -m central_equipamentos discover --adapter bluetooth --timeout 6
python -m central_equipamentos discover --adapter lan --cidr 192.168.0.0/24
python -m central_equipamentos audit --target 192.168.0.15
python -m central_equipamentos audit --target 192.168.0.50 --credential lab-v3
python -m central_equipamentos snmp-get --target 192.168.0.50 --oid 1.3.6.1.2.1.1.1.0
python -m central_equipamentos snmp-walk --target 192.168.0.50 --oid 1.3.6.1.2.1.2.2.1
python -m central_equipamentos mib-search --q prtGeneralSerialNumber
python -m central_equipamentos mib-import --file central_equipamentos/mibs/SAMPLE-PRINTER-MIB.mib
python -m central_equipamentos report
```

---

## 3. Regras de séries de impressoras (identificação automática)

Aplicadas automaticamente sobre números de série obtidos via SNMP (`prtGeneralSerialNumber` / `entPhysicalSerialNum`), USB ou cadastro:

| Prefixo | Tamanho obrigatório | Fabricante | Modelo |
|---|---:|---|---|
| `99` | 12 caracteres | Zebra Technologies | ZT411 |
| `Y` | 9 caracteres | Xerox | Série Y (Xerox) |
| `7020` | 13 caracteres | Lexmark | XM3350 |
| `4620` | 13 caracteres | Lexmark | M3350 |
| `XX` ou `XZ` | 14 caracteres | Zebra Technologies | ZQ630 |

---

## 4. Como adicionar adaptadores, MIBs, OIDs e credenciais SNMP

### Novo adaptador
1. Crie um arquivo em `central_equipamentos/discovery/` herdando de `DiscoveryAdapter` ou `ProtocolAdapter` (em `discovery/base.py`).
2. Defina `metadata = AdapterMetadata(...)`, `is_available()` e `discover()` / `probe()`.
3. Registre em `build_default_registry()` em `central_equipamentos/discovery/base.py`. Nenhuma alteração no núcleo (`audit_engine.py`, `database.py`) é necessária.

### Cadastrar MIBs e OIDs
- Copie arquivos `.mib`, `.txt`, `.my` oficiais do fabricante para `central_equipamentos/mibs/` e execute `POST /api/mib/import-dir` (ou `python -m central_equipamentos mib-import --file ...`).
- Também é possível importar texto ASN.1 diretamente na aba **SNMP / MIB / OID** da UI (`POST /api/mib/import`).
- O arquivo `central_equipamentos/mibs/SAMPLE-PRINTER-MIB.mib` é apenas exemplo para validação do parser.

### Configurar SNMP (v1 / v2c / v3)
- Cadastre credenciais na aba **Credenciais** (`POST /api/credentials`). Comunidades e senhas são cifradas no cofre local (`data/vault.key`) e nunca retornadas pela API.
- Por padrão, a Central opera em **somente leitura** (`read_only=true`, `allow_set=false`). Operações `SET` (SNMP) e escrita Modbus exigem desativar `read_only`, habilitar `allow_set`, informar `confirm=true` e `authorization` (justificativa).

---

## 5. Segurança e escopo

- Varreduras são bloqueadas para IPs públicos e faixas maiores que `/24`.
- Alvos remotos (Internet/WAN) exigem cadastro explícito prévio em **Internet e remotos** (`/api/remote-targets`).
- Token de API opcional via `CENTRAL_EQUIP_TOKEN` ou `data/config.json` (`X-API-Token` / `Authorization: Bearer`).
- `central_equipamentos/data/` é ignorado no `.gitignore` (nunca versionar banco, chave do cofre ou relatórios).

---

## 6. Testes realizados e limitações conhecidas

### Testes automatizados (`python -m unittest discover -s central_equipamentos/tests -v`)
- **114/114 testes passando** cobrindo:
  - `test_snmp_codec.py`: BER, OIDs VLQ multi-byte, PDUs, v1/v2c, vetores RFC 3414 (`maplesyrup`), HMAC truncado, SNMPv3 USM autenticado e AES-128/256-CFB.
  - `test_snmp_client.py`: `MockSnmpAgent` em loopback com v1, v2c, v3 (`noAuthNoPriv`, `authNoPriv`, `authPriv`), `GET`, `GETNEXT`, `GETBULK`, `WALK`, `SET` bloqueado/autorizado, `collect_standard` e interpretação de interfaces, CPU, memória, entidades, sensores RFC 3433, suprimentos de impressora, bridge e LLDP.
  - `test_mib.py`: catálogo embutido, PEN IANA, parser ASN.1, repositório e `match_device`.
  - `test_database.py`: deduplicação multi-identificador, MAC aleatório, cofre cifrado no SQLite e cascade delete.
  - `test_identification.py`: OUI, regras de séries Zebra/Xerox/Lexmark, SNMP, HTTP, USB, Bluetooth e bônus de consistência.
  - `test_security.py`: escopo privado/público, faixas `/24`, autorização de escrita e cofre.
  - `test_discovery.py`: TCP scan, mDNS, SSDP/UPnP, HTTP, SSH banner, MQTT CONNACK, Modbus TCP/RTU frames/CRC e descoberta real USB/Serial/Wi-Fi/BT.
  - `test_audit_engine.py` e `test_api.py`: fluxo completo ponta a ponta, relatórios MD/JSON/HTML, monitoramento e autenticação por token.

### Equipamentos e interfaces testados em hardware real (Windows local)
- Interfaces de rede/SO (`psutil` + `network-local-agent.py`), USB (`Win32_PnPEntity`), porta serial `COM3` (`ESP32-S3` VID:PID `303A:1001`) e Bluetooth conhecido (`BT5.2 Mouse`).

### Limitações conhecidas e itens ainda não testados em hardware real
- **Não testados em hardware físico real** (validados apenas contra mocks locais): roteador/switch gerenciável SNMP real, impressoras de rede reais (Zebra ZT411/ZQ630, Xerox, Lexmark XM3350/M3350), equipamentos Modbus RTU/TCP industriais reais e brokers MQTT externos.
- **Wi-Fi no Windows 11:** `netsh wlan show networks` pode ser bloqueado pela política de Localização do Windows; a Central informa a limitação e exibe a rede atual conectada sem inventar clientes associados.
- **LLDP/CDP passivo:** requer captura de pacotes (Scapy/Npcap); por padrão é coletado via LLDP-MIB quando o equipamento suporta SNMP.
- **Protocolos futuros (arquitetura extensível, ainda não implementados):** Telnet autorizado, Zigbee, Thread, Matter, Z-Wave, CAN Bus, OPC UA, BACnet e KNX.
