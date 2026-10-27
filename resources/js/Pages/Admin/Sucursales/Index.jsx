import { useMemo, useState } from 'react';
import { Head, useForm, usePage } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { formatearFechaHora } from '@/lib/fecha';

const CAMPO =
    'block w-full rounded-lg border-gray-300 text-sm shadow-sm focus:border-[#6000ca] focus:ring focus:ring-[#6000ca] focus:ring-opacity-50';

/** «5493516766208» → «+54 9 351 676-6208» (solo para mostrar al escribir; el servidor guarda solo los dígitos). */
function legible(numero) {
    const digitos = String(numero ?? '').replace(/\D+/g, '');
    const m = digitos.match(/^549(\d{10})$/);
    if (!m) return digitos ? `+${digitos}` : '—';
    const resto = m[1];
    const area = resto.startsWith('11') ? 2 : 3;
    const local = resto.slice(area);
    return `+54 9 ${resto.slice(0, area)} ${local.slice(0, -4)}-${local.slice(-4)}`;
}

function Msg({ children }) {
    return children ? <p className="mt-1 text-xs font-medium text-red-600">{children}</p> : null;
}

/**
 * «Sucursales» (solo admin): nombre, WhatsApp, punto del Sistema Central y estado de cada sucursal, y la grilla provincia →
 * sucursal. Se guarda todo junto; cada una de las 24 provincias tiene que quedar con una sucursal activa. Lo que se cambie rige
 * para los pedidos NUEVOS (un pedido ya creado conserva su sucursal).
 */
export default function Index({ filas, asignacion, cambios, sinConfigurar }) {
    const { flash } = usePage().props;

    const inicial = useMemo(
        () => ({
            sucursales: filas.map((s) => ({ id: s.id, nombre: s.nombre, whatsapp: s.whatsapp, punto: s.punto ?? '', activa: s.activa })),
            provincias: Object.fromEntries(asignacion.map((p) => [p.nombre, p.sucursal])),
        }),
        [filas, asignacion]
    );

    const form = useForm(inicial);
    const { data, setData, errors } = form;
    const [seleccionadas, setSeleccionadas] = useState([]);
    const [filtro, setFiltro] = useState('todas');
    const [destinoMasivo, setDestinoMasivo] = useState('');

    // La sucursal de cada fila del formulario, por slug (los ids de la base no cambian).
    const sucursales = data.sucursales.map((s, i) => ({ ...s, indice: i, slug: filas[i].slug }));
    const activas = sucursales.filter((s) => s.activa);
    const nombreDe = (slug) => sucursales.find((s) => s.slug === slug)?.nombre ?? slug;
    const estaActiva = (slug) => sucursales.find((s) => s.slug === slug)?.activa ?? false;

    const cambiosEnSucursales = data.sucursales.reduce(
        (n, s, i) => n + ['nombre', 'whatsapp', 'punto', 'activa'].filter((c) => String(s[c] ?? '') !== String(inicial.sucursales[i][c] ?? '')).length,
        0
    );
    const provinciasCambiadas = asignacion.filter((p) => data.provincias[p.nombre] !== p.sucursal).map((p) => p.nombre);
    const hayCambios = cambiosEnSucursales + provinciasCambiadas.length > 0;
    const sinSucursalActiva = asignacion.filter((p) => !estaActiva(data.provincias[p.nombre])).map((p) => p.nombre);

    const cuenta = (slug) => asignacion.filter((p) => data.provincias[p.nombre] === slug).length;
    const visibles = asignacion.filter((p) => filtro === 'todas' || data.provincias[p.nombre] === filtro);

    const cambiarSucursal = (indice, campo, valor) =>
        setData('sucursales', data.sucursales.map((s, i) => (i === indice ? { ...s, [campo]: valor } : s)));

    const asignar = (provincias, slug) => setData('provincias', { ...data.provincias, ...Object.fromEntries(provincias.map((p) => [p, slug])) });

    const alternar = (provincia) =>
        setSeleccionadas((actual) => (actual.includes(provincia) ? actual.filter((p) => p !== provincia) : [...actual, provincia]));
    const todasVisiblesMarcadas = visibles.length > 0 && visibles.every((p) => seleccionadas.includes(p.nombre));
    const alternarVisibles = () =>
        setSeleccionadas(todasVisiblesMarcadas ? seleccionadas.filter((n) => !visibles.some((p) => p.nombre === n)) : [...new Set([...seleccionadas, ...visibles.map((p) => p.nombre)])]);

    const aplicarMasivo = () => {
        if (!destinoMasivo || seleccionadas.length === 0) return;
        asignar(seleccionadas, destinoMasivo);
        setSeleccionadas([]);
    };

    const guardar = (e) => {
        e.preventDefault();
        form.put(route('sucursales.update'), {
            preserveScroll: true,
            onSuccess: () => {
                setSeleccionadas([]);
            },
        });
    };

    const descartar = () => {
        form.setData(inicial);
        form.clearErrors();
        setSeleccionadas([]);
    };

    const erroresDeProvincias = Object.entries(errors).filter(([clave]) => clave.startsWith('provincias'));
    const errorGeneral = errors.sucursales;

    return (
        <AuthenticatedLayout
            header={
                <div>
                    <h2 className="text-2xl font-bold text-[#6000ca]">Sucursales</h2>
                    <p className="mt-1 text-sm text-gray-500">
                        Nombre, WhatsApp y punto del Sistema Central de cada sede, y qué provincias atiende cada una.
                    </p>
                </div>
            }
        >
            <Head title="Sucursales" />

            <form onSubmit={guardar} className="py-8">
                <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 lg:px-8">
                    {flash?.success && (
                        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{flash.success}</div>
                    )}
                    {sinConfigurar && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                            La configuración todavía no está en la base de datos: se muestran los valores de respaldo que rigen hoy. Corré las
                            migraciones para poder editarla.
                        </div>
                    )}
                    {(errorGeneral || erroresDeProvincias.length > 0) && (
                        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                            {errorGeneral && <p className="font-semibold">{errorGeneral}</p>}
                            {erroresDeProvincias.length > 0 && (
                                <ul className="mt-1 list-disc pl-5">
                                    {erroresDeProvincias.map(([clave, mensaje]) => (
                                        <li key={clave}>{mensaje}</li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}

                    <p className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600">
                        Lo que cambies rige para los pedidos <strong>nuevos</strong>. Un pedido ya creado conserva su sucursal (y el vendedor que lo ve).
                    </p>

                    {/* Datos de cada sucursal */}
                    <div className="grid gap-6 md:grid-cols-2">
                        {sucursales.map((s) => (
                            <section key={s.slug} className="admin-card rounded-2xl bg-white p-6 shadow-lg" aria-labelledby={`sucursal-${s.slug}`}>
                                <div className="mb-4 flex items-center justify-between gap-3">
                                    <h3 id={`sucursal-${s.slug}`} className="text-lg font-bold text-gray-900">
                                        {inicial.sucursales[s.indice].nombre}
                                        <span className="ml-2 text-xs font-medium text-gray-400">{cuenta(s.slug)} provincias</span>
                                    </h3>
                                    <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-700">
                                        <input
                                            type="checkbox"
                                            checked={s.activa}
                                            onChange={(e) => cambiarSucursal(s.indice, 'activa', e.target.checked)}
                                            className="rounded border-gray-300 text-[#6000ca] focus:ring-[#6000ca]"
                                        />
                                        Activa
                                    </label>
                                </div>

                                <div className="space-y-4">
                                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500">
                                        Nombre
                                        <input
                                            className={`${CAMPO} mt-1 normal-case tracking-normal`}
                                            value={s.nombre}
                                            onChange={(e) => cambiarSucursal(s.indice, 'nombre', e.target.value)}
                                        />
                                        <Msg>{errors[`sucursales.${s.indice}.nombre`]}</Msg>
                                    </label>

                                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500">
                                        WhatsApp
                                        <input
                                            type="tel"
                                            inputMode="tel"
                                            className={`${CAMPO} mt-1 normal-case tracking-normal`}
                                            value={s.whatsapp}
                                            onChange={(e) => cambiarSucursal(s.indice, 'whatsapp', e.target.value)}
                                            placeholder="5491127930349"
                                        />
                                        <span className="mt-1 block text-xs font-normal normal-case tracking-normal text-gray-500">
                                            Con código de país, sin «+» ni espacios (celular argentino: 549 + área + número). Se muestra como{' '}
                                            <strong>{legible(s.whatsapp)}</strong>.
                                        </span>
                                        <Msg>{errors[`sucursales.${s.indice}.whatsapp`]}</Msg>
                                    </label>

                                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500">
                                        Punto del Sistema Central
                                        <input
                                            className={`${CAMPO} mt-1 normal-case tracking-normal`}
                                            value={s.punto}
                                            onChange={(e) => cambiarSucursal(s.indice, 'punto', e.target.value)}
                                            placeholder="BA"
                                            maxLength={20}
                                        />
                                        <span className="mt-1 block text-xs font-normal normal-case tracking-normal text-gray-500">
                                            Es el código del punto de atención en el Central (ej.: BA, CBA); viaja con cada pedido. Vacío = rige el
                                            predeterminado del Central.
                                        </span>
                                        <Msg>{errors[`sucursales.${s.indice}.punto`]}</Msg>
                                    </label>
                                    <Msg>{errors[`sucursales.${s.indice}.id`] || errors[`sucursales.${s.indice}.activa`]}</Msg>
                                </div>
                            </section>
                        ))}
                    </div>

                    {/* Provincia → sucursal */}
                    <section className="admin-card rounded-2xl bg-white p-6 shadow-lg" aria-labelledby="titulo-provincias">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h3 id="titulo-provincias" className="text-lg font-bold text-gray-900">
                                    Provincias
                                </h3>
                                <p className="text-sm text-gray-500">
                                    La provincia que elige el cliente define la sucursal: su WhatsApp, su punto y qué vendedor ve el pedido.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por sucursal">
                                {[{ slug: 'todas', nombre: 'Todas', total: asignacion.length }, ...sucursales.map((s) => ({ slug: s.slug, nombre: s.nombre, total: cuenta(s.slug) }))].map((f) => (
                                    <button
                                        key={f.slug}
                                        type="button"
                                        onClick={() => setFiltro(f.slug)}
                                        aria-pressed={filtro === f.slug}
                                        className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                                            filtro === f.slug ? 'border-[#6000ca] bg-[#6000ca] text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-[#6000ca]'
                                        }`}
                                    >
                                        {f.nombre} · {f.total}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Cambio masivo */}
                        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-700">
                                <input
                                    type="checkbox"
                                    checked={todasVisiblesMarcadas}
                                    onChange={alternarVisibles}
                                    className="rounded border-gray-300 text-[#6000ca] focus:ring-[#6000ca]"
                                />
                                Marcar las {visibles.length} visibles
                            </label>
                            <span className="text-sm text-gray-500">{seleccionadas.length} marcadas</span>
                            <select
                                aria-label="Asignar las marcadas a"
                                className={`${CAMPO} w-auto`}
                                value={destinoMasivo}
                                onChange={(e) => setDestinoMasivo(e.target.value)}
                            >
                                <option value="">Asignar las marcadas a…</option>
                                {activas.map((s) => (
                                    <option key={s.slug} value={s.slug}>
                                        {s.nombre}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                onClick={aplicarMasivo}
                                disabled={!destinoMasivo || seleccionadas.length === 0}
                                className="rounded-lg border border-[#6000ca] px-4 py-2 text-sm font-semibold text-[#6000ca] transition-colors hover:bg-[#6000ca] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                Aplicar
                            </button>
                        </div>

                        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                            {visibles.map((p) => {
                                const actual = data.provincias[p.nombre];
                                const cambio = actual !== p.sucursal;
                                const invalida = !estaActiva(actual);
                                const error = errors[`provincias.${p.nombre}`];
                                return (
                                    <li
                                        key={p.nombre}
                                        className={`flex flex-wrap items-center gap-3 px-3 py-2.5 ${invalida ? 'bg-red-50' : cambio ? 'bg-amber-50' : ''}`}
                                    >
                                        <input
                                            type="checkbox"
                                            aria-label={`Marcar ${p.nombre}`}
                                            checked={seleccionadas.includes(p.nombre)}
                                            onChange={() => alternar(p.nombre)}
                                            className="rounded border-gray-300 text-[#6000ca] focus:ring-[#6000ca]"
                                        />
                                        <span className="min-w-0 flex-1 text-sm font-medium text-gray-900">
                                            {p.nombre}
                                            {cambio && <span className="ml-2 text-xs font-semibold text-amber-700">cambia: {nombreDe(p.sucursal)} → {nombreDe(actual)}</span>}
                                        </span>
                                        <select
                                            aria-label={`Sucursal de ${p.nombre}`}
                                            className={`${CAMPO} w-44 ${invalida ? 'border-red-400' : ''}`}
                                            value={actual}
                                            onChange={(e) => asignar([p.nombre], e.target.value)}
                                        >
                                            {sucursales.map((s) => (
                                                <option key={s.slug} value={s.slug} disabled={!s.activa}>
                                                    {s.nombre}
                                                    {s.activa ? '' : ' (inactiva)'}
                                                </option>
                                            ))}
                                        </select>
                                        {(error || invalida) && (
                                            <p className="w-full text-xs font-medium text-red-600">{error ?? 'Esa sucursal está inactiva: elegí otra.'}</p>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </section>

                    {/* Historial */}
                    <section className="admin-card rounded-2xl bg-white p-6 shadow-lg" aria-labelledby="titulo-historial">
                        <h3 id="titulo-historial" className="mb-3 text-lg font-bold text-gray-900">
                            Últimos cambios
                        </h3>
                        {cambios.length === 0 ? (
                            <p className="text-sm text-gray-500">Todavía no se cambió nada desde esta pantalla.</p>
                        ) : (
                            <ul className="divide-y divide-gray-100">
                                {cambios.map((c) => (
                                    <li key={c.id} className="py-2.5 text-sm">
                                        <div className="font-semibold text-gray-900">
                                            {c.quien} <span className="font-normal text-gray-500">· {formatearFechaHora(c.cuando)}</span>
                                        </div>
                                        <p className="text-gray-600">{c.resumen}</p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>

                {/* Barra de guardado */}
                <div className="sticky bottom-0 z-10 mt-6 border-t border-gray-200 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-6 lg:px-8">
                    <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-gray-600" aria-live="polite">
                            {hayCambios
                                ? `Sin guardar: ${cambiosEnSucursales} dato${cambiosEnSucursales === 1 ? '' : 's'} de sucursales y ${provinciasCambiadas.length} provincia${provinciasCambiadas.length === 1 ? '' : 's'}.`
                                : 'No hay cambios sin guardar.'}
                            {sinSucursalActiva.length > 0 && (
                                <span className="ml-2 font-semibold text-red-600">{sinSucursalActiva.length} con sucursal inactiva.</span>
                            )}
                        </p>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={descartar}
                                disabled={!hayCambios || form.processing}
                                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                            >
                                Descartar
                            </button>
                            <button
                                type="submit"
                                disabled={!hayCambios || form.processing || sinConfigurar}
                                className="rounded-lg bg-[#6000ca] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4d00a3] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {form.processing ? 'Guardando…' : 'Guardar cambios'}
                            </button>
                        </div>
                    </div>
                </div>
            </form>
        </AuthenticatedLayout>
    );
}
