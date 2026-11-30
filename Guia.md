# Guía de Entorno Local: SQL Server + Flyway + FastAPI (Ludikard)

Esta guía resume cómo configurar variables de entorno, levantar los servicios con Docker y verificar la API de FastAPI conectada a `LudikardDB`.

---

## 1. Crear `.env` desde `.env.example`

Para copiar `.env.example` a `.env` en la raiz del proyecto en la terminal de VS:

*
  ```bash
  cp .env.example .env
  ```

Después abre `.env` y asigna tu contraseña real (por ejemplo `EjemploDeContra.25!`, cumpliendo longitud mínima de 8 caracteres y al menos 3 de los 4 grupos: mayúsculas, minúsculas, dígitos y símbolos).

---

## 2. Levantar los servicios con Docker

Desde la carpeta raíz del proyecto (`Ludikard`):

```powershell
docker compose up -d --build
```

### Comandos útiles de verificación y mantenimiento

* **Ver estado de los contenedores:**
  ```powershell
  docker compose ps
  ```

* **Revisar logs de Flyway (migraciones):**
  ```powershell
  docker compose logs flyway
  ```

* **Revisar logs del backend en vivo:**
  ```powershell
  docker compose logs -f backend
  ```

* **Reiniciar desde cero borrando volúmenes (solo si quieres borrar datos de SQL Server, hazlo en caso de un error con flyway):**
  ```powershell
  docker compose down -v
  docker compose up -d --build
  ```

---

## 3. Documentación interactiva de FastAPI y endpoints

Una vez que el contenedor del backend esté corriendo en el puerto `8000`:

* **Swagger UI (Docs interactivos):** [http://localhost:8000/docs](http://localhost:8000/docs)
* **ReDoc (Documentación alternativa):** [http://localhost:8000/redoc](http://localhost:8000/redoc)
* **OpenAPI JSON:** [http://localhost:8000/openapi.json](http://localhost:8000/openapi.json)