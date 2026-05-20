# Mayor-MD Service 👑

A multi-tenant WhatsApp bot service. Host one instance, let many users connect their WhatsApp via a web UI. Each user gets their own Mayor-MD bot running on your server.

## Architecture

- **One Node.js process** hosts everything: public site, admin panel, and all user bots
- **SQLite database** stores users and encoded auth sessions
- **Express** serves the green-themed pairing site + admin dashboard
- **Baileys** powers all WhatsApp connections

## What users get

- Visit your site → enter WhatsApp number → pair via code or QR → done
- Their bot runs on your server with Mayor-MD branding
- They use it from WhatsApp itself (type `.help`)
- They can come back to disconnect anytime

## What you get (admin)

- `/admin` dashboard with stats, user list, ban/kick controls
- Toggle signups on/off (in case of capacity issues)
- Live memory, uptime, and per-user message counts
- Master-owner privileges in every user's bot

## Quick start

See **DEPLOY-ORACLE.md** for the full Oracle Cloud free tier deployment (recommended).

For local testing:
```bash
npm install
cp .env.example .env  # then edit it
npm start
```

Visit `http://localhost:3000` to test.

## Project structure

```
mayor-md-service/
├── server.js              # Express app, public + admin routes
├── config.js              # env-var-driven settings
├── ecosystem.config.js    # pm2 process config
├── package.json
├── .env.example
├── DEPLOY-ORACLE.md       # full deployment guide
├── public/                # frontend (HTML/CSS/JS)
├── assets/                # logo
├── lib/
│   ├── bot-manager.js     # multi-tenant bot lifecycle
│   ├── db.js              # SQLite layer
│   ├── handler.js         # WhatsApp message handler
│   ├── session-string.js  # auth pack/unpack
│   ├── viewonce.js        # view-once unlocker
│   └── chatbot.js         # AI chatbot integration
└── commands/              # all bot commands (same code for every user)
    ├── help.js group.js tiktok.js viewonce.js chatbot.js welcome.js
```

## Updating

Push changes to GitHub, then on your server:
```bash
cd ~/mayor-md-service
git pull
npm install
pm2 restart mayor-md
```

Sessions are preserved across restarts.

## Notes

- This service has access to users' WhatsApp accounts. Be responsible.
- WhatsApp may ban bots aggressively. Set expectations with your users.
- Display a clear disclaimer on the landing page (already present).
- Encrypt database backups; never commit `data/` to Git.
