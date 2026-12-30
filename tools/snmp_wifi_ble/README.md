# Monitoramento de Hardware por SNMP via Wi-Fi e Bluetooth (BLE Gateway)

Implementação em fases do monitoramento somente leitura por OID:
- **Wi-Fi / LAN**: SNMP direto (`collector.py`), compatível com **pysnmp 7** (`pysnmp.hlapi.v3arch.asyncio.get_cmd`) e fallback nativo zero-dependência via `central_equipamentos.snmp.snmp_client`.
- **Bluetooth (ESP32-S3 / C3 — BLE-only)**: `ble_gateway.py` lê característica GATT via `bleak`, grava leitura com timestamp e expõe via `NET-SNMP-EXTEND-MIB` marcando `UNAVAILABLE` quando vencida.

## Estrutura
- `collector.py` — Coletor único assíncrono (CSV, sem travar em host offline).
- `ble_gateway.py` — Leitor BLE (`bleak`) com reconexão automática + ponte `--read-for-snmp`.
- `devices.json` — Inventário de exemplo (gateway Linux + ESP32-S3 Wi-Fi).
- `linux_agent/temp_cpu.sh` — Temperatura da CPU (`/sys/class/thermal/thermal_zone0/temp / 1000`).
- `linux_agent/snmpd.conf.example` — Configuração Net-SNMP somente leitura restrita à LAN + `extend`.
- `linux_agent/systemd/*.service` — Serviços systemd para recuperação automática após reboot.
- `test_snmp_wifi_ble.py` — Testes unitários automatizados.

## Uso rápido
```powershell
# Rodar 1 ciclo de coleta
python tools/snmp_wifi_ble/collector.py --once

# Rodar testes unitários
python -m unittest discover -s tools/snmp_wifi_ble -p "test_*.py" -v
```

## Segurança
- Nunca use `public` em produção nem exponha UDP 161 na internet.
- Prefira SNMPv3 (`authPriv`) no Linux e isole dispositivos ESP32 SNMPv2c em VLAN/rede IoT somente leitura.
