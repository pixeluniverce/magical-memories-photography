# First admin setup

There is no public admin registration. The first admin is created once with the `SETUP_TOKEN`.

1. Generate a token (`openssl rand -hex 24`), save it in Vercel as `SETUP_TOKEN`, deploy.
2. Open `https://<your-app>/setup`.
3. Paste the setup token, enter your name, email and a password of at least 10 characters, and click “Create admin account”. You are signed in.
4. The bootstrap form refuses to work once any admin exists. You may now replace `SETUP_TOKEN` with a new random value (keep it at least 16 characters, as the setup checks expect it).
5. Sign in later at `/admin/login`.

Forgotten password: in the Neon SQL editor, delete the admin row (`DELETE FROM "Admin" WHERE email = 'you@example.com';`), then repeat steps 2–3 with the setup token. Events and photos are not affected.
