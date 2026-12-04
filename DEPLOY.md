# Deploying PeerUp to cPanel

The site is a React app (built with Vite) plus one small PHP script that sends
the form emails through cPanel's own mail system. No mailbox password is needed.

## 1. One-time setup on your computer

Create a file called `.env` in the project folder (it is ignored by git):

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

Both values are in Supabase → Project Settings → API. Without them, login,
the admin panel and saving mentor applications will not work on the live site.

## 2. Build

```
npm install
npm run build
```

This creates the `dist/` folder. Everything inside it gets uploaded.

## 3. One-time setup in cPanel

1. **Domain** – make sure your domain points to this hosting.
2. **SSL** – cPanel → *SSL/TLS Status* → run AutoSSL so `https://` works.
   (The site redirects everything to https.)
3. **Mailboxes** – cPanel → *Email Accounts*:
   - create the sender, e.g. `noreply@peerup.mk`
   - create (or forward) the team inbox, e.g. `contact@peerup.mk`
4. **Deliverability** – cPanel → *Email Deliverability* → click *Repair* / enable
   SPF and DKIM for the domain. Without this, emails land in spam.

## 4. Upload

1. cPanel → *File Manager* → open `public_html`.
2. Turn on *Settings → Show Hidden Files* (so you see `.htaccess`).
3. Upload **the contents** of `dist/` (not the `dist` folder itself):
   `index.html`, `.htaccess`, `assets/`, `api/`, `favicon.svg`, `logo.svg`.
   Easiest: zip the contents of `dist/`, upload the zip, then *Extract*.

## 5. Mail settings

Edit `public_html/api/mail-config.php` in File Manager:

- `from_email` – the sender mailbox you created
- `team_email` – where contact messages, bookings and applications should go
- `allowed_origins` – your real domain(s), e.g. `https://peerup.mk` and `https://www.peerup.mk`

## 6. Test

- Open the site, send a message from the Contact page → it should arrive in the team inbox.
- Make a test booking with your own email → team gets the booking, you get a confirmation.
- Submit a test mentor application → team gets it, applicant gets a confirmation.

If a form says it could not send: check cPanel → *Track Delivery* for the
email, and check that `allowed_origins` contains the exact address in the browser
bar (with or without `www`).

## Updating the site later

Run `npm run build` again and re-upload the contents of `dist/`.
**Don't overwrite `api/mail-config.php`** if you already edited it on the server
(or update the copy in `public/api/mail-config.php` first so they match).
