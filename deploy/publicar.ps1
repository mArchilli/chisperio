<#
.SYNOPSIS
    Publica Chisperío en el hosting: verifica git, compila, sube, compara hashes y corre deploy-hosting.sh por SSH.

.DESCRIPTION
    Corre desde cualquier carpeta. Pasos:
      1. El árbol de git tiene que estar limpio y HEAD == origin/main (hace `git fetch` antes).
      2. `npm run build` y arma build.tar.gz con BUILD_COMMIT (el commit que se compiló). Después arma vendor.tar.gz: git archive de
         HEAD en una carpeta temporal limpia, comprueba que el composer.lock sirve para PHP 8.2.35 y las extensiones del hosting
         (sin tocar composer.json) y corre `composer install --no-dev --prefer-dist --no-scripts --optimize-autoloader` con el lock
         tal cual. El hosting tiene proc_open deshabilitado: composer no corre allá y no se usa token de GitHub en el servidor.
      3. Sube deploy/deploy-hosting.sh, build.tar.gz y vendor.tar.gz a ~/deploy-chisperio y compara los sha256 local vs. remoto.
      4. Ejecuta en el servidor (ssh -t) deploy-hosting.sh --ensayo, --nueva-clave-db o sin opciones.
      5. Muestra un resumen.

    Hace 3 conexiones SSH en total (subida, verificación + ubicación de archivos, ejecución): lejos del límite de 6 cada 30 s.
    No maneja ningún secreto: la clave nueva de la base la pide el script del servidor (read -s) directamente en tu terminal;
    este script nunca la ve. Necesita composer, npm, git y tar en el PATH, y acceso a rukoz/core-client desde tu composer (token o SSH).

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
    [switch]$SoloLocal,
    [switch]$Actualizacion   # deploy corriente sobre un servidor ya migrado: sin rotar APP_KEY ni tocar flags del .env (deploy-hosting.sh --actualizacion)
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
$vendorLocal = Join-Path $stage 'vendor.tar.gz'
# El hosting (Hostinger compartido): PHP de la CLI 8.2.35 con proc_open deshabilitado -> composer no corre allá y vendor/ se arma acá.
# Extensiones del PHP del hosting (php -m, relevamiento del 2026-11-01), en minúsculas. Si el hosting cambia, actualizar esta lista.
$phpServidor = '8.2.35'
$extServidor = @('bcmath','bz2','calendar','core','ctype','curl','date','dom','exif','fileinfo','filter','ftp','gd','gettext','gmp','hash','iconv','igbinary','imagick','imap','intl','json','libxml','mbstring','msgpack','mysqli','mysqlnd','openssl','pcntl','pcre','pdo','pdo_mysql','pdo_sqlite','phar','posix','random','readline','reflection','session','shmop','simplexml','soap','sockets','spl','sqlite3','standard','sysvmsg','sysvsem','sysvshm','tidy','timezonedb','tokenizer','xml','xmlreader','xmlrpc','xmlwriter','xsl','zend opcache','zip','zlib')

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
if ($Actualizacion) { $remotoArgs += ' --actualizacion'; $modo += ' [actualización corriente]' }

try {
    if ($Ensayo -and $NuevaClaveDb) { Frenar 'Elegí uno: -Ensayo (antes de cambiar la clave en hPanel) o -NuevaClaveDb (deploy real, justo después de cambiarla).' }
    if ($Actualizacion -and $NuevaClaveDb) { Frenar '-Actualizacion no se combina con -NuevaClaveDb.' }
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

            # 2b ----------------------------------------------------------------------------------------------------------------------
            # El hosting tiene proc_open deshabilitado: composer no corre allá. vendor/ se arma ACÁ, desde un git archive de HEAD y con el
            # composer.lock tal cual (sin update), y se sube como vendor.tar.gz junto con el build.
            Paso '2b - vendor.tar.gz (composer install --no-dev, en local)'
            if (-not (Get-Command composer -ErrorAction SilentlyContinue)) { Frenar "No encuentro 'composer' en el PATH." }
            $vroot = Join-Path $env:TEMP 'chisperio-vendor'
            if (Test-Path $vroot) { Remove-Item $vroot -Recurse -Force }
            $vsrc = Join-Path $vroot 'src.tar'; $vapp = Join-Path $vroot 'app'; $vchk = Join-Path $vroot 'plataforma'
            New-Item -ItemType Directory $vroot, $vapp, $vchk | Out-Null
            Ejecutar-Nativo 'git archive' { git archive --format=tar -o $vsrc HEAD }
            Ejecutar-Nativo 'tar (código de HEAD)' { tar -xf $vsrc -C $vapp }
            $lockJson  = Get-Content (Join-Path $vapp 'composer.lock') -Raw | ConvertFrom-Json
            $raizJson  = Get-Content (Join-Path $vapp 'composer.json') -Raw | ConvertFrom-Json

            # Compatibilidad con el servidor: (1) extensiones que exige el lock vs. las del PHP del hosting; (2) versión PHP 8.2.35 con
            # `composer check-platform-reqs --lock` en una carpeta aparte (composer.json mínimo con config.platform: no se toca el del repo).
            $exigidas = New-Object System.Collections.Generic.HashSet[string]
            $requires = @($raizJson.require)
            foreach ($pkg in @($lockJson.packages)) { if ($pkg.PSObject.Properties['require']) { $requires += $pkg.require } }
            foreach ($req in $requires) { foreach ($prop in $req.PSObject.Properties) { if ($prop.Name -like 'ext-*') { [void]$exigidas.Add($prop.Name.Substring(4).ToLower()) } } }
            $faltan = @($exigidas | Where-Object { $extServidor -notcontains $_ })
            if ($faltan.Count -gt 0) { Frenar "El composer.lock exige extensiones que el PHP del hosting no tiene: $($faltan -join ', '). (Lista del servidor: ver `$extServidor en publicar.ps1.)" }

            $platform = [ordered]@{ php = $phpServidor }
            foreach ($e in $extServidor) { $platform["ext-$e"] = $phpServidor }
            $reqRaiz = [ordered]@{}
            foreach ($prop in $raizJson.require.PSObject.Properties) { $reqRaiz[$prop.Name] = $prop.Value }
            $cjMin = [ordered]@{ name = 'chisperio/plataforma'; require = $reqRaiz; config = [ordered]@{ platform = $platform } }
            [System.IO.File]::WriteAllText((Join-Path $vchk 'composer.json'), ($cjMin | ConvertTo-Json -Depth 6))
            Copy-Item (Join-Path $vapp 'composer.lock') (Join-Path $vchk 'composer.lock')
            Ejecutar-Nativo "composer check-platform-reqs (PHP $phpServidor)" { composer check-platform-reqs --lock --no-dev --no-interaction --working-dir=$vchk }
            Ok "composer.lock compatible con PHP $phpServidor y con las $($exigidas.Count) extensiones que exige ($(($exigidas | Sort-Object) -join ', '))"

            Ejecutar-Nativo 'composer install' { composer install --no-dev --prefer-dist --no-interaction --no-scripts --optimize-autoloader --working-dir=$vapp }
            foreach ($necesario in 'vendor\autoload.php', 'vendor\composer\platform_check.php', 'vendor\rukoz\core-client\composer.json') {
                if (-not (Test-Path (Join-Path $vapp $necesario))) { Frenar "El vendor generado no trae $necesario." }
            }
            if (Test-Path (Join-Path $vapp 'vendor\phpunit')) { Frenar 'El vendor generado trae dependencias de desarrollo (phpunit).' }
            $instalado = (Get-Content (Join-Path $vapp 'vendor\composer\installed.json') -Raw | ConvertFrom-Json).packages | Where-Object { $_.name -eq 'rukoz/core-client' }
            if (-not $instalado) { Frenar 'rukoz/core-client no figura en vendor\composer\installed.json.' }
            [System.IO.File]::WriteAllText((Join-Path $vapp 'BUILD_COMMIT'), $head)
            Ejecutar-Nativo 'tar (vendor)' { tar -czf $vendorLocal -C $vapp BUILD_COMMIT vendor }
            $vlista = @(tar -tzf $vendorLocal)
            foreach ($necesario in 'BUILD_COMMIT', 'vendor/autoload.php', 'vendor/composer/installed.json', 'vendor/composer/platform_check.php', 'vendor/rukoz/core-client/composer.json') {
                if ($vlista -notcontains $necesario) { Frenar "vendor.tar.gz quedó incompleto: falta $necesario." }
            }
            if ((git rev-parse HEAD).Trim() -ne $head) { Frenar 'HEAD cambió mientras se armaba el vendor.' }
            $vmb = [math]::Round((Get-Item $vendorLocal).Length / 1MB, 2)
            Ok "vendor.tar.gz del commit $($head.Substring(0,7)): $vmb MB, $($vlista.Count) entradas, rukoz/core-client $($instalado.version)"
            Remove-Item $vroot -Recurse -Force -ErrorAction SilentlyContinue
    }
    finally { Pop-Location }

    if ($SoloLocal) {
        Cerrar-Paso; $script:paso = 'inicio'
        Aviso '-SoloLocal: me detengo acá, no me conecté al servidor.'
    }
    else {
        # 3 ---------------------------------------------------------------------------------------------------------------------------
        Paso '3 - Subida y verificación de hashes (2 conexiones SSH)'
        # Un solo scp con los tres archivos (a la home); después UNA conexión mueve a ~/deploy-chisperio, da permisos y calcula los sha256.
        Ejecutar-Nativo 'scp' { & $scp @sshOpts $shLocal $tgzLocal $vendorLocal "${alias}:" }
        $remotoCmd = 'mkdir -p ~/deploy-chisperio && mv -f ~/deploy-hosting.sh ~/build.tar.gz ~/vendor.tar.gz ~/deploy-chisperio/ && chmod 700 ~/deploy-chisperio ~/deploy-chisperio/deploy-hosting.sh && cd ~/deploy-chisperio && sha256sum deploy-hosting.sh build.tar.gz vendor.tar.gz'
        $salida = @(Nativo { & $ssh @sshOpts $alias $remotoCmd })
        if ($LASTEXITCODE -ne 0) { Frenar "No pude ubicar los archivos en el servidor (código $LASTEXITCODE)." }

        $remotos = @{}
        foreach ($linea in $salida) { if ($linea -match '^([0-9a-f]{64})\s+\*?(\S+)\s*$') { $remotos[$Matches[2]] = $Matches[1] } }
        $locales = @{
            'deploy-hosting.sh' = (Get-FileHash $shLocal -Algorithm SHA256).Hash.ToLower()
            'build.tar.gz'      = (Get-FileHash $tgzLocal -Algorithm SHA256).Hash.ToLower()
            'vendor.tar.gz'     = (Get-FileHash $vendorLocal -Algorithm SHA256).Hash.ToLower()
        }
        foreach ($nombre in 'deploy-hosting.sh', 'build.tar.gz', 'vendor.tar.gz') {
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
    Write-Host '  >> El servidor ya no usa token de GitHub. Si quedó activo alguno de los intentos anteriores, revocalo en GitHub:' -ForegroundColor Yellow
    Write-Host '     Settings -> Developer settings -> Personal access tokens. (Si el servidor avisó que borró un auth.json, era un resto de esos intentos.)' -ForegroundColor Yellow
}
exit $codigo
