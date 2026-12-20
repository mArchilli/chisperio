/**
 * Copia `texto` al portapapeles. Usa `navigator.clipboard` (solo en contextos seguros: HTTPS) y, si no está o falla, cae a un
 * `<textarea>` temporal con `document.execCommand('copy')`. Devuelve `true` si copió y `false` si ningún método funcionó (el
 * llamador debería mostrar el texto para que se copie a mano).
 *
 * Tiene que llamarse desde un clic: sin gesto del usuario los navegadores rechazan la copia.
 */
export async function copiarAlPortapapeles(texto) {
    try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        // Permiso denegado o contexto no seguro: se prueba el método viejo.
    }
    return copiarConExecCommand(texto);
}

function copiarConExecCommand(texto) {
    if (typeof document === 'undefined') return false;

    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    // 16px evita el zoom automático de iOS al enfocar; fuera de la vista, sin mover el scroll.
    area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
    document.body.appendChild(area);

    let copiado = false;
    try {
        area.focus({ preventScroll: true });
        area.select();
        area.setSelectionRange(0, texto.length);
        copiado = document.execCommand('copy');
    } catch {
        copiado = false;
    } finally {
        document.body.removeChild(area);
    }
    return copiado;
}
