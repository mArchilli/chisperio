{{--
    Formato «Celular» del catálogo: páginas de 110 × 196 mm (cerca de 9:16) para leer en el teléfono sin hacer zoom. Una
    columna, nada por debajo de 9.5pt y sin texto gris claro. Ver admin/catalogo.blade.php.
--}}
    <style>
        @page { size: 110mm 196mm; margin: 5mm; }

        body { font-size: 10.5pt; line-height: 1.35; }

        .hoja {
            width: 110mm;
            max-width: 100%;
            margin: 12px auto;
            padding: 5mm;
            background: #fff;
            box-shadow: 0 4px 24px rgba(46, 10, 94, .12);
        }

        .encabezado {
            display: flex;
            align-items: center;
            gap: 3mm;
            padding: 2mm 3mm;
            border-bottom: 3px solid var(--violeta-oscuro);
            border-radius: 10px;
            background: var(--violeta);
            color: #fff;
        }

        .encabezado img { display: block; flex: 0 0 auto; width: 37mm; height: auto; }
        .encabezado-texto { flex: 1; min-width: 0; text-align: right; }
        .encabezado h1 { margin: 0; font-size: 14pt; font-weight: 800; line-height: 1.2; }
        .encabezado p { margin: 2px 0 0; font-size: 9.5pt; font-weight: 600; }

        .encabezado .leyenda {
            display: inline-block;
            margin-top: 4px;
            padding: 3px 6px;
            border-radius: 6px;
            background: #fff;
            color: var(--violeta-oscuro);
            font-weight: 800;
        }

        .avisos { display: flex; flex-direction: column; gap: 2mm; margin-top: 3mm; }

        .aviso {
            padding: 2.5mm 3mm;
            border: 1px solid var(--violeta-borde);
            border-radius: 8px;
            background: var(--violeta-claro);
            color: var(--violeta-oscuro);
            font-size: 10.5pt;
            font-weight: 700;
        }

        .aviso small { display: block; margin-top: 1px; color: #1c1b1b; font-size: 9.5pt; font-weight: 500; }

        .categoria { margin-top: 4mm; }

        h2 {
            margin: 0;
            padding: 2mm 3mm;
            border-radius: 6px;
            background: var(--violeta);
            color: #fff;
            font-size: 14pt;
            font-weight: 800;
            line-height: 1.25;
            text-transform: uppercase;
            overflow-wrap: anywhere;
        }

        h3 {
            margin: 2mm 0 0;
            padding: 1.5mm 3mm;
            border-left: 4px solid var(--violeta);
            background: var(--violeta-claro);
            color: var(--violeta-oscuro);
            font-size: 11pt;
            font-weight: 800;
            text-transform: uppercase;
            overflow-wrap: anywhere;
        }

        /* Un título no puede quedar solo al final de una página, ni un producto partido en dos. */
        h2, h3 { break-inside: avoid; break-after: avoid; page-break-after: avoid; }

        .producto-tarjeta {
            padding: 2.2mm 3mm;
            border-bottom: 1px solid var(--violeta-borde);
            break-inside: avoid;
            page-break-inside: avoid;
        }

        .producto-tarjeta:nth-child(even) { background: #f3f4f6; }

        .producto-fila { display: flex; align-items: baseline; justify-content: space-between; gap: 3mm; }
        .producto-nombre { flex: 1; min-width: 0; margin: 0; font-size: 11pt; font-weight: 600; overflow-wrap: anywhere; }
        .precio { flex: 0 0 auto; color: var(--violeta-oscuro); font-size: 13pt; font-weight: 800; white-space: nowrap; }

        .escalas { margin: 1mm 0 0; padding: 0; list-style: none; }

        .escalas li {
            margin-top: 1mm;
            padding-left: 2.5mm;
            border-left: 3px solid var(--violeta);
            font-size: 10pt;
            font-weight: 500;
        }

        .escalas b { color: var(--violeta-oscuro); font-weight: 800; }

        .vacio { padding: 10mm 0; text-align: center; }

        .pie {
            margin-top: 5mm;
            padding-top: 3mm;
            border-top: 2px solid var(--violeta-borde);
            font-size: 9.5pt;
            text-align: center;
            break-inside: avoid;
            page-break-inside: avoid;
        }

        .pie p { margin: 0; }

        /* Zona táctil cómoda: se tocan desde el teléfono, en el PDF. */
        .boton-contacto {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-height: 11mm;
            margin-top: 2.5mm;
            padding: 1.5mm 3mm;
            border-radius: 8px;
            background: var(--violeta);
            color: #fff;
            font-size: 11pt;
            font-weight: 700;
            text-decoration: none;
            break-inside: avoid;
            page-break-inside: avoid;
        }

        .boton-contacto small { font-size: 9.5pt; font-weight: 500; }
    </style>
