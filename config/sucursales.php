<?php

/*
|--------------------------------------------------------------------------
| Sucursales de atención — valores iniciales y respaldo
|--------------------------------------------------------------------------
|
| La fuente de verdad es la base (tablas `sucursales` y `sucursal_provincias`), que el ADMIN edita en «Sucursales». Este
| archivo cumple dos funciones:
|
|  1. Semilla: la migración que crea las tablas las llena con estos valores (los mismos que había fijos en el código antes de que
|     fueran configurables: el JSON provincia → sucursal, los números de WhatsApp de `whatsapp.js` y los puntos de `integracion.puntos`).
|  2. Respaldo: si las tablas no existen o están vacías, la web usa estos valores como si fueran la configuración.
|
| `punto` es el código de punto de atención del Sistema Central (`puntos` de GET /referencias). Las variables de entorno siguen
| mandando acá, así un despliegue con otros códigos los toma al sembrar.
|
| Los `id` de las sucursales (`buenos-aires`, `cordoba`) son fijos: coinciden con `App\Enums\Sucursal`, con `pedidos.sucursal` y con
| `users.sucursal`. Lo que se configura es el resto: nombre, WhatsApp, punto, si está activa y qué provincias atiende.
|
*/

return [
    'sucursales' => [
        'buenos-aires' => [
            'nombre' => 'Buenos Aires',
            // Formato internacional sin `+` (como piden wa.me y whatsapp://).
            'whatsapp' => env('SUCURSAL_WHATSAPP_BUENOS_AIRES', '5491127930349'),
            'punto' => env('INTEGRACION_PUNTO_BUENOS_AIRES', 'BA'),
            'orden' => 1,
        ],
        'cordoba' => [
            'nombre' => 'Córdoba',
            'whatsapp' => env('SUCURSAL_WHATSAPP_CORDOBA', '5493516766208'),
            'punto' => env('INTEGRACION_PUNTO_CORDOBA', 'CBA'),
            'orden' => 2,
        ],
    ],

    // La que atiende una provincia sin asignar (texto libre del admin que no se reconoce). Si está inactiva, la primera activa.
    'por_defecto' => 'buenos-aires',

    // La asignación original: centro + norte + Cuyo → Córdoba; el este, el litoral y toda la Patagonia → Buenos Aires.
    // Lo que no figura acá va a la sucursal por defecto.
    'provincias_de' => [
        'cordoba' => [
            'Córdoba', 'Santiago del Estero', 'Tucumán', 'Salta', 'Jujuy', 'Catamarca', 'La Rioja', 'San Juan', 'San Luis', 'Mendoza',
        ],
    ],
];
