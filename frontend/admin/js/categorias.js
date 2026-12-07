if (Ludikard.auth.requerirAdmin()) {
  Ludikard.crudAdmin.iniciar({
    titulo: 'Categorías y Mecánicas',
    descripcion: 'Organiza los productos del catálogo por categoría.',
    entidad: 'categoría',
    ruta: '/categorias',
    filtro: 'categoria_id',
    campos: [{nombre: 'name', etiqueta: 'Nombre', requerido: true, maximo: 100, columna: true}]
  });
}
