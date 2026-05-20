# Deploying Mayor-MD Service to Oracle Cloud (FREE forever)

This guide will get your full Mayor-MD service running 24/7 on Oracle Cloud's Always Free tier — **a 24 GB RAM ARM server, free forever, no expiration**.

⏱ Time required: ~30-45 minutes (first time)

---

## What you'll need

- A credit/debit card (for verification only — Oracle won't charge you on Free tier)
- A phone number for verification
- Your GitHub repo with Mayor-MD code
- A way to SSH into Linux (Mac Terminal works)

---

## STEP 1 — Create an Oracle Cloud account

1. Go to **[oracle.com/cloud/free](https://www.oracle.com/cloud/free/)**
2. Click **Start for free**
3. Fill the form. **Important fields:**
   - **Home region:** pick the one CLOSEST to you (you can never change this!). For West Africa, choose Frankfurt or London. For US, choose Ashburn or San Jose.
   - Verify your phone (SMS code)
   - Verify your card (a $0 hold may appear, will reverse)
4. Wait ~5 minutes for the account to provision

---

## STEP 2 — Create an Always Free ARM server

1. Sign in to **[cloud.oracle.com](https://cloud.oracle.com)**
2. Top-left menu **☰ → Compute → Instances**
3. Click **Create instance**
4. Fill in:
   - **Name:** `mayor-md-server`
   - **Image:** click **Edit** → select **Ubuntu** → **Canonical Ubuntu 22.04** (or latest)
   - **Shape:** click **Edit** → choose **Ampere (Always Free Eligible)** → select **VM.Standard.A1.Flex**
   - Set **OCPU = 4** and **Memory = 24 GB** (max free tier)

5. **Networking:**
   - Leave VCN at default (will auto-create)
   - **Public IPv4 address:** select **Assign a public IPv4 address**

6. **SSH keys:**
   - Select **Generate a key pair for me**
   - Click **Save Private Key** (downloads `ssh-key-xxx.key`) — **don't lose this!**
   - Click **Save Public Key**

7. Click **Create**

⏳ Wait ~2 minutes. When the instance shows **🟢 Running**, copy the **Public IP Address**.

> 💡 If you get "Out of capacity" → try a different availability domain (AD1/AD2/AD3 toggle on the create page), or try again in a few hours. ARM is in high demand.

---

## STEP 3 — Open the firewall ports

By default Oracle blocks ALL ports. We need to open ports 80, 443, and 3000.

1. Click your instance → scroll to **Primary VNIC** → click the **Subnet** link
2. Click the **Default Security List**
3. Click **Add Ingress Rules**
4. Add this rule:
   - **Source CIDR:** `0.0.0.0/0`
   - **IP Protocol:** TCP
   - **Destination Port Range:** `80,443,3000`
   - Click **Add Ingress Rules**

---

## STEP 4 — SSH into the server (from your Mac)

Open **Terminal** on your Mac:

```bash
# Move the SSH key to a safe place
mkdir -p ~/.ssh
mv ~/Downloads/ssh-key-*.key ~/.ssh/oracle-key.pem
chmod 600 ~/.ssh/oracle-key.pem

# SSH in (replace YOUR_PUBLIC_IP with the IP from Step 2)
ssh -i ~/.ssh/oracle-key.pem ubuntu@YOUR_PUBLIC_IP
```

When asked "Are you sure?" type **yes**.

You should now see a prompt like `ubuntu@mayor-md-server:~$`. **You're inside the server.** 🎉

---

## STEP 5 — Install Node.js, pm2, and prep the server

Paste these commands **one block at a time**:

```bash
# Update everything
sudo apt update && sudo apt upgrade -y

# Install Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git build-essential

# Verify
node -v   # should print v20.x
npm -v
```

```bash
# Install pm2 (keeps the bot running 24/7)
sudo npm install -g pm2

# Open Linux's own firewall for our ports
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 3000 -j ACCEPT
sudo netfilter-persistent save 2>/dev/null || sudo apt install -y iptables-persistent
```

---

## STEP 6 — Clone your repo and install

```bash
# Clone from GitHub (replace with your repo URL)
git clone https://github.com/YOUR_USERNAME/mayor-md-service.git
cd mayor-md-service

# Install dependencies
npm install

# Create the .env file
cp .env.example .env
nano .env
```

In the nano editor, edit these values:
- `MASTER_OWNER` → your WhatsApp number
- `ADMIN_USER` → your admin login
- `ADMIN_PASS` → a strong password
- `SESSION_SECRET` → mash random keys (32+ characters)
- `PUBLIC_URL` → leave blank for now, we'll update later

Save: **Ctrl+O → Enter → Ctrl+X**

---

## STEP 7 — Start the service

```bash
# Start with pm2, load .env automatically
export $(cat .env | xargs) && pm2 start ecosystem.config.js

# Save pm2 state so it restarts on reboot
pm2 save
pm2 startup
# Copy/paste the command pm2 outputs and run it
```

Check it's running:
```bash
pm2 status
pm2 logs mayor-md --lines 50
```

You should see:
```
👑 Mayor-MD Service running on :3000
```

---

## STEP 8 — Test from your browser

In your browser, visit:
```
http://YOUR_PUBLIC_IP:3000
```

You should see the Mayor-MD landing page! 🎉

Try the admin panel:
```
http://YOUR_PUBLIC_IP:3000/admin
```

Log in with the `ADMIN_USER` / `ADMIN_PASS` from your `.env`.

---

## STEP 9 — (Optional) Add a domain name

Right now your service runs on a raw IP. If you want a nice URL like `mayormd.com`:

1. Buy a domain (Namecheap, Cloudflare, Porkbun — ~$10/year)
2. In your domain registrar, add an **A record**: `@` → your Oracle IP
3. Wait 5-30 min for DNS to propagate

For HTTPS (recommended), install Nginx + Certbot:
```bash
sudo apt install -y nginx certbot python3-certbot-nginx

# Create Nginx config
sudo nano /etc/nginx/sites-available/mayor-md
```

Paste (replace `mayormd.com` with your domain):
```nginx
server {
    listen 80;
    server_name mayormd.com www.mayormd.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Save and enable:
```bash
sudo ln -s /etc/nginx/sites-available/mayor-md /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx

# Get a free HTTPS certificate
sudo certbot --nginx -d mayormd.com -d www.mayormd.com
```

Done — your service is now at `https://mayormd.com` 🔒

Update `PUBLIC_URL` in `.env` to your full domain, then `pm2 restart mayor-md`.

---

## DAILY OPERATIONS

### Watch live logs
```bash
pm2 logs mayor-md
```

### Restart after code changes
```bash
cd ~/mayor-md-service
git pull
npm install
pm2 restart mayor-md
```

### Check stats
```bash
pm2 monit
```

### Access from anywhere
```bash
ssh -i ~/.ssh/oracle-key.pem ubuntu@YOUR_PUBLIC_IP
```

---

## TROUBLESHOOTING

**Browser shows "Site can't be reached"**
- Check Step 3 (Oracle security list) AND Step 5 (iptables) — both firewalls must allow the port

**`pm2 logs` shows crashes**
- Check `.env` — most issues are missing variables
- Make sure `MASTER_OWNER`, `ADMIN_PASS`, `SESSION_SECRET` are all set

**"Out of capacity" when creating ARM instance**
- Oracle's ARM is heavily used. Try different availability domain, or try again every few hours
- Fallback: use **AMD micro shape** (only 1 GB RAM, holds ~10 bots, but always available)

**Server is slow / out of memory**
- Lower `MAX_BOTS` in `.env`
- Run `pm2 monit` to see live memory
- Restart: `pm2 restart mayor-md`

**Bot logs show "Connection closed" repeatedly**
- A user's session may have been ended by WhatsApp
- In admin panel, kick + delete that user

**"Database is locked"**
- Heavy concurrent access. Restart: `pm2 restart mayor-md`

**Lost SSH key**
- You'll have to recreate the instance. Backup your `data/` folder regularly:
  ```bash
  tar -czf backup.tar.gz data/
  ```

---

## SECURITY HARDENING (do these soon!)

1. **Change SSH port** away from 22 (reduces bot scanning)
2. **Disable password login** (key only)
3. **Set up `fail2ban`**:
   ```bash
   sudo apt install -y fail2ban
   sudo systemctl enable fail2ban
   ```
4. **Strong admin password** (use a password manager)
5. **Rotate SESSION_SECRET** periodically (and `pm2 restart`)
6. **Backups**:
   ```bash
   # Cron job — backup data/ daily to your home folder
   echo "0 3 * * * tar -czf ~/backups/data-\$(date +\%F).tar.gz ~/mayor-md-service/data/" | crontab -
   ```

---

## CAPACITY GUIDELINES

| Users | RAM used | Recommended limit |
|-------|----------|-------------------|
| 10 | ~600 MB | Easy |
| 50 | ~3 GB | Good |
| 100 | ~6 GB | Fine on 24 GB |
| 300+ | ~18 GB | Pushing it — monitor |

You can comfortably run **200-300 bots** on the free ARM server.

---

## You're done! 🎉

Share your site URL. Tell people to:
1. Visit your URL
2. Enter their WhatsApp number
3. Type the pairing code on their phone
4. They're connected — `.help` in WhatsApp to start

Welcome to running a public bot service. Good luck, Mayor.
