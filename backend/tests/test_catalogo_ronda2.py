"""Filtros públicos del catálogo."""
from fastapi.testclient import TestClient

from tests.conftest import API


def test_filtros_catalogo_por_tipo_y_combinacion(http: TestClient) -> None:
    ruta = f"{API}/productos"
    preventas = http.get(ruta, params={"tipo": "preventas"}).json()
    expansiones = http.get(ruta, params={"tipo": "expansiones"}).json()
    assert preventas and all(p["is_preorder"] or p["estado_lanzamiento"] in ("anunciado", "preventas") for p in preventas)
    assert expansiones and all(p["is_expansion"] for p in expansiones)
    elegida = next(p for p in expansiones if p["name"].startswith("Catan"))
    filtros = {"tipo": "expansiones", "marca_id": elegida["brand"], "q": "Catan",
               "categoria_id": elegida["category_ids"][0], "precio_min": elegida["price"]}
    respuesta = http.get(ruta, params=filtros)
    assert respuesta.status_code == 200
    assert elegida["id"] in [p["id"] for p in respuesta.json()]
    assert all(p["brand"] == filtros["marca_id"] and p["is_expansion"] and p["price"] >= filtros["precio_min"] for p in respuesta.json())
    assert http.get(ruta, params={"tipo": "otro"}).status_code == 422


def test_total_catalogo_y_ajuste_de_pagina(http: TestClient) -> None:
    ruta = f"{API}/productos"
    for filtros in ({}, {"tipo": "expansiones", "q": "Catan"}, {"q": "sin-resultados-xx"}):
        esperado = http.get(ruta, params={**filtros, "limit": 500}).json()
        for pagina in (1, 2, 999):
            respuesta = http.get(ruta, params={**filtros, "limit": 2, "pagina": pagina})
            assert respuesta.status_code == 200, respuesta.text
            datos = respuesta.json()
            assert datos["total"] == len(esperado)
            assert datos["total_paginas"] == (len(esperado) + 1) // 2
            assert datos["pagina"] == min(pagina, max(1, datos["total_paginas"]))
            inicio = (datos["pagina"] - 1) * 2
            assert datos["items"] == esperado[inicio:inicio + 2]


def test_busqueda_catalogo_literal_sin_distinguir_tildes_y_mayusculas(http: TestClient) -> None:
    ruta = f"{API}/productos"

    def buscar(termino, **filtros):
        respuesta = http.get(ruta, params={"q": termino, "pagina": 1, "limit": 50, **filtros})
        assert respuesta.status_code == 200, respuesta.text
        datos = respuesta.json()
        assert datos["total"] == len(datos["items"])
        return datos["items"]

    base = buscar("Catan: El juego")
    assert [p["name"] for p in base] == ["Catan: El juego"]
    assert buscar("  CATAN  ") == buscar("catan")
    assert len(buscar("catan")) > len(base)
    assert buscar("pandemic")
    assert buscar("código") == buscar("codigo") and buscar("código")
    assert buscar(base[0]["gtin"]) == base
    devir = buscar("Devir")
    assert devir and any(p["brand_name"] == "Devir" for p in devir)
    for termino in ("%", "_", "'", "[", "]", "[AC]", "sin-resultados-xx"):
        assert buscar(termino) == []

    expansiones = buscar("catan", marca_id=base[0]["brand"], tipo="expansiones")
    assert expansiones and all(p["is_expansion"] for p in expansiones)
    objetivo = expansiones[0]
    assert objetivo in buscar("CATAN", marca_id=objetivo["brand"], tipo="expansiones",
                             categoria_id=objetivo["category_ids"][0], precio_min=objetivo["price"])


def test_q_es_el_parametro_canonico_del_catalogo(http: TestClient) -> None:
    ruta = f"{API}/productos"
    consulta = {"pagina": 1, "limit": 2}
    respuesta = http.get(ruta, params={**consulta, "q": "Catan"})
    assert respuesta.status_code == 200
    filtrado = respuesta.json()
    assert filtrado["total"] > len(filtrado["items"]) == 2
    assert http.get(ruta, params={**consulta, "busqueda": "Catan"}).json() == filtrado
    assert http.get(ruta, params={**consulta, "q": "Catan", "busqueda": "otro"}).json() == filtrado
    assert http.get(ruta, params={**consulta, "q": "sin-resultados-xx"}).json() == {
        "items": [], "total": 0, "total_paginas": 0, "pagina": 1,
    }
