$conns = Get-NetTCPConnection -LocalPort 4190 -State Listen -ErrorAction SilentlyContinue
foreach ($c in $conns) {
  if ($c.OwningProcess -gt 0) {
    Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
    Write-Output "Stopped Kenangan server (PID $($c.OwningProcess))"
  }
}
