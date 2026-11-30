# Guía de conexión: Ludikard

La API y la base de datos corren en la VM. En su PC no necesita Docker.

## 1. Abrir el túnel

En PowerShell, ejecute este comando y deje la ventana abierta:

```powershell
ssh -i "ssh -i "$HOME\.ssh\ludikard" ubuntu@18.221.22.48" -N -L 8000:127.0.0.1:8000 -L 14330:127.0.0.1:1433 ubuntu@18.221.22.48
```

No mostrará nada, y eso es normal. Para cerrar el túnel, presione `Ctrl+C`.

## 2. Documentación de la API

* **Swagger UI:** [http://localhost:8000/docs](http://localhost:8000/docs)
* **ReDoc:** [http://localhost:8000/redoc](http://localhost:8000/redoc)
* **OpenAPI JSON:** [http://localhost:8000/openapi.json](http://localhost:8000/openapi.json)