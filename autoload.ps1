$TerminalRoot = "C:\Users\Administrator\Desktop\rishi-terminal"
$AutoFiles = @("config\settings.json","config\env.ps1","scripts\powershell\functions.ps1","scripts\powershell\aliases.ps1","scripts\powershell\prompt.ps1","startup\init.ps1")
foreach ($file in $AutoFiles) {
    $fullPath = Join-Path $TerminalRoot $file
    if (Test-Path $fullPath) { . $fullPath }
}
