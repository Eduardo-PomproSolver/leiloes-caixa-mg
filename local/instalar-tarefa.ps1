# Instala a tarefa diária no Agendador de Tarefas do Windows (só para o seu usuário).
# Copia enviar.mjs para %LOCALAPPDATA%\LeiloesCaixaMG e o executa a cada 15 minutos,
# das 7h30 às 22h30, sem abrir janela. Para remover:
#   Unregister-ScheduledTask -TaskName 'Leiloes Caixa MG - enviar lista' -Confirm:$false
$ErrorActionPreference = 'Stop'
$dest = Join-Path $env:LOCALAPPDATA 'LeiloesCaixaMG'
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'enviar.mjs') $dest -Force
$node = (Get-Command node).Source
$vbs = Join-Path $dest 'enviar.vbs'
Set-Content -Path $vbs -Encoding ASCII -Value ('CreateObject("WScript.Shell").Run """' + $node + '"" ""' + (Join-Path $dest 'enviar.mjs') + '""", 0, True')

$acao = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"') -WorkingDirectory $dest
$gatilho = New-ScheduledTaskTrigger -Daily -At '07:30'
$gatilho.Repetition = (New-ScheduledTaskTrigger -Once -At '07:30' -RepetitionInterval (New-TimeSpan -Minutes 15) -RepetitionDuration (New-TimeSpan -Hours 15)).Repetition
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName 'Leiloes Caixa MG - enviar lista' -Action $acao -Trigger $gatilho -Settings $config `
  -Description 'Envia a lista de imóveis da Caixa (MG) para o repositório leiloes-caixa-mg no GitHub' -Force | Out-Null
Write-Output "Tarefa instalada. Script em $dest; log em $dest\enviar.log"
