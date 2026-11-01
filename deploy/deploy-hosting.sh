#!/usr/bin/env bash
# deploy/deploy-hosting.sh — deploy de `main` en el hosting de Chisperío (Hostinger compartido) con TODAS las integraciones APAGADAS.
#
#   bash ~/deploy-chisperio/deploy-hosting.sh            deploy real (pide confirmación; interactivo: usar `ssh -t`)
#   bash ~/deploy-chisperio/deploy-hosting.sh --ensayo   solo verificaciones: NO toca nada
#   --sin-vuelta-atras                                   si algo falla, deja el sitio en mantenimiento y NO vuelve atrás solo
#   --nueva-clave-db                                     pide la NUEVA DB_PASSWORD (ya cambiada en hPanel), la escribe en el .env dentro
#                                                        de la ventana de mantenimiento y verifica que la app conecta (si no, vuelta atrás)
#
# Siempre (deploy real): rota APP_KEY dentro del mantenimiento (se cierran las sesiones; no hay datos cifrados con esa clave), borra el token
# de GitHub de composer apenas termina composer install (también si falla) y deja el .env en permisos 600 al final.
# El ensayo exige que el token de composer esté cargado (lo verifica contra GitHub) y NO lo borra.
#
# Se ejecuta como el usuario del hosting (u355976033), sin sudo. Vive en ~/deploy-chisperio junto a build.tar.gz (el `public/build`
# compilado EN LOCAL: en el hosting no se compila) y no necesita nada más del repo.
#
# Estructura del hosting (relevada): proyecto = ~/domains/chisperio.com.ar/laravel (clon de git, remote público de GitHub);
# raíz web = ~/domains/chisperio.com.ar/public_html (copia de public/ + build + contenido que NO está en git: productos, videos, mundial…).
# bootstrap/app.php usa ../public_html como public_path. Por eso el clon tiene public/ borrado a propósito y este script lo mantiene así.
#
# Qué hace, en orden (cada paso con su log; al final, un resumen):
#   0  verifica servidor, PHP/extensiones, árbol de git, token de composer, build.tar.gz (mismo commit que se despliega), base y salida
#   1  mide la tienda de hoy (códigos HTTP y título de las páginas) para comparar después
#   2  backup de archivos (laravel/ y public_html/) · mantenimiento (con clave de bypass) · backup de la base
#   3  código: git reset --hard al commit de main · public/ → public_html solo si cambió · .env con todo apagado
#   4  composer install --no-dev (rukoz/core-client desde GitHub con el token) · se borra el token · APP_KEY nueva ·
#      (con --nueva-clave-db) DB_PASSWORD nueva y prueba de conexión · migrate --force (6 de la web + 7 del paquete)
#   5  build compilado en local → public_html/build y laravel/public/build · cachés
#   6  verificación con bypass de mantenimiento: la tienda responde igual, integraciones apagadas, sin errores nuevos en el log
#   7  `artisan up`, última comprobación pública y .env a 600
#
# Si algo falla después de poner el sitio en mantenimiento: vuelta atrás AUTOMÁTICA al commit exacto que había en el servidor al empezar
# (se anota en el paso 0), con vendor, .env (APP_KEY vieja), build y base restaurados desde el backup, y el sitio vuelve a subir.
# Con --nueva-clave-db la vuelta atrás conserva la clave NUEVA de la base (la vieja ya no existe en MariaDB).
# Ojo: el commit que corre hoy el hosting NO es el tag produccion-pre-integracion (ver README del relevamiento): se vuelve al SHA real.

set -euo pipefail

# --- Lo que se espera (si cambia el repo o el hosting, este script se actualiza a conciencia) ----------------------------------------
DOM="${DOM:-$HOME/domains/chisperio.com.ar}"
APP_DIR="$DOM/laravel"
PUB_DIR="$DOM/public_html"
ENV_APP="$APP_DIR/.env"
PHP="${PHP:-php}"
COMPOSER="${COMPOSER:-composer2}"
# Carpetas donde composer guarda su auth.json global. Se miran los ARCHIVOS: preguntarle a composer (`composer config --global …`) RE-CREA un auth.json vacío cuando falta.
DIRS_COMPOSER=("${COMPOSER_HOME:-$HOME/.config/composer}" "${XDG_CONFIG_HOME:-$HOME/.config}/composer" "$HOME/.composer")
RAMA="${RAMA:-main}"
REPO_URL="https://github.com/mArchilli/chisperio.git"
BACKUP_ROOT="${BACKUP_ROOT:-$HOME/backups-chisperio}"
ESPACIO_MIN_MB=3000
PAQUETE="rukoz/core-client"
PAQUETE_VERSION="0.1.2"
PAQUETE_API="https://api.github.com/repos/mArchilli/rukoz-core-client"
MIGRACIONES_WEB=(
    2026_10_18_120000_add_marcas_de_uso_de_codigo_descuento_to_pedidos_table
    2026_10_19_120000_add_rukoz_reserva_to_pedidos_table
    2026_10_20_120000_add_confirmacion_de_venta_to_pedidos_table
    2026_10_21_120000_add_punto_y_retencion_to_pedidos_table
    2026_10_26_120000_add_tipo_entrega_to_pedidos_table
    2026_10_27_120000_create_sucursales_tables
)
PENDIENTES_ESPERADAS=13      # 6 de la web + 7 del paquete (rukoz_requests, inbox, estado, pedidos, stock, compensaciones, revisado_at)
SUCURSALES_ESPERADAS=2
PROVINCIAS_ESPERADAS=24
EXTENSIONES=(bcmath ctype curl dom fileinfo filter gd intl json mbstring openssl pdo_mysql tokenizer xml zip)
RUTAS_IGUALES=(/ /tienda /contacto /login /robots.txt /sw.js)   # existen hoy: tienen que responder igual
RUTAS_NUEVAS=(/carrito /checkout)                                 # existen recién con main: tienen que dar 200
FLAGS_APAGADOS=(RUKOZ_INTEGRACION INTEGRACION_CATALOGO INTEGRACION_STOCK INTEGRACION_CHECKOUT INTEGRACION_CONFIRMACION)

# --- Presentación ------------------------------------------------------------------------------------------------------------------
if [ -t 1 ]; then
    C_PASO=$'\033[1;36m'; C_OK=$'\033[32m'; C_AVISO=$'\033[33m'; C_ERROR=$'\033[1;31m'; C_FIN=$'\033[0m'
else
    C_PASO=''; C_OK=''; C_AVISO=''; C_ERROR=''; C_FIN=''
fi

log()   { printf '%s\n' "$*"; }
paso()  { cerrar_paso; PASO_ACTUAL="$1"; PASO_T0=$SECONDS; printf '\n%s==> %s%s\n' "$C_PASO" "$1" "$C_FIN"; }
ok()    { printf '%s✓%s %s\n' "$C_OK" "$C_FIN" "$*"; }
aviso() { printf '%s[aviso]%s %s\n' "$C_AVISO" "$C_FIN" "$*" >&2; }
fallar() { printf '%s[ERROR]%s %s\n' "$C_ERROR" "$C_FIN" "$*" >&2; exit 1; }

# --- Estado ------------------------------------------------------------------------------------------------------------------------
ENSAYO=0
SIN_VUELTA_ATRAS=0
TERMINADO=0
PASO_ACTUAL="inicio"
PASO_T0=$SECONDS
SISTEMA_TOCADO=0       # 1 desde que se pone el sitio en mantenimiento (antes de eso no se cambió nada)
CODIGO_TOCADO=0        # 1 desde el primer cambio al código / .env
VENDOR_TOCADO=0        # 1 desde que composer puede haber tocado vendor/
BASE_TOCADA=0          # 1 desde que corre migrate
BUILD_TOCADO=0         # 1 desde que se copia el build
LOG_ACTIVO=0           # 1 mientras la salida va también al archivo de log (iniciar_log)
TEE_PID=""
TEE_OPCIONES=()        # --output-error=warn si el tee del servidor lo soporta (lo decide verificar_capacidades)
CONFIRMADO=0           # 1 desde que se escribió DEPLOY (a partir de ahí el token de composer se borra pase lo que pase)
NUEVA_CLAVE_DB=""      # con --nueva-clave-db: la clave nueva de la base (solo en memoria)
CLAVE_DB_ACTIVA=0      # 1 si se pidió --nueva-clave-db
CLAVE_DB_VERIFICADA=0  # 1 cuando la clave nueva conectó a la base
CLAVE_DB_ESCRITA=0     # 1 cuando la clave nueva ya está en el .env
RESUMEN=()
SCRIPT=""
SUBIDA=""
BUILD_TGZ=""
BACKUP=""
LOG_FILE=""
SHA_PREVIO=""
SHA_DESTINO=""
URL_BASE=""
SECRETO=""
JAR=""
TMP=""
ERRORES_LOG_ANTES=0
declare -A BASE_HTTP=()
DB_HOST="" DB_PORT="" DB_USER="" DB_NAME="" DB_PASS=""

# Log a archivo SIN sustitución de procesos (el hosting no tiene /dev/fd, así que ni la entrada ni la salida por sustitución andan): un FIFO con `tee` en segundo plano.
# El tee conserva la terminal original como salida y SIGPIPE ignorado, así que si se corta el SSH sigue escribiendo el log.
iniciar_log() {
    local fifo="$TMP/log.fifo"
    mkfifo "$fifo" || fallar "No pude crear el FIFO del log."
    exec 3>&1 4>&2
    ( trap '' PIPE; exec tee -a "${TEE_OPCIONES[@]}" "$LOG_FILE" < "$fifo" ) &
    TEE_PID=$!
    exec > "$fifo" 2>&1
    LOG_ACTIVO=1
}

cerrar_log() {   # devuelve la salida a la terminal; el tee ve EOF, termina y se lo espera
    [ "$LOG_ACTIVO" = "1" ] || return 0
    LOG_ACTIVO=0
    exec 1>&3 2>&4 3>&- 4>&-
    wait "$TEE_PID" 2>/dev/null || true
}

cerrar_paso() {
    if [ "$PASO_ACTUAL" != "inicio" ]; then
        RESUMEN+=("$(printf '%-62s OK   %4ss' "$PASO_ACTUAL" "$((SECONDS - PASO_T0))")")
    fi
}

art() { (cd "$APP_DIR" && "$PHP" artisan "$@"); }
gitc() { git -C "$APP_DIR" "$@"; }

leer_env() {   # leer_env CLAVE → valor del .env sin comillas ("" si no está)
    { grep -E "^$1=" "$ENV_APP" || true; } | tail -n 1 | cut -d= -f2- | sed -E "s/^[\"']//; s/[\"']\$//"
}

poner_env() {  # poner_env CLAVE VALOR → deja CLAVE=VALOR en el .env (una sola línea). El valor viaja por el entorno de awk: no pasa por argv ni por escapes de sed.
    if grep -qE "^$1=" "$ENV_APP"; then
        PE_K="$1" PE_V="$2" awk 'BEGIN { k = ENVIRON["PE_K"] "="; v = ENVIRON["PE_V"] } index($0, k) == 1 { if (!h) print k v; h = 1; next } { print }' "$ENV_APP" > "$TMP/env.nuevo"
        cat "$TMP/env.nuevo" > "$ENV_APP"; rm -f "$TMP/env.nuevo"   # `cat >` conserva dueño y permisos del .env
    else
        [ "$(tail -c1 "$ENV_APP" | wc -l)" = "1" ] || printf '\n' >> "$ENV_APP"
        printf '%s=%s\n' "$1" "$2" >> "$ENV_APP"
    fi
}

# MySQL/MariaDB con las credenciales del .env; la clave va por variable de entorno (no aparece en `ps`).
leer_credenciales_db() {
    DB_HOST="$(leer_env DB_HOST)"; DB_PORT="$(leer_env DB_PORT)"; DB_USER="$(leer_env DB_USERNAME)"
    DB_NAME="$(leer_env DB_DATABASE)"; DB_PASS="$(leer_env DB_PASSWORD)"
    [ -n "$DB_HOST" ] && [ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || fallar "Faltan DB_HOST / DB_USERNAME / DB_DATABASE en el .env."
    DB_PORT="${DB_PORT:-3306}"
    # Con --nueva-clave-db la clave del .env ya no sirve (se cambió en hPanel): todo el script usa la nueva desde acá.
    if [ "$CLAVE_DB_ACTIVA" = "1" ]; then DB_PASS="$NUEVA_CLAVE_DB"; fi
}

pedir_clave_db() {   # --nueva-clave-db: read -s, dos veces, sin eco. Va entre comillas simples en el .env: se prohíben ' y \ y los espacios.
    local a b intentos=0 bs='\' comilla="'"
    printf '\n  --nueva-clave-db: tiene que ser la clave que acabás de cambiar en hPanel para el usuario de la base (no se muestra).\n'
    while [ "$intentos" -lt 3 ]; do
        intentos=$((intentos + 1))
        read -rsp "  Nueva DB_PASSWORD: " a || fallar "No pude leer la clave."; echo
        read -rsp "  Repetila para confirmar: " b || fallar "No pude leer la clave."; echo
        if [ "$a" != "$b" ]; then aviso "No coinciden."; continue; fi
        if [ "${#a}" -lt 8 ]; then aviso "Mínimo 8 caracteres."; continue; fi
        case "$a" in
            *[[:space:]]*|*[[:cntrl:]]*|*"$comilla"*|*"$bs"*) aviso "No puede tener espacios, comillas simples ni barras invertidas (van entre comillas simples en el .env)."; continue ;;
        esac
        NUEVA_CLAVE_DB="$a"; CLAVE_DB_ACTIVA=1
        return 0
    done
    fallar "Tres intentos fallidos con la clave."
}

borrar_token_composer() {   # saca el token de GitHub de la cuenta: config global de composer y todos los auth.json. Idempotente. «-q» = sin mensaje de éxito.
    local d restos=0
    # Solo se llama a composer si el token pudo quedar en config.json (y en una carpeta que ya existe). Cada `composer config --global`
    # crea un auth.json vacío si falta: por eso los archivos se borran DESPUÉS y la verificación mira archivos, no le pregunta a composer.
    for d in "${DIRS_COMPOSER[@]}"; do
        if [ -f "$d/config.json" ] && grep 'github-oauth' "$d/config.json" >/dev/null 2>&1; then
            COMPOSER_HOME="$d" "$COMPOSER" config --global --unset github-oauth.github.com >/dev/null 2>&1 || true
        fi
    done
    for d in "${DIRS_COMPOSER[@]}" "$APP_DIR"; do rm -f "$d/auth.json" 2>/dev/null || true; done   # los que no existan se ignoran
    for d in "${DIRS_COMPOSER[@]}" "$APP_DIR"; do
        [ ! -e "$d/auth.json" ] || restos=1
        if [ -f "$d/config.json" ] && grep '"github.com"' "$d/config.json" >/dev/null 2>&1; then restos=1; fi
    done
    if [ "$restos" = "1" ]; then
        aviso "NO pude borrar el token de composer: sacalo a mano (rm ~/.config/composer/auth.json ~/.composer/auth.json; revisá github-oauth en ~/.config/composer/config.json) y revocalo en GitHub."
    elif [ "${1:-}" != "-q" ]; then
        ok "Token de GitHub borrado de la cuenta (auth.json y config global). Revocalo también en GitHub."
    fi
}
sql()  { MYSQL_PWD="$DB_PASS" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" -N -B -e "$1"; }
dump() { MYSQL_PWD="$DB_PASS" mysqldump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" --single-transaction --routines --triggers --default-character-set=utf8mb4 "$DB_NAME"; }

# --- HTTP: «cómo responde la tienda» = código | título | si es una página de Inertia -----------------------------------------------
sondear() {   # sondear RUTA [usar-cookie] → "200|Chisperío|inertia"
    local ruta="$1" cookie="${2:-}" code titulo marca
    local args=(-sS -m 30 -o "$TMP/pagina" -w '%{http_code}')
    [ -z "$cookie" ] || args+=(-b "$JAR" -c "$JAR")
    code="$(curl "${args[@]}" "$URL_BASE$ruta" 2>/dev/null)" || code="000"
    titulo="$(grep -oiE '<title[^>]*>[^<]*' "$TMP/pagina" 2>/dev/null | head -n 1 | sed -E 's/<title[^>]*>//' || true)"
    marca="-"; grep -q 'data-page=' "$TMP/pagina" 2>/dev/null && marca="inertia"
    printf '%s|%s|%s' "$code" "$titulo" "$marca"
}

# --- Vuelta atrás ------------------------------------------------------------------------------------------------------------------
quitar_public_del_clon() {   # el clon vive sin public/ (la raíz web es public_html): se deja igual que estaba
    gitc ls-files -z public | (cd "$APP_DIR" && xargs -0 -r rm -f) || true
}

volver_atras() {
    set +e
    printf '\n%s--- VUELTA ATRÁS al commit %s ---%s\n' "$C_AVISO" "${SHA_PREVIO:0:7}" "$C_FIN" >&2
    local fallos=0 t

    art down --retry=60 >/dev/null 2>&1   # por si el fallo fue después del `up`

    if [ "$CODIGO_TOCADO" = "1" ]; then
        gitc reset --hard "$SHA_PREVIO" >/dev/null 2>&1 && quitar_public_del_clon && ok "código en ${SHA_PREVIO:0:7}" || { aviso "No pude volver el código a $SHA_PREVIO."; fallos=1; }
        cp -p "$BACKUP/env.bak" "$ENV_APP" && ok ".env restaurado (APP_KEY vieja)" || { aviso "No pude restaurar el .env desde $BACKUP/env.bak."; fallos=1; }
    fi
    if [ "$CLAVE_DB_VERIFICADA" = "1" ]; then   # la clave vieja de la base ya no existe: el .env restaurado tiene que llevar la nueva
        poner_env DB_PASSWORD "'$NUEVA_CLAVE_DB'" && ok ".env con la clave NUEVA de la base" || { aviso "No pude poner la clave nueva de la base en el .env: sin eso la tienda no conecta."; fallos=1; }
    fi
    if [ "$VENDOR_TOCADO" = "1" ]; then
        rm -rf "$APP_DIR/vendor" "$APP_DIR/bootstrap/cache"
        tar -xzf "$BACKUP/laravel.tar.gz" -C "$DOM" laravel/vendor laravel/bootstrap/cache && ok "vendor y bootstrap/cache restaurados" || { aviso "No pude restaurar vendor/."; fallos=1; }
    fi
    if [ "$BUILD_TOCADO" = "1" ]; then
        rm -rf "$PUB_DIR/build" "$APP_DIR/public/build"
        tar -xzf "$BACKUP/public_html.tar.gz" -C "$DOM" public_html/build && tar -xzf "$BACKUP/laravel.tar.gz" -C "$DOM" laravel/public/build \
            && ok "build restaurado" || { aviso "No pude restaurar el build."; fallos=1; }
    fi
    if [ "$BASE_TOCADA" = "1" ]; then
        gzip -t "$BACKUP/base.sql.gz" || { aviso "base.sql.gz está dañado: NO restauro la base."; fallos=1; }
        if [ "$fallos" = "0" ]; then
            { echo 'SET FOREIGN_KEY_CHECKS=0;'; sql "select table_name from information_schema.tables where table_schema=database()" | sed 's/.*/DROP TABLE IF EXISTS `&`;/'; } \
                | MYSQL_PWD="$DB_PASS" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" \
                && gunzip -c "$BACKUP/base.sql.gz" | MYSQL_PWD="$DB_PASS" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" \
                && ok "base restaurada desde el backup" || { aviso "FALLÓ la restauración de la base: $BACKUP/base.sql.gz"; fallos=1; }
        fi
    fi

    art config:clear >/dev/null 2>&1; art route:clear >/dev/null 2>&1; art view:clear >/dev/null 2>&1

    if [ "$fallos" = "0" ]; then
        art up >/dev/null 2>&1 && ok "sitio arriba (código anterior)"
        local cod; cod="$(sondear / | cut -d'|' -f1)"
        if [ "$cod" = "200" ]; then ok "la tienda responde 200 con el código anterior"; else aviso "La tienda responde $cod después de la vuelta atrás: revisala a mano."; fi
    else
        aviso "La vuelta atrás NO terminó. El sitio queda EN MANTENIMIENTO. Backup: $BACKUP"
        aviso "A mano: git -C $APP_DIR reset --hard $SHA_PREVIO · tar -xzf $BACKUP/laravel.tar.gz -C $DOM · gunzip -c $BACKUP/base.sql.gz | mysql … · artisan up"
    fi
}

al_salir() {
    local rc=$?
    set +e
    trap - EXIT INT TERM

    if [ "$TERMINADO" = "1" ]; then
        cerrar_log
        [ -z "$TMP" ] || rm -rf "$TMP"
        exit 0
    fi

    [ "$rc" -ne 0 ] || rc=1
    printf '\n%s============================ EL DEPLOY SE DETUVO ============================%s\n' "$C_ERROR" "$C_FIN" >&2
    printf 'Paso que falló: %s\n' "$PASO_ACTUAL" >&2

    # El token de GitHub no se queda en la cuenta: desde que se confirmó el deploy se borra pase lo que pase.
    if [ "$ENSAYO" = "0" ]; then
        if [ "$CONFIRMADO" = "1" ]; then borrar_token_composer -q; else printf '%sEl token de composer sigue cargado%s (falló antes de confirmar): si no vas a reintentar ya, borralo con  composer2 config --global --unset github-oauth.github.com\n' "$C_AVISO" "$C_FIN" >&2; fi
    fi

    if [ "$SISTEMA_TOCADO" = "0" ]; then
        printf '%sNo se modificó nada%s (falló antes de poner el sitio en mantenimiento). Corregí lo que dice arriba y volvé a correr el script.\n' "$C_OK" "$C_FIN" >&2
        # Con --nueva-clave-db la clave de la base YA cambió en hPanel: si el .env sigue con la vieja, la tienda no tiene base. Se la deja puesta.
        if [ "$ENSAYO" = "0" ] && [ "$CLAVE_DB_VERIFICADA" = "1" ] && [ "$CLAVE_DB_ESCRITA" = "0" ]; then
            poner_env DB_PASSWORD "'$NUEVA_CLAVE_DB'" && printf '%sSe escribió la clave NUEVA de la base en el .env%s (ya había cambiado en hPanel; sin esto la tienda no conectaba).\n' "$C_AVISO" "$C_FIN" >&2 \
                || printf '%s[ERROR]%s No pude escribir la clave nueva en el .env: la tienda NO conecta a la base hasta que lo hagas.\n' "$C_ERROR" "$C_FIN" >&2
        elif [ "$CLAVE_DB_ACTIVA" = "1" ] && [ "$CLAVE_DB_VERIFICADA" = "0" ]; then
            printf '%sOjo:%s si ya cambiaste la clave de la base en hPanel, el .env sigue con la vieja y la tienda no conecta. Corré de nuevo con la clave correcta.\n' "$C_AVISO" "$C_FIN" >&2
        fi
    elif [ "$SIN_VUELTA_ATRAS" = "1" ]; then
        printf '%sEl sitio QUEDA EN MANTENIMIENTO%s (--sin-vuelta-atras). Backup: %s\n' "$C_AVISO" "$C_FIN" "$BACKUP" >&2
        printf 'Cuando lo resuelvas: php artisan up (en %s). Para volver atrás, rehacé el deploy sin esa opción o restaurá el backup.\n' "$APP_DIR" >&2
    else
        volver_atras
        printf 'Backup (se conserva): %s\n' "$BACKUP" >&2
        printf 'Para reintentar alcanza con volver a correr este script.\n' >&2
    fi

    if [ "${#RESUMEN[@]}" -gt 0 ]; then
        printf '\nPasos completados:\n' >&2
        printf '  %s\n' "${RESUMEN[@]}" >&2
    fi
    cerrar_log
    [ -z "$TMP" ] || rm -rf "$TMP"
    exit "$rc"
}

# --- Verificaciones (las hace también --ensayo) ------------------------------------------------------------------------------------
# Prueba, ANTES de tocar nada, que el shell y las herramientas del hosting sirven para lo que el script usa. Este hosting no tiene /dev/fd
# (no andan las sustituciones de procesos de bash): el script usa archivos temporales y un FIFO, y acá se comprueba que eso funciona de verdad.
verificar_capacidades() {
    paso "0a · Capacidades del shell y de las herramientas"
    { [ "${BASH_VERSINFO[0]}" -gt 4 ] || { [ "${BASH_VERSINFO[0]}" -eq 4 ] && [ "${BASH_VERSINFO[1]}" -ge 4 ]; }; } || fallar "Hace falta bash >= 4.4 (arrays asociativos y arrays vacíos con set -u); hay $BASH_VERSION."
    local c faltan=()
    for c in awk comm cmp cut date df du gunzip gzip install mkfifo mktemp od rm sed sort stat tar tee timeout tr xargs; do
        command -v "$c" >/dev/null 2>&1 || faltan+=("$c")
    done
    [ "${#faltan[@]}" = "0" ] || fallar "Faltan comandos en el servidor: ${faltan[*]}"

    [ -d "$TMP" ] && [ -w "$TMP" ] || fallar "El directorio temporal $TMP no es escribible."
    [ -r /dev/urandom ] || fallar "No se puede leer /dev/urandom (se usa para la clave del bypass de mantenimiento)."
    ( exec 3>&1 && printf 'dup\n' >&3 ) >/dev/null 2>&1 || fallar "El shell no puede duplicar descriptores (exec 3>&1)."

    # FIFO + tee: reemplaza a la redirección de salida hacia un tee por sustitución de procesos
    local f="$TMP/prueba.fifo" salida="$TMP/prueba.out"
    mkfifo "$f" 2>/dev/null || fallar "mkfifo no funciona en $TMP: no se puede armar el log del deploy."
    ( trap '' PIPE; exec tee -a "$salida" < "$f" >/dev/null ) &
    local pid=$!
    timeout 10 sh -c 'echo prueba-log > "$1"' _ "$f" || { kill "$pid" 2>/dev/null; fallar "El FIFO no se pudo leer/escribir (timeout)."; }
    wait "$pid" 2>/dev/null || true
    grep -x 'prueba-log' "$salida" >/dev/null 2>&1 || fallar "El FIFO con tee no devolvió lo escrito."
    rm -f "$f" "$salida"
    if echo x | tee --output-error=warn /dev/null >/dev/null 2>&1; then TEE_OPCIONES=(--output-error=warn); fi

    # poner_env pasa el valor por el entorno de awk; las barras invertidas tienen que llegar intactas.
    [ "$(PE_X='a\b&c|d' awk 'BEGIN { printf "%s", ENVIRON["PE_X"] }')" = 'a\b&c|d' ] || fallar "awk no respeta ENVIRON: no se puede escribir el .env con seguridad."

    ok "bash ${BASH_VERSION%%(*} · FIFO + tee, dup de descriptores y awk/ENVIRON andan"
    [ -e /dev/fd ] || log "  (este hosting no tiene /dev/fd: el script no usa sustitución de procesos)"
}

verificar_servidor() {
    verificar_capacidades
    paso "0 · Servidor, PHP y árbol de git"
    [ -d "$APP_DIR/.git" ] || fallar "No encuentro el clon de git en $APP_DIR."
    [ -d "$PUB_DIR" ] && [ -f "$PUB_DIR/index.php" ] || fallar "No encuentro la raíz web $PUB_DIR."
    [ -r "$ENV_APP" ] || fallar "No puedo leer $ENV_APP."
    grep -q "usePublicPath" "$APP_DIR/bootstrap/app.php" || fallar "bootstrap/app.php no usa public_html como public_path: la estructura cambió."

    local v; v="$("$PHP" -r 'echo PHP_VERSION;')"
    "$PHP" -r 'exit(version_compare(PHP_VERSION, "8.2.0", ">=") ? 0 : 1);' || fallar "El PHP de la CLI es $v y se necesita >= 8.2."
    local faltan=() e
    for e in "${EXTENSIONES[@]}"; do "$PHP" -m | grep -ix "$e" >/dev/null || faltan+=("$e"); done
    [ "${#faltan[@]}" = "0" ] || fallar "Faltan extensiones de PHP: ${faltan[*]}"
    ok "PHP CLI $v con las extensiones necesarias"

    local c; c="$("$COMPOSER" --version 2>/dev/null | head -n 1)" || true
    [ -n "$c" ] || fallar "No encuentro $COMPOSER."
    ok "$c"
    command -v git >/dev/null && command -v mysql >/dev/null && command -v mysqldump >/dev/null && command -v curl >/dev/null \
        || fallar "Faltan git, mysql, mysqldump o curl."
    ok "git, mysql, mysqldump y curl disponibles"

    local libre; libre="$(df -Pm "$HOME" | awk 'NR==2{print $4}')"
    [ "${libre:-0}" -ge "$ESPACIO_MIN_MB" ] || fallar "Hay ${libre} MB libres en el hosting y se piden $ESPACIO_MIN_MB MB para los backups."
    ok "Espacio libre: ${libre} MB"

    local entorno debug conexion
    entorno="$(leer_env APP_ENV)"; debug="$(leer_env APP_DEBUG)"; conexion="$(leer_env DB_CONNECTION)"
    [ "$entorno" = "production" ] || fallar "APP_ENV es «$entorno»; se esperaba production."
    [ "$debug" = "false" ] || fallar "APP_DEBUG es «$debug»; se esperaba false."
    [ "$conexion" = "mysql" ] || fallar "DB_CONNECTION es «$conexion»; se esperaba mysql."
    URL_BASE="$(leer_env APP_URL)"; URL_BASE="${URL_BASE%/}"
    [[ "$URL_BASE" =~ ^https:// ]] || fallar "APP_URL («$URL_BASE») no es https."
    ok "APP_ENV=production · APP_DEBUG=false · APP_URL=$URL_BASE"

    SHA_PREVIO="$(gitc rev-parse HEAD)"
    local sucios; sucios="$(gitc -c core.fileMode=false status --porcelain | grep -vE '^ D public/' || true)"
    [ -z "$sucios" ] || fallar $'El clon tiene cambios locales inesperados (solo se admite public/ borrado):\n'"$sucios"
    ok "Clon en ${SHA_PREVIO:0:7} (tag más cercano: $(gitc describe --tags --always)), sin cambios locales (public/ borrado a propósito)"
    [ -z "$(gitc tag --points-at "$SHA_PREVIO")" ] || log "  tags en este commit: $(gitc tag --points-at "$SHA_PREVIO" | tr '\n' ' ')"
    [ "$SHA_PREVIO" = "d643f8026de01f41003c179bb877193ec1b8ba13" ] || aviso "El servidor NO está en el tag produccion-pre-integracion (d643f80): la vuelta atrás irá a ${SHA_PREVIO:0:7}."

    SHA_DESTINO="$(git ls-remote "$REPO_URL" "refs/heads/$RAMA" | cut -f1)"
    [[ "$SHA_DESTINO" =~ ^[0-9a-f]{40}$ ]] || fallar "No pude leer $RAMA de $REPO_URL (¿sin salida a GitHub?)."
    if [ -n "${COMMIT_ESPERADO:-}" ]; then
        case "$SHA_DESTINO" in "$COMMIT_ESPERADO"*) ;; *) fallar "$RAMA está en ${SHA_DESTINO:0:7} y se esperaba $COMMIT_ESPERADO." ;; esac
    fi
    ok "Destino: $RAMA = ${SHA_DESTINO:0:7}"
}

verificar_token() {
    paso "0b · Token de GitHub para $PAQUETE (repo privado)"
    local tok code d carpeta=""
    for d in "${DIRS_COMPOSER[@]}"; do if [ -f "$d/auth.json" ]; then carpeta="$d"; fi; done   # sin auth.json no se llama a composer (lo crearía vacío)
    [ -n "$carpeta" ] || fallar "No hay token de GitHub en composer (no existe auth.json). Cargalo una vez (docs/PUESTA-EN-MARCHA-CHISPERIO.md, Anexo A):  read -rsp 'Token: ' T; $COMPOSER config --global github-oauth.github.com \"\$T\"; unset T"
    tok="$(COMPOSER_HOME="$carpeta" "$COMPOSER" config --global github-oauth.github.com 2>/dev/null || true)"
    [ -n "$tok" ] || fallar "No hay token de GitHub en composer. Cargalo una vez (docs/PUESTA-EN-MARCHA-CHISPERIO.md, Anexo A):  read -rsp 'Token: ' T; $COMPOSER config --global github-oauth.github.com \"\$T\"; unset T"
    code="$(printf 'header = "Authorization: Bearer %s"\n' "$tok" | curl -sS -K - -o /dev/null -m 20 -w '%{http_code}' "$PAQUETE_API" 2>/dev/null)" || code="000"
    tok=""
    [ "$code" = "200" ] || fallar "El token no da acceso a $PAQUETE (GitHub respondió $code). Revisá que sea de solo lectura sobre ese repo y no esté vencido."
    ok "El token ve el repo del paquete"
}

verificar_build() {
    paso "0c · build.tar.gz (compilado en local)"
    [ -f "$BUILD_TGZ" ] || fallar "Falta $BUILD_TGZ: compilá en local (npm run build) y subilo (ver los comandos de subida)."
    tar -tzf "$BUILD_TGZ" >/dev/null || fallar "$BUILD_TGZ está dañado."
    local commit; commit="$(tar -xzOf "$BUILD_TGZ" BUILD_COMMIT 2>/dev/null | tr -d '[:space:]')" || true
    [ -n "$commit" ] || fallar "build.tar.gz no trae BUILD_COMMIT."
    [ "$commit" = "$SHA_DESTINO" ] || fallar "El build es del commit ${commit:0:7} pero se va a desplegar ${SHA_DESTINO:0:7}. Compilá de nuevo desde ese commit (git pull; npm run build) y volvé a subirlo."
    tar -tzf "$BUILD_TGZ" | grep -x 'build/manifest.json' >/dev/null || fallar "El build no trae build/manifest.json."
    [ "$(tar -tzf "$BUILD_TGZ" | grep -c '^build/assets/')" -gt 5 ] || fallar "El build casi no trae assets."
    ok "Build del commit ${commit:0:7} · $(tar -tzf "$BUILD_TGZ" | grep -c '^build/assets/') archivos en assets"
}

verificar_base() {
    paso "0d · Base de datos"
    leer_credenciales_db
    local v pendientes
    if [ "$CLAVE_DB_ACTIVA" = "1" ]; then
        v="$(sql 'select version()' 2>/dev/null)" || fallar "La clave NUEVA no entra a la base $DB_NAME. ¿Ya la cambiaste en hPanel (Bases de datos) y la tipeaste igual? Si todavía no la cambiaste, corré el script sin --nueva-clave-db."
        CLAVE_DB_VERIFICADA=1
        ok "La clave nueva de la base entra (el .env todavía tiene la vieja: se cambia dentro del mantenimiento)"
    else
        v="$(sql 'select version()' 2>/dev/null)" || fallar "No puedo entrar a la base con las credenciales del .env. (Si ya cambiaste la clave en hPanel, usá --nueva-clave-db.)"
    fi
    ok "Base $DB_NAME en $v"
    pendientes="$(sql "select count(*) from pedidos where estado='pendiente'")" || fallar "No pude contar los pedidos."
    log "  Pedidos por estado: $(sql 'select concat(estado,"=",count(*)) from pedidos group by estado' | tr '\n' ' ')"
    [ "$pendientes" = "0" ] || aviso "Hay $pendientes pedido(s) pendiente(s): siguen con el flujo viejo (guía, paso 3); no los toca este deploy."
    local n; n="$(sql 'select count(*) from migrations')"; ok "$n migraciones aplicadas hoy"
    # Prueba de que mysqldump (cliente 10.x contra servidor 11.8) funciona, ahora y no a mitad del deploy. Solo lee; va a un archivo temporal.
    dump > "$TMP/prueba.sql" || fallar "mysqldump falló contra esta base."
    grep 'CREATE TABLE `pedidos`' "$TMP/prueba.sql" >/dev/null || fallar "El volcado de prueba no trae la tabla pedidos."
    ok "mysqldump funciona ($(du -h "$TMP/prueba.sql" | cut -f1) sin comprimir)"; rm -f "$TMP/prueba.sql"
}

verificar_flags() {
    paso "0e · Integraciones"
    local f v
    for f in "${FLAGS_APAGADOS[@]}"; do
        v="$(leer_env "$f")"
        log "  $f = ${v:-(no está: apagado por defecto)}"
        [ "$v" != "true" ] || aviso "$f está en true en el .env: el script lo va a APAGAR."
    done
}

medir_tienda() {
    paso "1 · Cómo responde la tienda hoy"
    local r
    if [ "$CLAVE_DB_ACTIVA" = "1" ]; then   # la clave de la base ya cambió en hPanel y el .env tiene la vieja: la tienda está sin base, no hay con qué comparar
        for r in "${RUTAS_IGUALES[@]}"; do BASE_HTTP[$r]="ESPERADO"; done
        aviso "Con --nueva-clave-db la tienda ya está sin base (clave cambiada en hPanel): no hay medición previa. Después se exige 200 y el mismo tipo de página (Inertia / estático)."
        ok "Comparación sintética preparada"
        return 0
    fi
    for r in "${RUTAS_IGUALES[@]}"; do
        BASE_HTTP[$r]="$(sondear "$r")"
        log "  $r  →  ${BASE_HTTP[$r]}"
    done
    for r in "${RUTAS_IGUALES[@]}"; do
        case "$r" in /|/tienda|/contacto|/login) [ "${BASE_HTTP[$r]%%|*}" = "200" ] || fallar "$r responde ${BASE_HTTP[$r]%%|*} ANTES de tocar nada: no se despliega sobre una tienda que ya anda mal." ;; esac
    done
    ERRORES_LOG_ANTES="$(grep -c 'ERROR' "$APP_DIR/storage/logs/laravel.log" 2>/dev/null || true)"; ERRORES_LOG_ANTES="${ERRORES_LOG_ANTES:-0}"
    ok "Medición lista (errores en laravel.log hoy: $ERRORES_LOG_ANTES)"
}

# --- Pasos que cambian cosas -------------------------------------------------------------------------------------------------------
confirmar() {
    printf '\n  Se va a desplegar %s%s%s (%s) sobre el hosting; hoy corre %s.\n' "$C_AVISO" "${SHA_DESTINO:0:7}" "$C_FIN" "$RAMA" "${SHA_PREVIO:0:7}"
    printf '  La tienda queda en mantenimiento durante el deploy (unos minutos). Todas las integraciones quedan APAGADAS.\n\n'
    local escrito
    read -rp "  Escribí DEPLOY para continuar: " escrito || fallar "No pude leer la confirmación."
    [ "$escrito" = "DEPLOY" ] || fallar "«$escrito» no es DEPLOY: no se hace nada."
}

backup_archivos() {
    paso "2a · Backup de archivos (laravel/ y public_html/)"
    BACKUP="$BACKUP_ROOT/pre-deploy-$(date +%Y%m%d-%H%M%S)"
    install -d -m 700 "$BACKUP_ROOT" "$BACKUP"
    LOG_FILE="$BACKUP/deploy.log"
    printf '%s\n' "$SHA_PREVIO" > "$BACKUP/SHA_PREVIO"
    cp -p "$ENV_APP" "$BACKUP/env.bak"; chmod 600 "$BACKUP/env.bak"
    tar --exclude='laravel/storage/logs/*' -czf "$BACKUP/laravel.tar.gz" -C "$DOM" laravel
    tar -czf "$BACKUP/public_html.tar.gz" -C "$DOM" public_html
    gzip -t "$BACKUP/laravel.tar.gz" && gzip -t "$BACKUP/public_html.tar.gz" || fallar "Un backup de archivos quedó dañado."
    tar -tzf "$BACKUP/laravel.tar.gz" | grep '^laravel/vendor/autoload.php$'  >/dev/null|| fallar "El backup de laravel/ no trae vendor/autoload.php."
    tar -tzf "$BACKUP/public_html.tar.gz" | grep '^public_html/index.php$'  >/dev/null|| fallar "El backup de public_html/ no trae index.php."
    ok "$(du -h "$BACKUP/laravel.tar.gz" | cut -f1) laravel · $(du -h "$BACKUP/public_html.tar.gz" | cut -f1) public_html → $BACKUP"
}

poner_en_mantenimiento() {
    paso "2b · Mantenimiento (con bypass para verificar)"
    SECRETO="$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
    SISTEMA_TOCADO=1
    art down --retry=60 --secret="$SECRETO"
    sleep 3   # que terminen los pedidos en curso
    local cod; cod="$(curl -sS -o /dev/null -m 20 -w '%{http_code}' "$URL_BASE/" 2>/dev/null || true)"
    [ "$cod" = "503" ] || fallar "El sitio debería dar 503 en mantenimiento y dio $cod."
    curl -sS -o /dev/null -m 20 -L -c "$JAR" -b "$JAR" "$URL_BASE/$SECRETO" || true
    # Los errores que haya metido el público antes de este punto (p. ej. sin base con --nueva-clave-db) no cuentan como «nuevos».
    ERRORES_LOG_ANTES="$(grep -c 'ERROR' "$APP_DIR/storage/logs/laravel.log" 2>/dev/null || true)"; ERRORES_LOG_ANTES="${ERRORES_LOG_ANTES:-0}"
    ok "Sitio en mantenimiento (503 al público)"
}

backup_base() {
    paso "2c · Backup de la base (con el sitio en mantenimiento: no se pierden pedidos)"
    dump | gzip > "$BACKUP/base.sql.gz"
    gzip -t "$BACKUP/base.sql.gz" || fallar "El backup de la base quedó dañado."
    gunzip -c "$BACKUP/base.sql.gz" | grep 'CREATE TABLE `pedidos`' >/dev/null || fallar "El backup de la base no trae la tabla pedidos."
    [ "$(stat -c %s "$BACKUP/base.sql.gz")" -gt 5000 ] || fallar "El backup de la base es sospechosamente chico."
    chmod 600 "$BACKUP"/*.gz
    ok "Base respaldada: $(du -h "$BACKUP/base.sql.gz" | cut -f1) ($(sql 'select count(*) from pedidos') pedidos) → $BACKUP/base.sql.gz"
}

actualizar_codigo() {
    paso "3a · Código → $RAMA (${SHA_DESTINO:0:7})"
    gitc fetch --tags origin "$RAMA"
    [ "$(gitc rev-parse "origin/$RAMA")" = "$SHA_DESTINO" ] || fallar "$RAMA cambió mientras tanto. Volvé a correr el script."
    gitc merge-base --is-ancestor "$SHA_PREVIO" "$SHA_DESTINO" || fallar "${SHA_PREVIO:0:7} no es ancestro de ${SHA_DESTINO:0:7}: no es un avance directo."
    CODIGO_TOCADO=1
    gitc reset --hard "$SHA_DESTINO" >/dev/null
    [ "$(gitc rev-parse HEAD)" = "$SHA_DESTINO" ] || fallar "El clon no quedó en $SHA_DESTINO."

    # public/ del repo → public_html, SOLO lo que cambió entre los dos commits (lo demás de public_html no se toca).
    local f copiados=0
    gitc diff --name-only --diff-filter=AM "$SHA_PREVIO" "$SHA_DESTINO" -- public ':!public/build' > "$TMP/public-cambiados"
    while IFS= read -r f; do
        [ -n "$f" ] || continue
        install -D -m 644 "$APP_DIR/$f" "$PUB_DIR/${f#public/}"; copiados=$((copiados + 1)); log "  public_html/${f#public/}"
    done < "$TMP/public-cambiados"   # redirección desde archivo (no pipe): el bucle corre en el shell principal y `copiados` se conserva
    quitar_public_del_clon
    ok "Código en ${SHA_DESTINO:0:7} · archivos de public/ actualizados en public_html: $copiados"
    [ ! -f "$APP_DIR/resources/data/provincias-por-sucursal.json" ] || log "  (resources/data/provincias-por-sucursal.json ya no está en el repo: las provincias viven en la base)"
}

apagar_integraciones() {
    paso "3b · .env: todas las integraciones APAGADAS"
    local f
    for f in "${FLAGS_APAGADOS[@]}"; do poner_env "$f" false; done
    grep -qE '^PEDIDOS_CANCELAR_DIAS=' "$ENV_APP" || poner_env PEDIDOS_CANCELAR_DIAS 3
    for f in "${FLAGS_APAGADOS[@]}"; do [ "$(leer_env "$f")" = "false" ] || fallar "$f no quedó en false en el .env."; done
    [ "$(leer_env APP_ENV)" = "production" ] && [ "$(leer_env APP_DEBUG)" = "false" ] || fallar "El .env perdió APP_ENV/APP_DEBUG."
    ok "RUKOZ_INTEGRACION e INTEGRACION_{CATALOGO,STOCK,CHECKOUT,CONFIRMACION} = false · PEDIDOS_CANCELAR_DIAS=$(leer_env PEDIDOS_CANCELAR_DIAS)"
    for f in RUKOZ_CENTRAL_URL RUKOZ_API_KEY RUKOZ_SECRET INTEGRACION_PUNTO_BUENOS_AIRES INTEGRACION_PUNTO_CORDOBA SUCURSAL_WHATSAPP_BUENOS_AIRES SUCURSAL_WHATSAPP_CORDOBA; do
        [ -n "$(leer_env "$f")" ] || log "  $f no está en el .env (rigen los valores por defecto de config/; se configura en el paso 5 de la guía)"
    done
}

instalar_dependencias() {
    paso "4a · composer install --no-dev (incluye $PAQUETE desde GitHub)"
    VENDOR_TOCADO=1
    rm -f "$APP_DIR"/bootstrap/cache/*.php   # que no queden providers de dev cacheados
    local rc=0
    (cd "$APP_DIR" && COMPOSER_MEMORY_LIMIT=-1 "$COMPOSER" install --no-dev --optimize-autoloader --no-interaction --no-progress) || rc=$?
    borrar_token_composer   # apenas termina composer (bien o mal): el token no se queda en la cuenta
    [ "$rc" = "0" ] || fallar "composer install terminó con código $rc."
    [ -f "$APP_DIR/vendor/rukoz/core-client/composer.json" ] || fallar "composer terminó pero falta vendor/rukoz/core-client."
    local v; v="$(cd "$APP_DIR" && "$COMPOSER" show "$PAQUETE" 2>/dev/null | awk '/^versions/{print $4}')"
    v="${v#v}"
    [ "$v" = "$PAQUETE_VERSION" ] || fallar "$PAQUETE quedó en «$v» y se esperaba $PAQUETE_VERSION."
    [ ! -d "$APP_DIR/vendor/phpunit" ] || fallar "vendor/ todavía trae dependencias de desarrollo."
    ok "$PAQUETE $v instalado · sin dependencias de dev"
    art --version
}

rotar_app_key() {
    paso "4b · APP_KEY nueva (se cierran todas las sesiones)"
    local vieja nueva
    vieja="$(leer_env APP_KEY)"
    art key:generate --force >/dev/null
    nueva="$(leer_env APP_KEY)"
    [[ "$nueva" =~ ^base64:[A-Za-z0-9+/]{43}=$ ]] || fallar "La APP_KEY nueva no tiene el formato esperado (base64:… de 32 bytes)."
    [ "$nueva" != "$vieja" ] || fallar "La APP_KEY no cambió."
    ok "APP_KEY rotada (la vieja queda solo en el backup $BACKUP/env.bak)"
}

aplicar_clave_db() {   # solo con --nueva-clave-db
    [ "$CLAVE_DB_ACTIVA" = "1" ] || return 0
    paso "4c · DB_PASSWORD nueva en el .env y prueba de conexión de la app"
    poner_env DB_PASSWORD "'$NUEVA_CLAVE_DB'"
    CLAVE_DB_ESCRITA=1
    art config:clear >/dev/null 2>&1 || true
    # La app lee el .env de verdad (comillas incluidas) y entra a la base: migrate:status falla con código != 0 si no conecta.
    art migrate:status >/dev/null 2>&1 || fallar "La app NO conecta a la base con la clave nueva escrita en el .env."
    [ "$(leer_env DB_PASSWORD)" = "$NUEVA_CLAVE_DB" ] || fallar "El .env no quedó con la clave nueva."
    ok "La app conecta a la base con la clave nueva (la clave no se muestra ni queda en el log)"
}

pendientes() {   # migraciones que están en archivos (web + paquete) y no en la tabla `migrations`
    { ls "$APP_DIR"/database/migrations/*.php "$APP_DIR"/vendor/rukoz/core-client/database/migrations/*.php 2>/dev/null || true; } \
        | xargs -r -n1 basename -s .php | sort > "$TMP/archivos"
    sql 'select migration from migrations' | sort > "$TMP/aplicadas"
    comm -23 "$TMP/archivos" "$TMP/aplicadas"
}

migrar() {
    paso "4b · Migraciones"
    local lista n m
    lista="$(pendientes)"; n="$(printf '%s\n' "$lista" | grep -c . || true)"
    log "  Pendientes ($n):"; printf '%s\n' "$lista" | sed 's/^/    /'
    for m in "${MIGRACIONES_WEB[@]}"; do printf '%s\n' "$lista" | grep -x "$m" >/dev/null || fallar "Falta entre las pendientes la migración esperada: $m"; done
    [ "$n" = "$PENDIENTES_ESPERADAS" ] || fallar "Hay $n migraciones pendientes y se esperaban $PENDIENTES_ESPERADAS (6 de la web + 7 del paquete)."
    BASE_TOCADA=1
    art migrate --force
    [ -z "$(pendientes)" ] || fallar "Quedaron migraciones pendientes después de migrar."

    local suc prov
    suc="$(sql 'select count(*) from sucursales')"; prov="$(sql 'select count(*) from sucursal_provincias')"
    [ "$suc" = "$SUCURSALES_ESPERADAS" ] && [ "$prov" = "$PROVINCIAS_ESPERADAS" ] \
        || fallar "Sucursales: $suc (esperadas $SUCURSALES_ESPERADAS) · provincias asignadas: $prov (esperadas $PROVINCIAS_ESPERADAS)."
    log "  Sucursales cargadas: $(sql 'select concat(s.nombre," → ",count(p.provincia)," provincias") from sucursales s left join sucursal_provincias p on p.sucursal_id=s.id group by s.id,s.nombre' 2>/dev/null | tr '\n' ';' || true)"
    ok "13 migraciones aplicadas · $suc sucursales · $prov provincias"
}

instalar_build() {
    paso "5a · Build compilado en local → public_html/build y laravel/public/build"
    BUILD_TOCADO=1
    rm -rf "$TMP/build-nuevo"; mkdir -p "$TMP/build-nuevo"
    tar -xzf "$BUILD_TGZ" -C "$TMP/build-nuevo" build
    [ -f "$TMP/build-nuevo/build/manifest.json" ] || fallar "El build no trae manifest.json."
    # Se COPIA ENCIMA (no se borra lo anterior): las páginas que sigan abiertas en un navegador todavía piden los assets viejos.
    local destino
    for destino in "$PUB_DIR/build" "$APP_DIR/public/build"; do
        mkdir -p "$destino"
        cp -a "$TMP/build-nuevo/build/." "$destino/"
        cmp -s "$TMP/build-nuevo/build/manifest.json" "$destino/manifest.json" || fallar "$destino/manifest.json no quedó igual al del build."
    done
    ok "Build instalado en las dos carpetas (los assets viejos se conservan hasta que se limpien a mano)"
}

armar_caches() {
    paso "5b · Cachés"
    art config:cache
    art route:cache
    art view:cache
    ok "config, rutas y vistas cacheadas"
}

verificar_tienda() {
    paso "6 · La tienda responde igual (con bypass de mantenimiento)"
    local r nuevo antes
    for r in "${RUTAS_IGUALES[@]}"; do
        nuevo="$(sondear "$r" cookie)"; antes="${BASE_HTTP[$r]}"
        if [ "$antes" = "ESPERADO" ]; then   # modo --nueva-clave-db: 200 y página de Inertia (rutas HTML) o archivo estático
            case "$r" in /robots.txt|/sw.js) antes="200||-" ;; *) antes="200|*|inertia" ;; esac
            case "$nuevo" in $antes) ok "$r  →  $nuevo"; continue ;; *) fallar "$r responde «$nuevo» y se esperaba «$antes»." ;; esac
        fi
        if [ "$nuevo" = "$antes" ]; then ok "$r  →  $nuevo"; else fallar "$r respondía «$antes» y ahora «$nuevo»."; fi
    done
    for r in "${RUTAS_NUEVAS[@]}"; do
        nuevo="$(sondear "$r" cookie)"
        [ "${nuevo%%|*}" = "200" ] || fallar "$r (nuevo en main) responde «$nuevo»; se esperaba 200."
        ok "$r  →  $nuevo"
    done

    # Un asset del build tiene que servirse desde el dominio real.
    local asset cod
    asset="$(grep -oE '"file": *"assets/[^"]+\.(js|css)"' "$PUB_DIR/build/manifest.json" | head -n 1 | sed -E 's/.*"(assets\/[^"]+)"/\1/')"
    cod="$(curl -sS -o /dev/null -m 30 -w '%{http_code}' -b "$JAR" "$URL_BASE/build/$asset" 2>/dev/null || true)"
    [ "$cod" = "200" ] || fallar "/build/$asset responde $cod."
    ok "/build/$asset  →  200"

    # Con la integración apagada la ruta del webhook NO existe (404 de la web, nunca 301/403/5xx).
    cod="$(curl -sS -o /dev/null -m 30 -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d '{}' "$URL_BASE/rukoz/webhook" 2>/dev/null || true)"
    [ "$cod" = "404" ] || fallar "POST /rukoz/webhook responde $cod con la integración apagada; se esperaba 404."
    ok "POST /rukoz/webhook  →  404 (integración apagada)"

    local salida; salida="$(art chisperio:integracion-estado 2>&1)" || { printf '%s\n' "$salida"; fallar "chisperio:integracion-estado falló."; }
    printf '%s\n' "$salida" | sed 's/^/    /'
    art about --only=environment 2>/dev/null | grep -iE 'debug|environment|maintenance' | sed 's/^/    /' || true
    art schedule:list 2>&1 | sed 's/^/    /' || true

    local errores; errores="$(grep -c 'ERROR' "$APP_DIR/storage/logs/laravel.log" 2>/dev/null || true)"; errores="${errores:-0}"
    [ "$errores" -le "$ERRORES_LOG_ANTES" ] || { grep 'ERROR' "$APP_DIR/storage/logs/laravel.log" | tail -n 5 | cut -c1-300; fallar "laravel.log tiene $((errores - ERRORES_LOG_ANTES)) error(es) nuevo(s)."; }
    ok "Sin errores nuevos en laravel.log · integraciones apagadas"
}

subir_sitio() {
    paso "7 · Sitio arriba y comprobación pública"
    art up
    local r nuevo
    for r in / /tienda /carrito /checkout; do
        nuevo="$(sondear "$r")"
        [ "${nuevo%%|*}" = "200" ] || fallar "$r responde «$nuevo» al público después de subir el sitio."
        ok "$r  →  $nuevo"
    done
}

proteger_env() {
    paso "8 · .env con permisos 600"
    local antes cod
    antes="$(stat -c %a "$ENV_APP")"
    chmod 600 "$ENV_APP"
    cod="$(sondear / | cut -d'|' -f1)"; local cod2; cod2="$(sondear /tienda | cut -d'|' -f1)"
    if [ "$cod" = "200" ] && [ "$cod2" = "200" ] && [ "$(stat -c %a "$ENV_APP")" = "600" ]; then
        ok ".env: $antes → 600 · la tienda sigue respondiendo 200"
    else
        chmod "$antes" "$ENV_APP"
        aviso "Con el .env en 600 la tienda respondió $cod / $cod2: se dejó en $antes. Probalo a mano más tarde."
    fi
}

resumen_final() {
    cerrar_paso
    PASO_ACTUAL="inicio"
    printf '\n%s============================ RESUMEN ============================%s\n' "$C_OK" "$C_FIN"
    printf '  %s\n' "${RESUMEN[@]}"
    if [ "$ENSAYO" = "1" ]; then
        printf '\n%sENSAYO: todas las verificaciones pasaron. No se tocó nada.%s\n' "$C_OK" "$C_FIN"
        printf 'Para el deploy real: ssh -t chisperio-hosting "bash %s"\n' "$SCRIPT"
        return 0
    fi
    printf '\n  Desplegado: %s (antes: %s) · Backup (conservar hasta dar por bueno el deploy): %s\n' "${SHA_DESTINO:0:7}" "${SHA_PREVIO:0:7}" "$BACKUP"
    printf '\n%sFalta (manual):%s\n' "$C_AVISO" "$C_FIN"
    printf '  - Admin → Sucursales: 2 sucursales activas, WhatsApp correcto, 14 provincias en Buenos Aires y 10 en Córdoba; en el checkout, «Te atiende …» por provincia.\n'
    printf '  - Pedido de prueba completo (flujo viejo, sin Central) y cancelarlo después.\n'
    printf '  - hPanel → Cron Jobs: * * * * * cd %s && %s artisan schedule:run >> /dev/null 2>&1   (confirmar la ruta del PHP 8.2+ del cron)\n' "$APP_DIR" "$PHP"
    printf '  - Hecho en este deploy: APP_KEY rotada (los admins/vendedores tienen que volver a iniciar sesión), token de composer borrado de la cuenta, .env a 600%s.\n' "$([ "$CLAVE_DB_ESCRITA" = "1" ] && echo ', clave nueva de la base en el .env')"
    printf '  - GitHub: REVOCAR el token que se cargó para el deploy (Settings → Developer settings → Personal access tokens).\n'
    printf '  - Credenciales que quedan por rotar si no lo hiciste: contraseña de hPanel (+ 2FA), cuentas FTP, claves de correo, token de API de Hostinger%s.\n' "$([ "$CLAVE_DB_ESCRITA" = "1" ] || echo ', clave de la base (--nueva-clave-db)')"
    printf '  - NO cargar RUKOZ_API_KEY / RUKOZ_SECRET en el .env hasta haber terminado esa rotación (paso 5 de la guía).\n'
    printf '  - Dominio canónico: apex y www responden 200 los dos (sin redirección); definir cuál queda antes de cargar el webhook en el Central.\n'
    printf '  - Integración: NO se encendió nada. Sigue el paso 5 de la guía (variables del Central y rukoz:ping).\n'
}

main() {
    local a
    for a in "$@"; do
        case "$a" in
            --ensayo) ENSAYO=1 ;;
            --sin-vuelta-atras) SIN_VUELTA_ATRAS=1 ;;
            --nueva-clave-db) CLAVE_DB_ACTIVA=1 ;;   # la clave se pide más abajo (read -s); acá solo se marca
            -h|--ayuda) sed -n '2,35p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; TERMINADO=1; exit 0 ;;
            *) fallar "Opción desconocida: $a   (opciones: --ensayo, --sin-vuelta-atras, --nueva-clave-db, --ayuda)" ;;
        esac
    done

    trap al_salir EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    trap '' HUP   # si se corta la conexión SSH, el deploy sigue hasta el final (el log queda en el backup)

    SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
    SUBIDA="$(dirname "$SCRIPT")"
    BUILD_TGZ="$SUBIDA/build.tar.gz"
    TMP="$(mktemp -d)"
    JAR="$TMP/cookies"
    cd "$HOME"

    if [ "$ENSAYO" = "1" ]; then
        printf '%s*** ENSAYO: solo verificaciones, no se toca nada ***%s\n' "$C_AVISO" "$C_FIN"
    else
        [ -t 0 ] || fallar "Hace falta una terminal interactiva: conectate con «ssh -t»."
        printf '%s*** DEPLOY de Chisperío — la tienda pasa por mantenimiento ***%s\n' "$C_ERROR" "$C_FIN"
    fi

    if [ "$CLAVE_DB_ACTIVA" = "1" ]; then
        [ -t 0 ] || fallar "--nueva-clave-db necesita una terminal interactiva: conectate con «ssh -t»."
        CLAVE_DB_ACTIVA=0; pedir_clave_db   # pedir_clave_db deja CLAVE_DB_ACTIVA=1 solo si la clave es válida
    fi

    verificar_servidor
    verificar_token
    verificar_build
    verificar_base
    verificar_flags
    medir_tienda

    if [ "$ENSAYO" = "1" ]; then
        resumen_final
        TERMINADO=1
        exit 0
    fi

    confirmar
    CONFIRMADO=1
    if [ "$CLAVE_DB_ACTIVA" = "1" ]; then
        poner_en_mantenimiento   # la tienda ya está sin base (clave cambiada en hPanel): mejor un 503 prolijo que errores 500 mientras corre el backup de archivos
        backup_archivos
    else
        backup_archivos
        poner_en_mantenimiento
    fi
    iniciar_log   # desde acá todo queda también en el backup/deploy.log
    backup_base
    actualizar_codigo
    apagar_integraciones
    instalar_dependencias
    rotar_app_key
    aplicar_clave_db
    migrar
    instalar_build
    armar_caches
    verificar_tienda
    subir_sitio
    proteger_env
    borrar_token_composer -q   # red de seguridad: ya se borró tras composer; esto lo confirma
    resumen_final
    TERMINADO=1
    exit 0
}

main "$@"
