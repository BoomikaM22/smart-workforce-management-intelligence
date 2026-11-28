# EMPMONITOR — HTTPS & DOMAIN TLS READINESS GUIDE
## Transport Layer Security, Certificate Lifecycle & Secure WebSockets

**Project:** Smart Workforce Management System (EmpMonitor)  
**Classification:** Enterprise Security Standards  
**Date:** November 18, 2026  

---

> [!CRITICAL]
> **HTTPS VERIFICATION DISCLAIMER:**
> Production HTTPS requires a genuine, registered Fully Qualified Domain Name (FQDN) pointed via public DNS to your production server's IP address. 
> 
> In accordance with Phase 10 deployment rules:
> - **Do not invent fictitious domain names.**
> - **Do not disable SSL/TLS certificate verification.**
> - **Do not claim HTTPS is active until an actual valid certificate and live HTTPS endpoint have been confirmed.**

---

## 1. DOMAIN CONFIGURATION & DNS PREPARATION

Before issuing a TLS certificate, configure authoritative DNS records with your registrar:

| Record Type | Host | Target / Value | Purpose |
| :--- | :--- | :--- | :--- |
| **A** | `empmonitor` (or `@`) | `203.0.113.10` (Your Static Public IPv4) | Routes web traffic to production server. |
| **AAAA** | `empmonitor` (or `@`) | `2001:db8::10` (Your IPv6 if applicable) | Modern IPv6 routing. |
| **CAA** | `@` | `0 issue "letsencrypt.org"` | Restricts certificate issuance authority. |

Verify DNS propagation before requesting certificates:
```bash
dig +short empmonitor.yourdomain.com
```

---

## 2. AUTOMATED TLS CERTIFICATE ISSUANCE (CERTBOT & LET'S ENCRYPT)

Let's Encrypt provides automated, domain-validated X.509 certificates free of charge.

### Step 1: Install Certbot & Nginx Plugin
```bash
sudo apt update
sudo apt install -y certbot python3-certbot-nginx
```

### Step 2: Request Production Certificate
Ensure Nginx is running and ports 80 and 443 are open on the firewall:

```bash
# Allow HTTP/HTTPS through UFW firewall:
sudo ufw allow 'Nginx Full'

# Obtain and automatically install certificate into Nginx:
sudo certbot --nginx -d empmonitor.yourdomain.com \
  --rsa-key-size 4096 \
  --agree-tos \
  --email security-alerts@yourdomain.com \
  --redirect
```

### Step 3: Automated Certificate Renewal
Certificates expire every 90 days. Certbot installs a systemd timer (`certbot.timer`) that runs twice daily.

Test renewal automation:
```bash
sudo certbot renew --dry-run
```

Verify systemd renewal timer status:
```bash
sudo systemctl status certbot.timer
```

---

## 3. ENTERPRISE PKI / CUSTOM COMMERCIAL CERTIFICATES

If your organization utilizes enterprise PKI (DigiCert, Sectigo, GlobalSign, or internal root CA):

1. Place private key: `/etc/ssl/private/empmonitor.key` (`chmod 600`)
2. Place full certificate chain: `/etc/ssl/certs/empmonitor_fullchain.crt`
3. Update paths in `deployment/nginx/empmonitor.conf`:
   ```nginx
   ssl_certificate     /etc/ssl/certs/empmonitor_fullchain.crt;
   ssl_certificate_key /etc/ssl/private/empmonitor.key;
   ```

---

## 4. HTTPS REDIRECTION & HSTS ENFORCEMENT

To protect user sessions against SSL-stripping and man-in-the-middle (MitM) attacks:

1. **Mandatory 301 Redirection:** Port 80 unconditionally issues HTTP 301 redirects to HTTPS.
2. **HTTP Strict Transport Security (HSTS):** Configured in `deployment/nginx/empmonitor.conf` and `server/server.js`:
   ```
   Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
   ```
   This instructs modern browsers to never attempt unencrypted HTTP connections for 1 year.

---

## 5. SECURE COOKIE SPECIFICATION

Where cookies are utilized (session identifiers or refresh tokens), enforce:
- `Secure`: Cookie is transmitted exclusively over encrypted HTTPS connections.
- `HttpOnly`: JavaScript cannot access cookie via `document.cookie` (mitigates XSS).
- `SameSite=Strict`: Protects against Cross-Site Request Forgery (CSRF).

---

## 6. SECURE WEBSOCKETS (WSS://)

Socket.io connects over TLS WebSocket transport (`wss://`).

In Nginx (`deployment/nginx/empmonitor.conf`):
```nginx
location /socket.io/ {
    proxy_pass http://empmonitor_backend/socket.io/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_read_timeout 7d;
}
```

In the React frontend (`client/src/`):
When connecting to `/api` or `/socket.io`, the browser automatically upgrades to `wss://` when loaded via `https://`.
