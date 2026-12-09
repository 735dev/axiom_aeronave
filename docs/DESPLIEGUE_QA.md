# Desplegar calidad

El sitio público de calidad es https://aereo.axiomcoretech.com. El API y la web salen solo de la rama `qa`. Este camino no toca producción (`api-aereo.axiomcoretech.com`, servidor humboltd).

GitHub Actions no tiene minutos en la cuenta 735dev. Mientras eso siga así, el despliegue es el script de abajo. Los workflows `.github/workflows/deploy-qa.yml` se dejan en el repo para cuando vuelvan los minutos.

## Antes

1. Estar en la rama `qa` del repo que se va a publicar.
2. Commit de lo que cambió y `git push origin qa`.
3. El árbol local tiene que quedar limpio y en el mismo commit que `origin/qa`. Si no, el script se niega.
4. La llave `~/.ssh/aereo_qa_web` tiene que existir en esta máquina. No se copia al repo.

## Publicar

Desde el frontend (`axiom_aeronave`):

```bash
bash scripts/deploy-qa.sh          # API y después la web
bash scripts/deploy-qa.sh --api    # solo el API
bash scripts/deploy-qa.sh --web    # solo la web
```

Desde el backend (`axiom_aeronave_backend`), solo el API:

```bash
bash scripts/deploy-qa.sh
```

Ese script no acepta el nombre de una rama. Si la rama actual no es `qa`, termina sin publicar.

Antes de subir, el API corre `pytest tests/unit` y la web corre `npx tsc --noEmit` y `npx vitest run`. `SKIP_CHECKS=1` salta esas pruebas. No usarlo para tapar una suite en rojo.

## Qué queda en el servidor

Servidor `104.251.211.39`, usuario `root`.

| Pieza | Carpeta | Cómo se levanta | Salud |
|---|---|---|---|
| API | `/root/axiom_aeronave_backend` | `make qa` (proyecto `aero-qa`) | `http://127.0.0.1:8022/health` |
| Web | `/root/axiom_aeronave` | compose `aero-web-qa`, servicio `web` | `/healthz` dentro del contenedor |

El script clona por HTTPS si la carpeta no existe, hace `git pull --ff-only origin qa` y comprueba que el commit del servidor sea el de `origin/qa`. El API necesita su `.env` en el servidor. No corre `make prod` y no recrea el proxy ni los otros stacks.
