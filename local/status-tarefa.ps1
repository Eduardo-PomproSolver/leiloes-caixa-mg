# Mostra o estado da tarefa agendada e as últimas linhas do log do envio.
$nome = 'Leiloes Caixa MG - enviar lista'
Get-ScheduledTaskInfo -TaskName $nome | Format-List LastRunTime, LastTaskResult, NextRunTime
$log = Join-Path $env:LOCALAPPDATA 'LeiloesCaixaMG\enviar.log'
if (Test-Path $log) { Get-Content $log -Encoding UTF8 -Tail 10 } else { Write-Output "Sem log ainda em $log" }
