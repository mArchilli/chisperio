<?php

namespace App\Enums;

/**
 * Cómo recibe el pedido quien compra (checkout mínimo): envío a sucursal de correo o retiro en la oficina (la sucursal del
 * pedido: Buenos Aires o Córdoba). Un pedido sin tipo guardado (anterior al checkout mínimo) es un envío.
 */
enum TipoEntrega: string
{
    case Envio = 'envio';
    case Retiro = 'retiro';

    public function label(): string
    {
        return match ($this) {
            self::Envio => 'Envío',
            self::Retiro => 'Retiro en oficina',
        };
    }
}
