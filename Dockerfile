FROM node:24-slim

WORKDIR /app

# Layer 1: Lightweight Python CV dependencies (cached separately)
RUN set -e; \
    if node -e "fetch('http://mirror.arvancloud.ir/debian/', {signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then \
      find /etc/apt -type f \( -name "*.list" -o -name "*.sources" \) -exec sed -i 's|http://deb.debian.org/debian|http://mirror.arvancloud.ir/debian|g; s|http://security.debian.org/debian-security|http://mirror.arvancloud.ir/debian-security|g' {} + 2>/dev/null || true; \
    fi; \
    APT_OPTS="-o Acquire::ForceIPv4=true -o Acquire::http::Timeout=15 -o Acquire::Retries=2"; \
    apt-get $APT_OPTS update && \
    apt-get $APT_OPTS install -y --no-install-recommends python3 python3-numpy python3-pil && \
    rm -rf /var/lib/apt/lists/*

# Layer 2: Chromium headless WebGL runtime (cached separately so code pushes stay <20s)
RUN set -e; \
    chmod 1777 /tmp; \
    APT_OPTS="-o Acquire::ForceIPv4=true -o Acquire::http::Timeout=20 -o Acquire::Retries=2 -o APT::Sandbox::User=root"; \
    UPDATED=0; \
    for MIRROR in "http://mirror.arvancloud.ir/debian" "http://deb.debian.org/debian"; do \
      if [ "$MIRROR" = "http://mirror.arvancloud.ir/debian" ]; then SEC_MIRROR="http://mirror.arvancloud.ir/debian-security"; else SEC_MIRROR="http://security.debian.org/debian-security"; fi; \
      echo "Trying Debian mirror: $MIRROR ($SEC_MIRROR)"; \
      printf "Types: deb\nURIs: %s\nSuites: bookworm bookworm-updates\nComponents: main\nSigned-By: /usr/share/keyrings/debian-archive-keyring.gpg\n\nTypes: deb\nURIs: %s\nSuites: bookworm-security\nComponents: main\nSigned-By: /usr/share/keyrings/debian-archive-keyring.gpg\n" "$MIRROR" "$SEC_MIRROR" > /etc/apt/sources.list.d/debian.sources; \
      rm -rf /var/lib/apt/lists/*; \
      if apt-get $APT_OPTS update; then UPDATED=1; break; fi; \
    done; \
    [ "$UPDATED" = "1" ] && \
    apt-get $APT_OPTS install -y --no-install-recommends chromium && \
    rm -rf /var/lib/apt/lists/*

# Layer 3: Xray-core for direct vless:// WhatsApp proxy support (uses Node fetch + Python zipfile, no apt-get needed)
RUN set -e; \
    ARCH=$(uname -m); \
    if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then export XRAY_FILE="Xray-linux-arm64-v8a.zip"; else export XRAY_FILE="Xray-linux-64.zip"; fi; \
    node -e "(async()=>{const u='https://github.com/XTLS/Xray-core/releases/latest/download/'+process.env.XRAY_FILE;for(let i=1;i<=2;i++){try{const r=await fetch(u,{signal:AbortSignal.timeout(180000)});if(!r.ok)throw new Error('HTTP '+r.status);require('fs').writeFileSync('/tmp/xray.zip',Buffer.from(await r.arrayBuffer()));process.exit(0);}catch(e){console.error('Xray attempt',i,e.message);if(i===2)process.exit(1);}}})()" && \
    python3 -c "import zipfile; z=zipfile.ZipFile('/tmp/xray.zip'); z.extract('xray','/usr/local/bin'); z.close()" && \
    chmod +x /usr/local/bin/xray && \
    rm -f /tmp/xray.zip && \
    xray version

ENV CHROME_PATH=/usr/bin/chromium

# Create persistent directories
RUN mkdir -p /app/data /app/uploads /app/uploads/renders /app/uploads/glb

COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
