# Modulo Bluetooth — Descoberta, Leitura, Monitoramento e Configuracao

Camada independente e reutilizavel de comunicacao Bluetooth (BLE GATT e Bluetooth Classic SPP) integrada a `central_equipamentos`.

## 1. Requisitos e Dependencias

- **Sistema operacional**: Windows 10/11 (nativo via WinRT/PnP + PySerial, **sem dependencia de BlueZ**) ou Linux (Bleak + `/dev/rfcomm*`).
- **Python**: 3.10+ (validado em Python 3.15.2).
- **Bibliotecas**:
  - `bleak` — descoberta e comunicacao BLE GATT assincrona.
  - `pyserial` — comunicacao Bluetooth Classic SPP via portas COM / RFCOMM.
  - `fastapi` + `uvicorn` — API REST do Gateway Bluetooth.
  - `sqlite3` (nativo) — inventario, telemetria, eventos e auditoria.
  - MQTT: usa `paho-mqtt` quando instalado ou fallback nativo MQTT 3.1.1 em socket TCP (zero dependencias extras).

## 2. Instalacao

```powershell
pip install bleak pyserial fastapi uvicorn
```

## 3. Arquitetura (12 Modulos)

```text
bluetooth/
├── discovery/       # BLE Scanner (Bleak), Classic/PnP (Windows), adaptadores e unificacao
├── identification/  # Company IDs (Bluetooth SIG), OUI, classificador por evidencias, detector progressivo
├── ble/             # Conexao GATT, servicos SIG, caracteristicas, notificacoes, leitura/escrita + MTU
├── classic/         # Portas COM/RFCOMM, pareamento autorizado, serial PySerial, enquadramento/CRC
├── protocols/       # JSON, CSV, ASCII key=value/texto, Binario + registry extensivel
├── data/            # Decodificador, normalizador JSON padronizado e leitor unificado
├── configuration/   # Leitura, fluxo obrigatorio de escrita (11 etapas) e rollback
├── gateway/         # API REST (/api/bluetooth/*), MQTT (bluetooth/device/{id}/*) e ponte SNMP
├── inventory/       # SQLite: ficha de dispositivos, correlacao Wi-Fi/Ethernet e historico
├── security/        # 5 niveis de permissao, cofre de metadados de pareamento e audit_log
├── diagnostics/     # Auditoria real de adaptadores, teste de conexao e teste de protocolos
├── monitor.py       # Monitoramento continuo por dispositivo com reconexao controlada
└── tests/           # Suite unitaria e de integracao
```

## 4. Niveis de Permissao

| Nivel | Nome | Escopo |
| --- | --- | --- |
| 1 | `DISCOVERY` | Localizar dispositivos e anuncios |
| 2 | `READ` | Conectar, consultar servicos e ler informacoes |
| 3 | `MONITOR` | Ativar notificacoes e coleta continua |
| 4 | `CONFIGURE` | Alterar parametros autorizados (fluxo 11 etapas + verificacao + rollback) |
| 5 | `ADMIN` | Operacoes administrativas documentadas |

Alteracoes em equipamentos desconhecidos sao bloqueadas automaticamente.

## 5. Protocolos Suportados

- **BLE GATT**: Generic Access (`1800`), Generic Attribute (`1801`), Device Information (`180A`), Battery (`180F`), Environmental Sensing (`181A`), Heart Rate (`180D`), Nordic UART Service (`6E400001-...`). Servicos proprietarios sao preservados como `uninterpreted_raw`.
- **Classic SPP**: JSON, CSV, ASCII (`key=value` / texto), binario com CRC16-Modbus opcional. Perfis documentados para HC-05, HC-06, ESP32 Classic, impressoras SPP, RS232/RS485 (sem envio exploratorio de comandos AT).
- **Gateway**: REST (`/api/bluetooth/...`), MQTT (`bluetooth/devices`, `bluetooth/device/{id}/status|telemetry|events|configuration`) e ponte SNMP via arquivo JSON com TTL (`UNAVAILABLE` quando vencido, sem inventar OIDs).

## 6. Equipamentos e Testes (Hardware Real vs Simulacao)

### Hardware real auditado nesta maquina (Windows)
- **Adaptador real**: `Intel(R) Wireless Bluetooth(R)` (`USB\VID_8087&PID_0026`), Enumerador Classic (`BTH\MS_BTHBRB`), Enumerador BLE (`BTH\MS_BTHLE`), RFCOMM TDI (`BTH\MS_RFCOMM`).
- **Dispositivo BLE pareado detectado**: `BT5.2 Mouse` (`13:05:AA:00:07:94`) com servicos GATT `1800`, `1801`, `180A`, `180F`.

### Simulacoes automatizadas (`bluetooth/tests/test_bluetooth_module.py`)
- BLE GATT completo (Device Info, Battery, Environmental, Notification, fluxo de configuracao em 11 etapas, validacao de intervalo, bloqueio por permissao, rollback e fragmentacao MTU).
- Classic SPP (JSON, CSV, binario nao interpretado, CRC16-Modbus, trava de comandos AT).
- Gateway REST FastAPI, MQTT dry-run e ponte SNMP com expiracao TTL.

## 7. Limitacoes Conhecidas

- No Windows, a descoberta Bluetooth Classic lista dispositivos conhecidos/pareados via PnP e portas COM BT; pareamento inicial com PIN deve ser confirmado no SO (nunca contornado).
- Dispositivos HID/Audio/PAN sao classificados e identificados nos perfis, mas operacoes de escrita permanecem restritas a perfis BLE GATT e Classic SPP documentados.

## 8. Exemplos de Uso e Diagnostico

```powershell
# Rodar testes do modulo
python -m unittest discover -s bluetooth/tests -p "test_*.py" -v

# Auditar ambiente Bluetooth real pelo terminal
python -c "import asyncio, json; from bluetooth import BluetoothManager; print(json.dumps(asyncio.run(BluetoothManager().audit_environment()), indent=2, ensure_ascii=False))"

# Subir Central de Equipamentos com a aba Bluetooth e /api/bluetooth/*
python -m central_equipamentos
```
