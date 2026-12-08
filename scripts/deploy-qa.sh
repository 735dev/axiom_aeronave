#!/usr/bin/env bash
# Publica calidad (API y web) desde la rama qa.
# GitHub Actions no tiene minutos. Este script repite
# .github/workflows/deploy-qa.yml de los dos repos y se niega
# a publicar main o producción.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${AERO_QA_HOST:-104.251.211.39}"
USER_NAME="${AERO_QA_USER:-root}"
KEY="${AERO_QA_KEY:-$HOME/.ssh/aereo_qa_web}"
API_ROOT="$ROOT/../axiom_aeronave_backend"
APP=/root/axiom_aeronave
REPO=https://github.com/735dev/axiom_aeronave.git
MODE="${1:-both}"

usage() {
  echo "Uso: scripts/deploy-qa.sh [--api|--web]"
  echo "Sin argumentos publica la API y después la web, ambas desde origin/qa."
  echo "SKIP_CHECKS=1 omite tsc, Vitest y pytest."
}

case "$MODE" in
  -h|--help) usage; exit 0 ;;
  --api) MODE=api ;;
  --web) MODE=web ;;
  both) ;;
  *)
    echo "Argumento no válido. El único destino es la rama qa." >&2
    usage >&2
    exit 1
    ;;
esac

cd "$ROOT"

branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$branch" != "qa" ]]; then
  echo "Rechazado: el despliegue solo corre en la rama qa (ahora: $branch)." >&2
  exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Rechazado: hay cambios sin commit. Primero se suben a origin/qa." >&2
  exit 1
fi
git fetch origin qa
local_sha="$(git rev-parse HEAD)"
remote_sha="$(git rev-parse origin/qa)"
if [[ "$local_sha" != "$remote_sha" ]]; then
  echo "Rechazado: qa local ($local_sha) no es origin/qa ($remote_sha)." >&2
  exit 1
fi
if [[ ! -f "$KEY" ]]; then
  echo "No está la llave de calidad: $KEY" >&2
  exit 1
fi

if [[ "$MODE" == "api" || "$MODE" == "both" ]]; then
  if [[ ! -x "$API_ROOT/scripts/deploy-qa.sh" && ! -f "$API_ROOT/scripts/deploy-qa.sh" ]]; then
    echo "No está el script de la API en $API_ROOT/scripts/deploy-qa.sh" >&2
    exit 1
  fi
  bash "$API_ROOT/scripts/deploy-qa.sh"
fi

if [[ "$MODE" == "api" ]]; then
  exit 0
fi

if [[ "${SKIP_CHECKS:-}" != "1" ]]; then
  echo "Typecheck y Vitest de la web…"
  (cd "$ROOT" && npx tsc --noEmit && npx vitest run)
fi

echo "Publicando web ${remote_sha:0:7} en calidad…"
ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
  "$USER_NAME@$HOST" bash -s << EOF
set -euo pipefail
APP=$APP
REPO=$REPO
EXPECTED=$remote_sha
if [[ ! -d "\$APP/.git" ]]; then
  git clone --branch qa "\$REPO" "\$APP"
fi
cd "\$APP"
git remote set-url origin "\$REPO"
git fetch origin qa
git checkout qa
git pull --ff-only origin qa
got="\$(git rev-parse HEAD)"
if [[ "\$got" != "\$EXPECTED" ]]; then
  echo "El servidor quedó en \$got y se esperaba \$EXPECTED" >&2
  exit 1
fi
docker compose -p aero-web-qa -f docker/qa/docker-compose.qa.yml up -d --build web
cid="\$(docker compose -p aero-web-qa -f docker/qa/docker-compose.qa.yml ps -q web)"
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  if docker exec "\$cid" wget -q -O /dev/null http://127.0.0.1:8080/healthz; then
    echo "Web qa lista en \$(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 10
done
echo "aero-web-qa no respondió en /healthz" >&2
exit 1
EOF
