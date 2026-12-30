"""Central Universal de Equipamentos.

Pacote local para descoberta, identificacao, auditoria e gerenciamento de
equipamentos conectados por diferentes tecnologias (LAN, Wi-Fi, Bluetooth/BLE,
USB, serial, SNMP, HTTP/HTTPS, SSH, MQTT, Modbus e alvos remotos autorizados).

Executa no PC/servidor local onde estao as interfaces de hardware; nao depende
do firmware do ESP32 (que permanece com foco em acesso remoto e pouca Flash).
"""

from __future__ import annotations

__version__ = "1.0.0"
__all__ = ["__version__"]
