# Deploying FreshTrack AI

FreshTrack AI can be published directly from Google AI Studio or hosted permanently on any static web host (Vercel, Netlify, or GitHub Pages). When hosted statically without the Node/Express server, the app automatically switches to standalone browser persistence (`localStorage` with an automatic in-memory fallback for restricted/incognito sessions) with all **16 starter groceries** and **65 recipes** bundled directly into the client build.

---

## Option 1: Publish via Google AI Studio (Fastest Permanent Link)

1. Click the **Publish** button in the top-right bar of Google AI Studio (or the **Publish app** button shown in chat).
2. Complete the Cloud Run publish wizard (`npm run build` + `npm start` runs the full-stack app).
3. Copy your public `.run.app` link — visitors can open it in any browser or laptop without needing an active AI Studio editing session.

---

## Option 2: Deploy to Vercel (Free Permanent URL)

`vercel.json` is pre-configured (`npm run build` -> `dist/`).

### Via Vercel CLI
```bash
npm install
npm run build
npx vercel --prod
```

### Via Git Integration
1. Push this project to GitHub/GitLab/Bitbucket.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Leave the defaults (Build Command: `npm run build`, Output Directory: `dist`) and click **Deploy**.

---

## Option 3: Deploy to Netlify (Drag-and-Drop or Git)

`netlify.toml` is pre-configured (`npm run build` -> `dist/`).

### Drag & Drop (No Git Required)
1. Run `npm install && npm run build` locally to generate the `dist/` folder.
2. Open [app.netlify.com/drop](https://app.netlify.com/drop) and drag the `dist/` folder onto the page to get an instant permanent URL.

### Via Netlify CLI
```bash
npm install
npm run build
npx netlify deploy --prod --dir=dist
```

---

## Option 4: Deploy to GitHub Pages

`.github/workflows/deploy-pages.yml` and relative Vite asset paths (`base: './'`) are pre-configured so the app works even under a repository subpath (such as `https://<username>.github.io/<repo>/`).

1. Push the repository to GitHub on the `main` branch.
2. Open **Settings -> Pages** in your GitHub repository and set **Source** to **GitHub Actions**.
3. Trigger the **Deploy FreshTrack AI to GitHub Pages** workflow (or push a commit to `main`).
4. Open the generated `github.io` URL once the workflow finishes.
