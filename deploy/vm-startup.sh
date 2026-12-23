#!/bin/bash
# Start-up script of the SnowLearning VM (Container-Optimized OS), run as root at every boot.
# Starts two containers on one Docker network:
#   app    the production image (deploy/Dockerfile), port 8080 inside the network only
#   caddy  HTTPS on ports 80/443 with a free Let's Encrypt certificate, forwarding to app
# Settings come from the VM's metadata (set with gcloud, see deploy/README.md), never from git:
#   sl-host    the site's host name, e.g. 136-85-75-191.sslip.io
#   sl-image   the image to run
#   sl-env     the app's environment file (DATABASE_URL, GEMINI_API_KEY, ...)
#   sl-db-ca   Cloud SQL's server certificate, so the database connection is verified
# The rendered slide pages (D71) live in $DIR/slides, copied there by deploy/push_slides.sh, and
# are shown only while sl-env sets SHOW_SLIDES=true.
set -euo pipefail

MD=http://metadata.google.internal/computeMetadata/v1/instance/attributes
get() { curl -sf -H 'Metadata-Flavor: Google' "$MD/$1"; }

DIR=/var/lib/snowlearning
mkdir -p "$DIR/caddy-data" "$DIR/caddy-config" "$DIR/certs" "$DIR/slides"
export HOME=$DIR   # docker-credential-gcr writes its config here; /root is read-only on COS

HOST=$(get sl-host)
IMAGE=$(get sl-image)
(umask 077; get sl-env > "$DIR/app.env")
get sl-db-ca > "$DIR/certs/server-ca.pem"
chmod 644 "$DIR/certs/server-ca.pem"
cat > "$DIR/Caddyfile" <<CADDY
$HOST {
	encode zstd gzip
	reverse_proxy app:8080
}
CADDY

docker-credential-gcr configure-docker --registries="${IMAGE%%/*}"
docker network inspect sl >/dev/null 2>&1 || docker network create sl
docker pull "$IMAGE"
docker rm -f app caddy >/dev/null 2>&1 || true

docker run -d --name app --network sl --restart=always \
  --env-file "$DIR/app.env" -e PORT=8080 \
  -v "$DIR/certs:/certs:ro" \
  -v "$DIR/slides:/slides:ro" \
  --log-driver=gcplogs \
  "$IMAGE"

docker run -d --name caddy --network sl --restart=always \
  -p 80:80 -p 443:443 \
  -v "$DIR/Caddyfile:/etc/caddy/Caddyfile:ro" \
  -v "$DIR/caddy-data:/data" -v "$DIR/caddy-config:/config" \
  --log-driver=gcplogs \
  caddy:2

docker image prune -f >/dev/null
