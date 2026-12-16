param(
  [string]$ArchivoEnv = (Join-Path $PSScriptRoot '..\backend\.env'),
  [string]$Destino = (Join-Path $env:USERPROFILE 'Desktop\respaldos-venvios'),
  [string]$CarpetaPostgres = 'C:\Program Files\PostgreSQL\17\bin'
)

$pgDump = Join-Path $CarpetaPostgres 'pg_dump.exe'
$pgRestore = Join-Path $CarpetaPostgres 'pg_restore.exe'

foreach ($ruta in $ArchivoEnv, $pgDump, $pgRestore) {
  if (-not (Test-Path -LiteralPath $ruta)) { Write-Host "ERROR: no existe $ruta"; exit 1 }
}

$linea = Get-Content -LiteralPath $ArchivoEnv | Where-Object { $_ -match '^DIRECT_URL=' } | Select-Object -First 1
if (-not $linea) { Write-Host 'ERROR: el archivo .env no tiene DIRECT_URL'; exit 1 }
$direccion = $linea.Substring('DIRECT_URL='.Length).Trim().Trim('"').Trim("'")
$direccion = $direccion.Split('?')[0]
if ($direccion -notmatch '^postgres(ql)?://') { Write-Host 'ERROR: DIRECT_URL no es una direccion de PostgreSQL'; exit 1 }

New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$archivo = Join-Path $Destino ('venvios-' + (Get-Date -Format 'yyyy-MM-dd-HHmmss') + '.dump')

Write-Host 'Respaldando la base de datos (solo lectura)...'
& $pgDump --format=custom --schema=public --no-owner --no-privileges --file=$archivo --dbname=$direccion
if ($LASTEXITCODE -ne 0) {
  Write-Host "ERROR: el respaldo fallo (codigo $LASTEXITCODE). NO apliques la migracion."
  if (Test-Path -LiteralPath $archivo) { Remove-Item -LiteralPath $archivo -Confirm:$false }
  exit 1
}

$contenido = & $pgRestore --list $archivo
if ($LASTEXITCODE -ne 0) { Write-Host 'ERROR: el respaldo no se puede leer. NO apliques la migracion.'; exit 1 }

$faltan = @('Usuario', 'Envio', 'Paquete', 'Pago', 'Configuracion') | Where-Object {
  $tabla = $_
  -not ($contenido | Select-String -SimpleMatch "TABLE DATA public $tabla ")
}
if ($faltan) { Write-Host "ERROR: faltan datos de: $($faltan -join ', '). NO apliques la migracion."; exit 1 }

$tamano = [math]::Round((Get-Item -LiteralPath $archivo).Length / 1KB, 1)
Write-Host "RESPALDO CORRECTO: $archivo ($tamano KB)"
