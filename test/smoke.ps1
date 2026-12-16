param([string]$Zotero = 'D:\tools\Zotero\zotero.exe')
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Zotero -PathType Leaf)) { throw "找不到 Zotero 程序。" }
$project = Split-Path -Path $PSScriptRoot -Parent
python -B (Join-Path $project 'build.py')
if ($LASTEXITCODE -ne 0) { throw "打包失败。" }
$folder = python -B (Join-Path $PSScriptRoot 'prepare.py')
if ($LASTEXITCODE -ne 0 -or -not $folder) { throw "测试配置创建失败。" }
$folder = (Resolve-Path -LiteralPath $folder).Path
$testRoot = (Resolve-Path -LiteralPath (Join-Path $project '.tests')).Path
if ((Split-Path $folder -Parent) -ne $testRoot -or (Split-Path $folder -Leaf) -notmatch '^PageGloss-[\w-]+$') {
    throw "临时目录路径异常。"
}
Write-Output $folder
$server = Join-Path $PSScriptRoot 'server.py'
Start-Process -FilePath 'python.exe' -ArgumentList "-B `"$server`" `"$folder`"" -WindowStyle Hidden
for ($i = 0; $i -lt 50 -and -not (Test-Path -LiteralPath (Join-Path $folder 'server.txt')); $i++) {
    Start-Sleep -Milliseconds 100
}
if (-not (Test-Path -LiteralPath (Join-Path $folder 'server.txt'))) { throw "模拟接口启动失败。" }
$library = Join-Path $folder 'library'
$argsList = "-no-remote -headless -profile `"$folder`" -datadir `"$library`" -purgecaches -ZoteroDebugText"
$proc = Start-Process -FilePath $Zotero -ArgumentList $argsList -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $folder 'stdout.log') -RedirectStandardError (Join-Path $folder 'stderr.log')
$done = Join-Path $folder 'done.json'
for ($i = 0; $i -lt 360 -and -not (Test-Path -LiteralPath $done) -and -not $proc.HasExited; $i++) {
    Start-Sleep -Milliseconds 250
}
if (-not (Test-Path -LiteralPath $done)) { throw "测试未完成。请检查 $folder 中的日志，测试进程号为 $($proc.Id)。" }
$result = Get-Content -Encoding UTF8 -Raw -LiteralPath $done | ConvertFrom-Json
$result.log
if (-not $result.ok) { throw "Zotero 集成测试失败。" }
