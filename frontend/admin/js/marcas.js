if (Ludikard.auth.requerirAdmin()) {
  Ludikard.crudAdmin.iniciar({
    titulo: 'Marcas y Editoriales',
    descripcion: 'Gestiona las marcas que aparecen en el catálogo.',
    entidad: 'marca',
    ruta: '/marcas',
    filtro: 'marca_id',
    campos: [
      {nombre: 'name', etiqueta: 'Nombre', requerido: true, maximo: 100, columna: true},
      {nombre: 'slug', etiqueta: 'Slug', requerido: true, maximo: 100, columna: true},
      {nombre: 'web_url', etiqueta: 'Sitio web', maximo: 500},
      {nombre: 'logo_url', etiqueta: 'URL del logo', maximo: 500},
      {nombre: 'description', etiqueta: 'Descripción', multilinea: true, maximo: 500}
    ]
  });
}
