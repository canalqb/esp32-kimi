<#
.SYNOPSIS
  Agente local somente leitura (porta TCP 8768) para o ESP32 consultar:
  - Estado do Windows Update (100% atualizado ou KBs pendentes)
  - Desempenho do equipamento (CPU %, RAM %, Disco %, Uptime)
.DESCRIPTION
  Usa TcpListener (nao exige URLACL) e a API COM oficial Microsoft.Update.Session.
  Cache de 10 minutos para evitar buscas repetidas no Windows Update.
#>
param(
  [int]$Port = 8768,
  [int]$CacheMinutes = 10
)

$ErrorActionPreference = 'SilentlyContinue'
$script:CacheJson = $null
$script:CacheAt = [DateTime]::MinValue

function Get-WinAuditPayload {
  $now = Get-Date
  if ($script:CacheJson -and ($now - $script:CacheAt).TotalMinutes -lt $CacheMinutes) {
    return $script:CacheJson
  }

  $os = Get-CimInstance Win32_OperatingSystem
  $cpu = @(Get-CimInstance Win32_Processor)
  $cpuPct = 0
  if ($cpu.Count -gt 0) {
    $loads = @($cpu | Where-Object { $null -ne $_.LoadPercentage } | ForEach-Object { [double]$_.LoadPercentage })
    if ($loads.Count -gt 0) { $cpuPct = [Math]::Round(($loads | Measure-Object -Average).Average, 1) }
  }

  $ramTotalGb = if ($os.TotalVisibleMemorySize) { [Math]::Round($os.TotalVisibleMemorySize / 1MB, 2) } else { 0 }
  $ramFreeGb  = if ($os.FreePhysicalMemory) { [Math]::Round($os.FreePhysicalMemory / 1MB, 2) } else { 0 }
  $ramUsedGb  = [Math]::Max(0, [Math]::Round($ramTotalGb - $ramFreeGb, 2))
  $ramPct     = if ($ramTotalGb -gt 0) { [Math]::Round(($ramUsedGb / $ramTotalGb) * 100, 1) } else { 0 }

  $uptimeH = 0
  if ($os.LastBootUpTime) {
    $uptimeH = [Math]::Round(($now - $os.LastBootUpTime).TotalHours, 1)
  }

  $disks = @()
  $diskMaxPct = 0
  foreach ($d in (Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3")) {
    if ($d.Size -gt 0) {
      $tot = [Math]::Round($d.Size / 1GB, 1)
      $free = [Math]::Round($d.FreeSpace / 1GB, 1)
      $used = [Math]::Round($tot - $free, 1)
      $pct = [Math]::Round(($used / $tot) * 100, 1)
      if ($pct -gt $diskMaxPct) { $diskMaxPct = $pct }
      $disks += [ordered]@{ drive = $d.DeviceID; total_gb = $tot; used_gb = $used; free_gb = $free; pct = $pct }
    }
  }

  $pending = @()
  $wuaOk = $false
  $wuaErr = ''
  $rebootPending = $false
  try {
    $sysInfo = New-Object -ComObject Microsoft.Update.SystemInfo
    $rebootPending = [bool]$sysInfo.RebootRequired
  } catch {}

  try {
    $session = New-Object -ComObject Microsoft.Update.Session
    $searcher = $session.CreateUpdateSearcher()
    $res = $searcher.Search("IsInstalled=0 and Type='Software' and IsHidden=0")
    $wuaOk = $true
    $count = 0
    foreach ($u in $res.Updates) {
      $count++
      if ($pending.Count -lt 20) {
        $kb = ''
        if ($u.KBArticleIDs -and $u.KBArticleIDs.Count -gt 0) { $kb = 'KB' + $u.KBArticleIDs.Item(0) }
        $pending += [ordered]@{
          kb = $kb
          title = ([string]$u.Title).Substring(0, [Math]::Min(90, ([string]$u.Title).Length))
          severity = if ($u.MsrcSeverity) { [string]$u.MsrcSeverity } else { 'Normal' }
          reboot = [bool]$u.RebootRequired
        }
      }
    }
  } catch {
    $wuaErr = $_.Exception.Message
  }

  $obj = [ordered]@{
    agent_available = $true
    hostname = $env:COMPUTERNAME
    os_name = [string]$os.Caption
    os_version = [string]$os.Version
    os_build = [string]$os.BuildNumber
    uptime_hours = $uptimeH
    perf = [ordered]@{
      cpu_pct = $cpuPct
      ram_total_gb = $ramTotalGb
      ram_used_gb = $ramUsedGb
      ram_pct = $ramPct
      disk_max_pct = $diskMaxPct
      disks = $disks
    }
    wua_ok = $wuaOk
    wua_error = $wuaErr
    up_to_date = ($wuaOk -and $pending.Count -eq 0 -and -not $rebootPending)
    pending_count = if ($wuaOk) { [int]$res.Updates.Count } else { -1 }
    reboot_pending = $rebootPending
    pending_updates = $pending
    checked_at = $now.ToString('o')
  }

  $script:CacheJson = ($obj | ConvertTo-Json -Depth 5 -Compress)
  $script:CacheAt = $now
  return $script:CacheJson
}

$listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Any, $Port)
$listener.Start()
Write-Host "[CanalQb WinAgent] Escutando na porta $Port (GET /win-updates)..."

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 2000
      $client.SendTimeout = 5000
      $stream = $client.GetStream()
      $buf = New-Object byte[] 1024
      $n = $stream.Read($buf, 0, $buf.Length)
      $req = [Text.Encoding]::ASCII.GetString($buf, 0, $n)
      if ($req -match '^GET\s+/win-updates') {
        $json = Get-WinAuditPayload
        $bodyBytes = [Text.Encoding]::UTF8.GetBytes($json)
        $hdr = "HTTP/1.0 200 OK`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($bodyBytes.Length)`r`nConnection: close`r`n`r`n"
        $hdrBytes = [Text.Encoding]::ASCII.GetBytes($hdr)
        $stream.Write($hdrBytes, 0, $hdrBytes.Length)
        $stream.Write($bodyBytes, 0, $bodyBytes.Length)
      } else {
        $msg = [Text.Encoding]::ASCII.GetBytes("HTTP/1.0 404 Not Found`r`nConnection: close`r`n`r`n")
        $stream.Write($msg, 0, $msg.Length)
      }
      $stream.Flush()
    } catch {} finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
