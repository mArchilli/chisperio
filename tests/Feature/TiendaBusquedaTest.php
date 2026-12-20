<?php

namespace Tests\Feature;

use App\Models\Categoria;
use App\Models\Combo;
use App\Models\Producto;
use App\Support\BusquedaNormalizada;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Corre en SQLite (donde LIKE no ignora tildes): que pase acá demuestra que la búsqueda
 * ya no depende de la collation de la base.
 */
class TiendaBusquedaTest extends TestCase
{
    use RefreshDatabase;

    private function props(string $query): array
    {
        return $this->get('/tienda'.$query)->assertOk()->viewData('page')['props'];
    }

    private function titulos(string $q, string $extra = ''): array
    {
        return collect($this->props('?q='.urlencode($q).$extra)['productos']['data'])->pluck('titulo')->all();
    }

    private function crear(string $titulo, array $extra = []): Producto
    {
        return Producto::factory()->create(['titulo' => $titulo, 'precio' => 100, 'is_active' => true, 'stock' => 10, ...$extra]);
    }

    private function catalogo(): void
    {
        $this->crear('Chispas Frías 2×20');
        $this->crear('Lanzachispas Inalámbrico');
        $this->crear('Bastón de luz');
        $this->crear('Pistola PULY', ['descripcion' => '<p>Dispara <strong>chispas frías</strong> al instante.</p>']);
        $this->crear('Detonador');
    }

    #[DataProvider('casosDelCatalogo')]
    public function test_casos_del_catalogo(string $busqueda, array $esperados): void
    {
        $this->catalogo();

        $this->assertSame($esperados, $this->titulos($busqueda));
    }

    public static function casosDelCatalogo(): array
    {
        $chispas = ['Chispas Frías 2×20', 'Pistola PULY'];

        return [
            'sin tilde' => ['chispas frias', $chispas],
            'con tilde' => ['chispas frías', $chispas],
            'mayúsculas' => ['CHISPAS FRIAS', $chispas],
            'singular' => ['chispa fria', $chispas],
            'otro orden' => ['frias chispas', $chispas],
            'espacios de más' => ['  chispas   frias  ', $chispas],
            'x por ×' => ['2x20', ['Chispas Frías 2×20']],
            'chispas + medida' => ['chispas frias 2x20', ['Chispas Frías 2×20']],
            'lanzachispas pegado' => ['lanzachispas', ['Lanzachispas Inalámbrico']],
            'lanza chispas separado' => ['lanza chispas', ['Lanzachispas Inalámbrico']],
            'baston sin tilde' => ['baston', ['Bastón de luz']],
            'pistola' => ['pistola', ['Pistola PULY']],
            'detonador' => ['detonador', ['Detonador']],
            'inalambrico sin tilde' => ['inalambrico', ['Lanzachispas Inalámbrico']],
            'sin resultados' => ['xyz', []],
            'marca ausente' => ['chisperio', []],
        ];
    }

    public function test_los_titulos_van_antes_que_las_coincidencias_solo_en_la_descripcion(): void
    {
        // "Pistola" sale primero en A→Z, pero solo menciona "chispas frías" en la descripción.
        $this->crear('Antorcha', ['descripcion' => '<p>Usa chispas frías</p>']);
        $this->crear('Zeta Chispas Frías');
        $this->crear('Beta Chispas Frías');

        $this->assertSame(['Beta Chispas Frías', 'Zeta Chispas Frías', 'Antorcha'], $this->titulos('chispas frias'));
    }

    public function test_la_categoria_va_entre_el_titulo_y_la_descripcion(): void
    {
        $categoria = Categoria::create(['nombre' => 'Chispas Frías']);
        $this->crear('Aaa solo descripción', ['descripcion' => 'chispas frías']);
        $this->crear('Bbb de la categoría')->categorias()->attach($categoria);
        $this->crear('Ccc Chispas Frías');

        $this->assertSame(
            ['Ccc Chispas Frías', 'Bbb de la categoría', 'Aaa solo descripción'],
            $this->titulos('chispas frias')
        );
    }

    public function test_sin_stock_sigue_al_final_antes_que_la_relevancia(): void
    {
        $this->crear('Chispas Frías agotadas', ['stock' => 0]);
        $this->crear('Antorcha', ['descripcion' => 'chispas frías']);

        $this->assertSame(['Antorcha', 'Chispas Frías agotadas'], $this->titulos('chispas frias'));
    }

    public function test_el_orden_elegido_desempata_dentro_de_cada_nivel(): void
    {
        $this->crear('Chispas Frías B', ['precio' => 100]);
        $this->crear('Chispas Frías A', ['precio' => 300]);

        $this->assertSame(['Chispas Frías A', 'Chispas Frías B'], $this->titulos('chispas', '&orden=az'));
        $this->assertSame(['Chispas Frías B', 'Chispas Frías A'], $this->titulos('chispas', '&orden=precio-asc'));
    }

    public function test_la_busqueda_convive_con_categoria_total_y_paginacion(): void
    {
        $categoria = Categoria::create(['nombre' => 'Efectos']);
        foreach (range(1, 30) as $i) {
            $this->crear(sprintf('Chispa %02d', $i))->categorias()->attach($categoria);
        }
        $this->crear('Chispa fuera de categoría');

        $pagina1 = $this->props('?q=chispas&categoria='.$categoria->id);
        $this->assertSame(30, $pagina1['productos']['total']);
        $this->assertCount(24, $pagina1['productos']['data']);
        $this->assertSame('chispas', $pagina1['filters']['q']);

        $pagina2 = $this->props('?q=chispas&categoria='.$categoria->id.'&page=2');
        $this->assertCount(6, $pagina2['productos']['data']);
        $this->assertSame(2, $pagina2['productos']['current_page']);
    }

    public function test_los_comodines_y_el_sql_del_usuario_no_se_interpretan(): void
    {
        $this->catalogo();

        // Sin letras ni números no hay palabras útiles: no se filtra (y menos se interpreta como comodín).
        $this->assertCount(5, $this->props('?q=%25')['productos']['data']);
        $this->assertCount(5, $this->props('?q=_____')['productos']['data']);
        $this->assertSame([], $this->titulos("' OR 1=1 --"));
        $this->assertCount(5, $this->props('?q=a')['productos']['data'], 'una sola letra no filtra');
        $this->assertCount(5, $this->props('?q[]=chispas')['productos']['data'], 'q como array se ignora');
    }

    public function test_la_busqueda_no_matchea_las_etiquetas_html_de_la_descripcion(): void
    {
        $this->crear('Pistola', ['descripcion' => '<p class="ql-align-center"><strong>Fuerte</strong></p>']);

        $this->assertSame([], $this->titulos('strong'));
        $this->assertSame([], $this->titulos('class'));
        $this->assertSame(['Pistola'], $this->titulos('fuerte'));
    }

    public function test_los_combos_tambien_se_buscan_sin_tildes_y_en_cualquier_orden(): void
    {
        Combo::create(['titulo' => 'Combo Chispas Frías', 'precio' => 500, 'is_active' => true]);
        Combo::create(['titulo' => 'Combo Humo', 'precio' => 500, 'is_active' => true]);

        $combos = fn (string $q) => collect($this->props('?q='.urlencode($q))['combos'])->pluck('titulo')->all();

        $this->assertSame(['Combo Chispas Frías'], $combos('frias chispa'));
        $this->assertSame([], $combos('xyz'));
    }

    public function test_helper_normaliza_igual_termino_y_texto(): void
    {
        $this->assertSame('chispas frias 2x20', BusquedaNormalizada::normalizar('  Chispas   FRÍAS 2×20 '));
        $this->assertSame('nandu', BusquedaNormalizada::normalizar('Ñandú'));
        $this->assertSame(['chispa', 'fria'], BusquedaNormalizada::palabras('a Chispas  frias'));
        $this->assertNull(BusquedaNormalizada::rankear('a', [['id' => 1, 'titulo' => 'x']]));
    }
}
