#!/usr/bin/env bash
set -euo pipefail

echo "=== NoKabin VPS Setup & Deploy Script ==="

# 1. Install git/curl only if missing
if ! command -v curl >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1; then
    apt-get update -y && apt-get install -y curl git ca-certificates
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y curl git ca-certificates
  elif command -v yum >/dev/null 2>&1; then
    yum install -y curl git ca-certificates
  fi
fi

# 2. Install Docker if not present
if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi

# 2.5. Configure Iranian Docker Hub mirrors if not already configured (prevents 403 Forbidden on Iran VPS)
if [ ! -f /etc/docker/daemon.json ] || ! grep -q "registry-mirrors" /etc/docker/daemon.json 2>/dev/null; then
  echo "Configuring Docker Hub mirror (ArvanCloud / Iran)..."
  mkdir -p /etc/docker
  cat <<'EOF' > /etc/docker/daemon.json
{
  "registry-mirrors": [
    "https://docker.arvancloud.ir",
    "https://docker.haiocloud.com"
  ]
}
EOF
  systemctl restart docker
fi

# Pre-pull base image via daemon mirror so docker build won't hit registry-1.docker.io 403
if ! docker image inspect node:24-slim >/dev/null 2>&1; then
  echo "Pulling node:24-slim via mirror..."
  if ! docker pull node:24-slim; then
    docker pull docker.arvancloud.ir/library/node:24-slim
    docker tag docker.arvancloud.ir/library/node:24-slim node:24-slim
  fi
fi

# 3. Prepare .env if missing & ensure Melipayamak live OTP is enabled
if [ ! -f .env ]; then
  cp .env.example .env
  RAND_SECRET=$(openssl rand -hex 32 2>/dev/null || date +%s%N | sha256sum | cut -c1-64)
  sed -i "s|change-this-to-a-long-random-secret-key-in-production|$RAND_SECRET|g" .env
  echo ".env created with a fresh random APP_SECRET."
fi
sed -i "s|^OTP_TEST_MODE=true|OTP_TEST_MODE=false|g" .env
grep -q "^MELIPAYAMAK_USERNAME=" .env && sed -i "s|^MELIPAYAMAK_USERNAME=.*|MELIPAYAMAK_USERNAME=989225603574|g" .env || echo "MELIPAYAMAK_USERNAME=989225603574" >> .env
grep -q "^MELIPAYAMAK_PASSWORD=" .env && sed -i "s|^MELIPAYAMAK_PASSWORD=.*|MELIPAYAMAK_PASSWORD=80c521ed-98e2-49e9-97f9-869c2af8c27c|g" .env || echo "MELIPAYAMAK_PASSWORD=80c521ed-98e2-49e9-97f9-869c2af8c27c" >> .env
grep -q "^MELIPAYAMAK_TOKEN=" .env && sed -i "s|^MELIPAYAMAK_TOKEN=.*|MELIPAYAMAK_TOKEN=80c521ed-98e2-49e9-97f9-869c2af8c27c|g" .env || echo "MELIPAYAMAK_TOKEN=80c521ed-98e2-49e9-97f9-869c2af8c27c" >> .env
grep -q "^MELIPAYAMAK_OTP_BODY_ID=" .env && sed -i "s|^MELIPAYAMAK_OTP_BODY_ID=.*|MELIPAYAMAK_OTP_BODY_ID=595982|g" .env || echo "MELIPAYAMAK_OTP_BODY_ID=595982" >> .env
grep -q "^PUBLIC_BASE_URL=" .env && sed -i "s|^PUBLIC_BASE_URL=.*localhost.*|PUBLIC_BASE_URL=https://nowcabin.ir|g" .env || echo "PUBLIC_BASE_URL=https://nowcabin.ir" >> .env

mkdir -p data uploads

# 4. Free disk space from dangling images / build cache / logs before building
docker container prune -f >/dev/null 2>&1 || true
docker image prune -f >/dev/null 2>&1 || true
docker builder prune -af >/dev/null 2>&1 || docker builder prune -f >/dev/null 2>&1 || true
truncate -s 0 /var/lib/docker/containers/*/*-json.log 2>/dev/null || true
apt-get clean >/dev/null 2>&1 || true
rm -rf /var/log/*.gz /var/log/*.[0-9] 2>/dev/null || true
journalctl --vacuum-size=20M >/dev/null 2>&1 || true
df -h /

# 5. Build and launch Docker container using cached base image
export DOCKER_BUILDKIT=0
export COMPOSE_DOCKER_CLI_BUILD=0

if docker compose version >/dev/null 2>&1; then
  docker compose up -d --build
elif command -v docker-compose >/dev/null 2>&1; then
  docker-compose up -d --build
else
  echo "ERROR: Neither 'docker compose' nor 'docker-compose' was found."
  exit 1
fi

docker image prune -f >/dev/null 2>&1 || true

echo ""
echo "=== NoKabin is running on http://$(hostname -I | awk '{print $1}'):3000 ==="
echo "Check status: docker compose ps"
echo "View logs:    docker compose logs -f"
