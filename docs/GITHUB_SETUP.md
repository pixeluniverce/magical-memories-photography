# GitHub setup

1. Unzip the project. Confirm there is **no** `.env` or `.env.local` file (only `.env.example`).
2. Create an empty private repository on GitHub (no README, no .gitignore).
3. From the project folder:

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

Alternative without the command line: on the new repo page choose “uploading an existing file”, drag the **contents** of the project folder (not the zip itself), and commit. Make sure hidden files `.gitignore`, `.eslintrc.json` and `.env.example` are included.

Never commit real credentials. All secrets live only in Vercel environment variables.
