import { Video } from 'lucide-react';

/**
 * Etiqueta informativa "Producto con video" para las cards del listado (tienda y home).
 * Va en el cuerpo de la card, debajo del título, y no sobre la imagen: ahí ya conviven la
 * categoría, "Sin stock", el destacado, el descuento, el stock bajo y el envío gratis.
 *
 * Se muestra solo con `tiene_video === true` (boolean que manda el backend, ver
 * Producto::scopeConTieneVideo). No es link ni botón: el ícono es decorativo y el texto
 * visible ya lo lee un lector de pantalla. El texto nunca se recorta: si no entra en una
 * card angosta, pasa a una segunda línea.
 */
export default function EtiquetaProductoConVideo({ producto, className = '' }) {
    if (producto?.tiene_video !== true) return null;

    return (
        <span
            className={`inline-flex max-w-full items-start gap-1 rounded-full bg-[#6000ca]/10 px-2.5 py-1 text-[10px] font-bold leading-tight text-[#6000ca] ${className}`}
        >
            <Video className="mt-px h-3 w-3 flex-shrink-0" aria-hidden="true" />
            <span className="min-w-0">Producto con video</span>
        </span>
    );
}
