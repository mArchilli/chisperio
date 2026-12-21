{{-- Formato «A4 (para imprimir)» del catálogo: tabla de tres columnas. Ver admin/catalogo.blade.php. --}}
    <style>
        @page { size: A4; margin: 12mm 10mm 14mm; }

        .hoja {
            width: 210mm;
            max-width: 100%;
            margin: 16px auto;
            padding: 10mm;
            background: #fff;
            box-shadow: 0 4px 24px rgba(46, 10, 94, .12);
        }

        .encabezado {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            padding: 12px 18px;
            border-bottom: 4px solid var(--violeta-oscuro);
            border-radius: 12px;
            background: var(--violeta);
            color: #fff;
        }

        .encabezado img { display: block; width: auto; height: 68px; }
        .encabezado-texto { text-align: right; }
        .encabezado h1 { margin: 0; font-size: 22px; font-weight: 800; }
        .encabezado p { margin: 2px 0 0; font-size: 11px; }

        .encabezado .leyenda {
            display: inline-block;
            margin-top: 6px;
            padding: 4px 10px;
            border-radius: 8px;
            background: #fff;
            color: var(--violeta-oscuro);
            font-size: 12px;
            font-weight: 800;
        }

        .encabezado .vigencia { margin-top: 4px; font-weight: 700; }

        .avisos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }

        .aviso {
            flex: 1 1 200px;
            padding: 8px 12px;
            border: 1px solid var(--violeta-borde);
            border-radius: 8px;
            background: var(--violeta-claro);
            color: var(--violeta-oscuro);
            font-size: 12px;
            font-weight: 700;
        }

        .aviso small { display: block; margin-top: 1px; color: var(--gris); font-size: 10px; font-weight: 500; }

        /* Sin overflow: hidden para que una categoría larga pueda seguir en la página siguiente. */
        .categoria { margin-top: 16px; border: 1px solid var(--linea); border-radius: 10px; }

        h2 {
            margin: 0;
            padding: 7px 12px;
            border-radius: 9px 9px 0 0;
            background: var(--violeta);
            color: #fff;
            font-size: 13px;
            font-weight: 800;
            letter-spacing: .05em;
            text-transform: uppercase;
        }

        h3 {
            margin: 0;
            padding: 5px 12px;
            border-top: 1px solid var(--violeta-borde);
            border-bottom: 1px solid var(--violeta-borde);
            background: var(--violeta-claro);
            color: var(--violeta-oscuro);
            font-size: 11px;
            font-weight: 700;
            letter-spacing: .04em;
            text-transform: uppercase;
        }

        h2, h3 { break-after: avoid; page-break-after: avoid; }

        table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        thead { display: table-header-group; }
        tr { break-inside: avoid; page-break-inside: avoid; }

        th {
            padding: 5px 12px;
            border-bottom: 1px solid var(--linea);
            color: var(--gris);
            font-size: 9px;
            font-weight: 700;
            letter-spacing: .05em;
            text-align: left;
            text-transform: uppercase;
        }

        td { padding: 6px 12px; border-bottom: 1px solid var(--linea); vertical-align: top; overflow-wrap: anywhere; }
        tbody tr:last-child td { border-bottom: 0; }
        tbody tr:nth-child(even) td { background: var(--fila); }

        .col-precio { width: 20%; }
        .col-escalas { width: 32%; }
        th.num, td.num { text-align: right; }
        td.num { white-space: nowrap; }

        .producto { font-weight: 600; }
        .precio { color: var(--violeta-oscuro); font-size: 12px; font-weight: 800; }
        .escalas span { display: block; white-space: nowrap; }
        .escalas b { color: var(--violeta-oscuro); }
        .sin-escalas { color: #9ca3af; }

        .vacio { padding: 40px 0; color: var(--gris); font-size: 13px; text-align: center; }

        .pie {
            margin-top: 18px;
            padding-top: 10px;
            border-top: 2px solid var(--violeta-borde);
            color: var(--gris);
            font-size: 10px;
            text-align: center;
            break-inside: avoid;
            page-break-inside: avoid;
        }

        .pie p { margin: 0; }
        .pie .contactos { margin-top: 6px; color: var(--violeta-oscuro); font-size: 11px; font-weight: 700; }
        .pie .contactos span { display: inline-block; margin: 0 8px; }

        @media screen and (max-width: 800px) {
            .hoja { width: auto; margin: 8px; padding: 12px; }
            .encabezado { flex-direction: column; align-items: flex-start; }
            .encabezado-texto { text-align: left; }
            th, td { padding-right: 6px; padding-left: 6px; }
            .col-precio { width: 24%; }
            .col-escalas { width: 40%; }
            .escalas span { white-space: normal; }
        }

        .pie a { color: inherit; text-decoration: none; }
    </style>
