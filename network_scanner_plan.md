# Plano de Implementação: Inventory e Identificação de Celulares na Rede

**Arquivo gerado:** 2026-12-18T23:54:16-03:00  
**Base:** Plano detalhado fornecido pelo usuário (seções 1-9)  
**Status:** Planejamento adaptado para rede doméstica com consentimento

---

## 📋 Visão Geral

Este plano implementa um **sniffer passivo** de inventário de dispositivos na rede, focado em metadados (nenhum descriptografia MITM). O coletor roda em **Linux** e captura tráfego da borda da rede (gateway/SPAN), nunca como cliente Wi-Fi comum.

### ⚠️ Restrições Importantes
- **Só para sua própria rede** ou rede com consentimento explícito (LGPD)
- **Não lê conteúdo HTTPS** nem instala agente nos dispositivos
- **Não faz MITM** (Man-in-the-Middle)
- Dados móveis (4G/5G) e VPNs tiram o aparelho do campo de visão
- Wi-Fi com isolamento de clientes (AP isolation) impede ver tráfego entre aparelhos, mas o gateway continua enxergando

---

## 🏗️ Arquitetura

```
[Celulares] → Wi-Fi → [Roteador/Gateway] ─┬─ porta espelhada (SPAN) ─→ [Coletor Linux]
                                           └─ leases DHCP / logs DNS ─→ [Coletor Linux]

Coletor: captura (Scapy/tshark) → parsers → motor de fingerprint → SQLite → painel/alertas
```

### Onde Capturar (ordem de preferência)
1. **No próprio gateway** (OpenWrt, MikroTik, pfSense ou Linux como roteador) — vê tudo
2. **Porta espelhada (SPAN)** em switch gerenciável
3. **Bridge Linux** entre roteador do provedor e o resto da rede

> *Um PC comum no Wi-Fi não vê o tráfego dos outros aparelhos, só o broadcast e o multicast. Mesmo assim ajuda, porque DHCP, mDNS e ARP são todos broadcast/multicast.*

---

## 📡 Sinais de Identificação (Núcleo do Plano)

| Sinal | Protocolo | O que Revela |
|---|---|---|
| **MAC + OUI** | ARP/DHCP | Fabricante (Apple, Samsung, Xiaomi, Motorola) |
| **Bit de MAC aleatório** | 2º dígito hex do MAC em `2, 6, A, E` | Indica MAC privado, não o real |
| **DHCP Option 12** | DHCP | Hostname (`iPhone-de-Joao`, `Galaxy-S23`, `android-a1b2c3`) |
| **DHCP Option 55** | DHCP | **Lista de parâmetros pedidos** — distingue iOS de Android e versões |
| **DHCP Option 60** | DHCP | Vendor class (`android-dhcp-14`) |
| **DHCP Option 61** | DHCP | Client-ID, às vezes estável mesmo com MAC aleatório |
| **mDNS/Bonjour** | UDP 5353 | iPhones anunciam `_companion-link._tcp`, `_airplay._tcp`, `_apple-mobdev2`; nome legível |
| **SSDP/UPnP** | UDP 1900 | Alguns Androids e TVs anunciam modelo |
| **DNS** | UDP 53 | Domínios típicos: `captive.apple.com`, `mesu.apple.com` (iOS); `connectivitycheck.gstatic.com`, `android.clients.google.com` (Android) |
| **TTL inicial** | IP | 64 = iOS/Android/Linux; 128 = Windows (exclui PCs) |
| **TLS ClientHello (JA3/JA4)** | TLS | Assinatura da pilha de rede do SO (sem ler payload) |
| **SNI** | TLS | Qual serviço é acessado (some com ECH) |
| **Volume** | Contadores | Bytes e pacotes por dispositivo |

### Regra Prática
>A combinação **DHCP Option 55 + hostname + mDNS** resolve a maioria dos casos. DNS e JA3/JA4 refinam o resultado.

---

## 🔐 O Problema do MAC Aleatório

Android 10+ e iOS 14+ usam MAC privado por SSID, e o iOS 18 pode rotacioná-lo por período. Estratégias:

1. **Chave de identidade composta**, e não só o MAC: `hash(client-id DHCP + hostname + fingerprint Opt.55 + nome mDNS)`
2. **Reconciliação:** se um MAC novo aparece com o mesmo hostname e fingerprint de um dispositivo já conhecido, o sistema sugere um vínculo ("provável mesmo aparelho") com nível de confiança.
3. **Cadastro de dispositivos autorizados:** fluxo "novo dispositivo → você nomeia" resolve para rede doméstica.
4. **Opcional na sua rede:** pedir que os aparelhos usem "MAC do dispositivo" naquele SSID.
5. **Alternativa robusta:** SSID separado com autenticação (WPA2/3-Enterprise ou PPSK), que dá identidade por usuário e não por MAC.

---

## 📅 Fases de Implementação

### Fase 1: Fundação (1 a 2 dias)
- Escolher e validar o ponto de captura (SPAN ou gateway).
- Subir o coletor Linux com Python 3.11+, Scapy ou tshark, e SQLite.
- Capturar só ARP + DHCP + mDNS e confirmar que os pacotes chegam:
  ```bash
  tcpdump -i eth0 'udp port 67 or 68 or 5353 or arp'
  ```

### Fase 2: Inventário Base (2 a 3 dias)
- Tabela `devices` (id, mac, mac_aleatorio, ip, hostname, vendor, primeira/última aparição).
- Parser de DHCP (Options 12, 55, 60, 61).
- Lookup OUI com a base IEEE (arquivo local `oui.csv`, atualizado mensalmente).
- Presença online/offline por ARP + lease, com timeout configurável.

### Fase 3: Fingerprint de SO e Modelo (3 a 5 dias)
- Base de assinaturas Option 55 → SO. Opções: Fingerbank (API e dump) ou base própria em JSON.
- Parser de mDNS (nome do aparelho, serviços anunciados).
- Heurística de DNS por domínios-sentinela.
- Campo `confianca` (0 a 100) somando os sinais, com o motivo guardado para auditoria.

### Fase 4: Tráfego e Comportamento (3 a 4 dias)
- Contadores de bytes/pacotes por dispositivo (via `conntrack`/nftables accounting ou agregação dos pacotes capturados).
- Top domínios DNS por aparelho (ou integração com logs do AdGuard Home/Pi-hole, que é mais simples e menos pesado).
- JA3/JA4 opcional, para reforçar o SO.

### Fase 5: Reconciliação de MAC Aleatório (2 a 3 dias)
- Chave composta e regras de vínculo.
- Fila "dispositivos a confirmar" com aprovação manual.

### Fase 6: Interface e Alertas (3 a 5 dias)
- API local (FastAPI) + painel simples (tabela filtrável, linha do tempo de presença).
- Alertas por Telegram/e-mail:
  - **Dispositivo novo na rede**
  - Aparelho desconhecido
  - Sumiço de aparelho crítico

### Fase 7: Hardening e Conformidade (1 a 2 dias)
- Banco com permissão restrita, retenção definida (ex.: 30 a 90 dias), logs sem payload.
- Aviso de monitoramento na rede (portal ou política) se houver terceiros ou funcionários.
- Backup do SQLite e das regras.

---

## 💻 Stack Sugerida

| Camada | Tecnologia |
|---|---|
| **Captura** | Scapy (prototipagem) ou `tshark -T ek` (desempenho), com `tcpdump` para diagnóstico |
| **Back-end** | Python 3.11+, SQLite, FastAPI |
| **Fingerprint** | Fingerbank, IEEE OUI, regras próprias em JSON |
| **Alternativas Prontas** | Zeek (logs DHCP/DNS/TLS excelentes), Fing, ntopng, NetAlertX e Pi.Alert |
| **Parte do plano pode ser só ler os logs do Zeek** |

---

## 🗃️ Estrutura Mínima do Banco SQLite

```sql
-- Devices (identidade estável quando possível)
CREATE TABLE devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chave_identidade TEXT UNIQUE,        -- hash composto, não só MAC
    mac_atual TEXT,                      -- MAC visto na última aparição
    mac_aleatorio TEXT,                  -- se detectado bit privado
    vendor TEXT,                         -- fabricantes via OUI
    hostname TEXT,                       -- DHCP Option 12
    so_estimado TEXT,                    -- Android/iOS/Windows/etc
    modelo_estimado TEXT,                -- quando detectado
    confianca INTEGER DEFAULT 0,         -- 0 a 100, soma de sinais
    nome_usuario TEXT,                   -- se cadastrado pelo usuário
    autorizado BOOLEAN DEFAULT 0         -- dispositivo cadastrado/confiável
);

-- Sightings (presença por IP/SSID)
CREATE TABLE sightings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id INTEGER,
    ip TEXT,
    ts_inicio TIMESTAMP,
    ts_fim TIMESTAMP,
    ssid_ou_vlan TEXT,
    FOREIGN KEY (device_id) REFERENCES devices(id)
);

-- Signals (metadados coletados)
CREATE TABLE signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id INTEGER,
    tipo TEXT,                         -- dhcp55, mdns_name, dns_sentinela, ttl, ja3
    valor TEXT,                        -- o valor capturado
    ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Traffic (contadores por balde de tempo)
CREATE TABLE traffic (
    device_id INTEGER,
    ts_bucket DATE,                      -- ex: data do dia
    bytes_up INTEGER DEFAULT 0,
    bytes_down INTEGER DEFAULT 0,
    PRIMARY KEY (device_id, ts_bucket)
);

-- DNS Log
CREATE TABLE dns_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id INTEGER,
    ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dominio TEXT
);
```

---

## ⚠️ Limitações

- **iOS com Private Relay** e DNS criptografado (DoH/DoT) esconde domínios; **Android com DNS privado** faz o mesmo. Solução: bloquear DoT (porta 853) e DoH conhecidos no firewall, desde que a rede seja sua.
- **Dados móveis (4G/5G)** e VPN tiram o aparelho do seu campo de visão.
- **Modelo exato** nem sempre é detectável; SO e fabricante normalmente são.
- **Wi-Fi com isolamento de clientes (AP isolation)** impede ver tráfego entre aparelhos, mas o gateway continua enxergando tudo.

---

## ✅ Critérios de Aceite

- [ ] 95% ou mais dos celulares conectados aparecem no inventário em menos de 60 segundos.
- [ ] SO identificado corretamente (Android vs iOS) em 90% ou mais dos casos.
- [ ] Um aparelho que muda de MAC é vinculado ao cadastro existente ou vai para a fila de confirmação.
- [ ] Alerta de dispositivo novo em menos de 2 minutos.
- [ ] Nenhum conteúdo HTTPS é lido ou armazenado.
- [ ] Sistema funciona passivamente sem instalar nada nos dispositivos.

---

## ❓ Para Detalhar os Comandos e Regras

Para transformar a Fase 1 e a 2 em passo a passo com código do coletor, preciso saber:

1. **Equipamento:** roteador do provedor, OpenWrt, MikroTik, UniFi ou um servidor Linux? *(define se usamos SPAN, bridge ou tcpdump direto)*
2. **Ambiente:** casa ou empresa *(muda o aviso de consentimento e a retenção de dados)*
3. **Prioridade:** só inventário e presença, ou também consumo e DNS? *(define o escopo das fases 4+)*

---

## 🚀 Próximo Passo Recomendado

Se você confirmar o equipamento e ambiente, eu gero:

1. **Comandos `tcpdump`/`tshark`** para captura inicial (Fase 1)
2. **Script Python** com Scapy para parser DHCP/ARP/mDNS (Fase 2)
3. **Estrutura SQLite** com inserção de dados (Fase 2)
4. **Motor de fingerprint** com base Option 55 (Fase 3)

Isso transforma o plano teórico em código executável em poucas horas.

**Qual o seu equipamento e ambiente?** (casa/empresa, roteador tipo, etc.)