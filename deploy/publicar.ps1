<#
.SYNOPSIS
    Publica Chisperío en el hosting: verifica git, compila, sube, compara hashes y corre deploy-hosting.sh por SSH.

.DESCRIPTION
    Corre desde cualquier carpeta. Pasos:
      1. El árbol de git tiene que estar limpio y HEAD == origin/main (hace `git fetch` antes).
      2. `npm run build` y arma build.tar.gz con BUILD_COMMIT (el commit que se compiló).
      3. Sube deploy/deploy-hosting.sh y build.tar.gz a ~/deploy-chisperio y compara los sha256 local vs. remoto.
      4. Ejecuta en el servidor (ssh -t) deploy-hosting.sh --ensayo, --nueva-clave-db o sin opciones.
      5. Muestra un resumen. Si fue un deploy real, recuerda revocar el token de GitHub.

    Hace 3 conexiones SSH en total (subida, verificación + ubicación de archivos, ejecución): lejos del límite de 6 cada 30 s.
    No maneja ningún secreto: el token de GitHub ya está cargado en el servidor y la clave nueva de la base la pide el script
    del servidor (read -s) directamente en tu terminal; este script nunca la ve.

    No hace commits ni push.

.PARAMETER Ensayo
    Corre deploy-hosting.sh --ensayo: solo verificaciones, no toca nada. Hacelo ANTES de cambiar la clave de la base en hPanel.

.PARAMETER NuevaClaveDb
    Deploy real con deploy-hosting.sh --nueva-clave-db (cambiá la clave en hPanel justo antes). Sin parámetros: deploy real sin cambio de clave.

.PARAMETER SoloLocal
    Para probar: hace los pasos 1 y 2 y se detiene antes de conectarse al servidor.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy\publicar.ps1 -Ensayo
    powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy\publicar.ps1 -NuevaClaveDb
#>
[CmdletBinding()]
param(
    [switch]$Ensayo,
    [switch]$NuevaClaveDb,
    [switch]$SoloLocal
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2

# --- Configuración ---------------------------------------------------------------------------------------------------------------------
$repo     = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$alias    = 'chisperio-hosting'
$ssh      = Join-Path $env:SystemRoot 'System32\OpenSSH\ssh.exe'
$scp      = Join-Path $env:SystemRoot 'System32\OpenSSH\scp.exe'
$sshOpts  = @('-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'ConnectTimeout=15')
$rama     = 'main'
$stage    = Join-Path $env:TEMP 'chisperio-deploy'
$shLocal  = Join-Path $repo 'deploy\deploy-hosting.sh'
$tgzLocal = Join-Path $stage 'build.tar.gz'

# --- Presentación ----------------------------------------------------------------------------------------------------------------------
$resumen = New-Object System.Collections.Generic.List[string]
$script:t0 = Get-Date
$script:paso = 'inicio'

function Paso([string]$texto) {
    Cerrar-Paso
    $script:paso = $texto
    $script:t0 = Get-Date
    Write-Host ''
    Write-Host "==> $texto" -ForegroundColor Cyan
}
function Cerrar-Paso {
    if ($script:paso -ne 'inicio') {
        $seg = [int]((Get-Date) - $script:t0).TotalSeconds
        $resumen.Add(('{0,-58} OK  {1,4}s' -f $script:paso, $seg))
    }
}
function Ok([string]$texto)    { Write-Host "[ok] $texto" -ForegroundColor Green }
function Aviso([string]$texto) { Write-Host "[aviso] $texto" -ForegroundColor Yellow }
function Frenar([string]$texto) { throw $texto }

function Nativo([scriptblock]$bloque) {   # PS 5.1: con ErrorActionPreference=Stop cualquier línea por stderr de un exe (avisos de npm/ssh) corta el script; los exe se controlan por código de salida
    $previo = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $bloque } finally { $ErrorActionPreference = $previo }
}
function Ejecutar-Nativo([string]$que, [scriptblock]$bloque) {   # corre un comando externo y frena si su código de salida no es 0
    Nativo $bloque | Out-Host
    if ($LASTEXITCODE -ne 0) { Frenar "$que falló (código $LASTEXITCODE)." }
}

# --- Programa --------------------------------------------------------------------------------------------------------------------------
$codigo = 0
$script:enServidor = $false
$modo = 'DEPLOY REAL'
if ($Ensayo) { $modo = 'ENSAYO (no toca nada)' }
elseif ($SoloLocal) { $modo = 'SOLO LOCAL (no se conecta al servidor)' }
elseif ($NuevaClaveDb) { $modo = 'DEPLOY REAL con --nueva-clave-db' }
$remotoArgs = ''
if ($Ensayo) { $remotoArgs = ' --ensayo' } elseif ($NuevaClaveDb) { $remotoArgs = ' --nueva-clave-db' }

try {
    if ($Ensayo -and $NuevaClaveDb) { Frenar 'Elegí uno: -Ensayo (antes de cambiar la clave en hPanel) o -NuevaClaveDb (deploy real, justo después de cambiarla).' }
    Write-Host "*** publicar.ps1 - $modo ***" -ForegroundColor Cyan

    Paso '0 - Herramientas'
    foreach ($cmd in 'git', 'npm.cmd', 'tar') {
        if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Frenar "No encuentro '$cmd' en el PATH." }
    }
    if (-not $SoloLocal) {
        foreach ($exe in $ssh, $scp) { if (-not (Test-Path $exe)) { Frenar "No encuentro $exe (cliente OpenSSH de Windows)." } }
    }
    if (-not (Test-Path $shLocal)) { Frenar "Falta $shLocal." }
    # El script de bash tiene que tener finales de línea LF: con CRLF el servidor lo rechaza.
    if ([System.IO.File]::ReadAllBytes($shLocal) -contains 13) { Frenar 'deploy-hosting.sh tiene finales de línea CRLF (bash no lo va a poder correr). Revisá .gitattributes / core.autocrlf y volvé a sacarlo de git.' }
    Ok 'git, npm, tar y OpenSSH disponibles; deploy-hosting.sh con finales LF'

    # 1 -------------------------------------------------------------------------------------------------------------------------------
    Paso '1 - Git: árbol limpio y HEAD == origin/main'
    Push-Location $repo
    try {
        Ejecutar-Nativo 'git fetch' { git fetch origin }
        $actual = (git rev-parse --abbrev-ref HEAD).Trim()
        if ($actual -ne $rama) { Frenar "Estás en la rama '$actual' y se despliega '$rama'. Hacé: git switch $rama" }
        $sucio = @(git status --porcelain)
        if ($sucio.Count -gt 0) {
            Write-Host ($sucio -join "`n") -ForegroundColor Yellow
            Frenar "El árbol de git NO está limpio ($($sucio.Count) cambio/s, arriba). Hacé el commit (y el push) a mano y volvé a correr."
        }
        $head   = (git rev-parse HEAD).Trim()
        $remoto = (git rev-parse "origin/$rama").Trim()
        if ($head -ne $remoto) {
            $adelante = (git rev-list --count "origin/$rama..HEAD").Trim()
            $atras    = (git rev-list --count "HEAD..origin/$rama").Trim()
            Frenar "HEAD ($($head.Substring(0,7))) no es origin/$rama ($($remoto.Substring(0,7))): tenés $adelante commit/s sin subir y te faltan $atras. Hacé git push (o git pull) y volvé a correr."
        }
        Ok "Árbol limpio y HEAD == origin/$rama == $($head.Substring(0,7))"

            # 2 -----------------------------------------------------------------------------------------------------------------------
            Paso '2 - npm run build y build.tar.gz'
            Ejecutar-Nativo 'npm run build' { npm.cmd run build }   # npm.cmd y no el shim npm.ps1: este no soporta Set-StrictMode
            if (-not (Test-Path (Join-Path $repo 'public\build\manifest.json'))) { Frenar 'El build no generó public\build\manifest.json.' }
            if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
            New-Item -ItemType Directory $stage | Out-Null
            Copy-Item (Join-Path $repo 'public\build') (Join-Path $stage 'build') -Recurse
            [System.IO.File]::WriteAllText((Join-Path $stage 'BUILD_COMMIT'), $head)
            Ejecutar-Nativo 'tar' { tar -czf $tgzLocal -C $stage BUILD_COMMIT build }
            $lista = @(tar -tzf $tgzLocal)
            if (($lista -notcontains 'BUILD_COMMIT') -or ($lista -notcontains 'build/manifest.json')) { Frenar 'build.tar.gz quedó incompleto.' }
            if ((git rev-parse HEAD).Trim() -ne $head) { Frenar 'HEAD cambió mientras se compilaba.' }
            $mb = [math]::Round((Get-Item $tgzLocal).Length / 1MB, 2)
            Ok "build.tar.gz del commit $($head.Substring(0,7)): $mb MB, $(($lista | Where-Object { $_ -like 'build/assets/*' }).Count) archivos en assets"
    }
    finally { Pop-Location }

    if ($SoloLocal) {
        Cerrar-Paso; $script:paso = 'inicio'
        Aviso '-SoloLocal: me detengo acá, no me conecté al servidor.'
    }
    else {
        # 3 ---------------------------------------------------------------------------------------------------------------------------
        Paso '3 - Subida y verificación de hashes (2 conexiones SSH)'
        # Un solo scp con los dos archivos (a la home); después UNA conexión mueve a ~/deploy-chisperio, da permisos y calcula los sha256.
        Ejecutar-Nativo 'scp' { & $scp @sshOpts $shLocal $tgzLocal "${alias}:" }
        $remotoCmd = 'mkdir -p ~/deploy-chisperio && mv -f ~/deploy-hosting.sh ~/build.tar.gz ~/deploy-chisperio/ && chmod 700 ~/deploy-chisperio ~/deploy-chisperio/deploy-hosting.sh && cd ~/deploy-chisperio && sha256sum deploy-hosting.sh build.tar.gz'
        $salida = @(Nativo { & $ssh @sshOpts $alias $remotoCmd })
        if ($LASTEXITCODE -ne 0) { Frenar "No pude ubicar los archivos en el servidor (código $LASTEXITCODE)." }

        $remotos = @{}
        foreach ($linea in $salida) { if ($linea -match '^([0-9a-f]{64})\s+\*?(\S+)\s*$') { $remotos[$Matches[2]] = $Matches[1] } }
        $locales = @{
            'deploy-hosting.sh' = (Get-FileHash $shLocal -Algorithm SHA256).Hash.ToLower()
            'build.tar.gz'      = (Get-FileHash $tgzLocal -Algorithm SHA256).Hash.ToLower()
        }
        foreach ($nombre in 'deploy-hosting.sh', 'build.tar.gz') {
            if (-not $remotos.ContainsKey($nombre)) { Frenar "El servidor no devolvió el sha256 de $nombre." }
            if ($remotos[$nombre] -ne $locales[$nombre]) {
                Frenar "El sha256 de $nombre NO coincide (local $($locales[$nombre].Substring(0,12))... / servidor $($remotos[$nombre].Substring(0,12))...). No corro nada: volvé a intentar."
            }
            Ok "$nombre  sha256 $($locales[$nombre].Substring(0,16))...  (local == servidor)"
        }
        Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue

        # 4 ---------------------------------------------------------------------------------------------------------------------------
        Paso "4 - En el servidor: deploy-hosting.sh$remotoArgs (1 conexión SSH, interactiva)"
        $script:enServidor = $true
        Write-Host ''
        # Llamada directa (no dentro de una función): así el ssh hereda la consola y los prompts (read -s, «Escribí DEPLOY») salen al instante.
        $previo = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        & $ssh -t @sshOpts $alias "bash ~/deploy-chisperio/deploy-hosting.sh$remotoArgs"
        $codigo = $LASTEXITCODE
        $ErrorActionPreference = $previo
        Write-Host ''
        if ($codigo -ne 0) { Frenar "deploy-hosting.sh$remotoArgs terminó con código $codigo (lo que pasó está arriba: si el sitio estaba en mantenimiento, el script ya intentó volver atrás)." }
        Ok "deploy-hosting.sh$remotoArgs terminó bien"
    }
}
catch {
    if ($codigo -eq 0) { $codigo = 1 }
    Write-Host ''
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    $resumen.Add(('{0,-58} FALLÓ' -f $script:paso))
    $script:paso = 'inicio'
}

# --- Resumen ---------------------------------------------------------------------------------------------------------------------------
Cerrar-Paso
Write-Host ''
Write-Host '============================ RESUMEN ============================' -ForegroundColor Cyan
foreach ($l in $resumen) { Write-Host "  $l" }
Write-Host ''
Write-Host "  Modo: $modo"
if ($codigo -eq 0) {
    if ($SoloLocal) {
        Write-Host '  Local OK: git limpio, build hecho. Nada se subió.' -ForegroundColor Green
    }
    elseif ($Ensayo) {
        Write-Host '  ENSAYO OK: no se tocó nada en el servidor.' -ForegroundColor Green
        Write-Host '  Siguiente: cambiá la clave de la base en hPanel y corré  publicar.ps1 -NuevaClaveDb  (o sin parámetros si no la cambiás).'
    }
    else {
        Write-Host '  DEPLOY OK.' -ForegroundColor Green
    }
}
else {
    Write-Host "  TERMINÓ CON ERROR (código $codigo). Revisá los mensajes de arriba." -ForegroundColor Red
}
if ($script:enServidor -and -not $Ensayo) {
    Write-Host ''
    Write-Host '  >> REVOCÁ AHORA el token de GitHub del deploy: GitHub -> Settings -> Developer settings -> Personal access tokens.' -ForegroundColor Yellow
    Write-Host '     (Solo GitHub puede revocarlo. Si el servidor avisó "NO pude borrar el token de composer", borrá también ~/.config/composer/auth.json en el hosting.)' -ForegroundColor Yellow
}
exit $codigo
