# EMPMONITOR — FREE PUBLIC DEMO DEPLOYMENT GUIDE
## Zero-Cost Production Demo on Render & MongoDB Atlas (No Credit Card Required)

**System:** EmpMonitor Smart Workforce Management System  
**Role:** Senior DevOps & Full-Stack Deployment Specialist  
**Target Infrastructure:**
- **Code Repository:** GitHub (Private Repository)
- **Database:** MongoDB Atlas M0 Free Cluster (512 MB Storage, Shared RAM, No Credit Card)
- **Backend API:** Render Web Service (Free Tier, 512 MB RAM, 0.1 CPU, No Credit Card)
- **Frontend App:** Render Static Site (Global CDN, Instant SPA Routing, No Credit Card)

---

## 1. CRITICAL SAFETY & DATA ISOLATION PRINCIPLES

> [!CAUTION]
> **ABSOLUTE PRODUCTION DATA PROTECTION RULES:**
> 1. **Never point the public demo to your local production database `emp-monitor`.**
> 2. **Never commit or upload `.env` files, passwords, JWT secrets, or connection strings to GitHub.**
> 3. **Never copy or import the 5.26M historical Gryzzly records into the public demo.**
> 4. The demo database uses a dedicated, sanitized, fictional dataset (~150 records, < 100 KB) created specifically for public evaluation.

---

## 2. REPOSITORY & GITHUB PREPARATION

### Step 1: Pre-Upload Safety Audit
The repository includes comprehensive `.gitignore` rules in the root, `server/`, and `client/` directories.
These guarantee that:
- `.env` files are completely ignored.
- The 305 MB production backups in `database/backups/` are ignored.
- The 1.8 GB raw Gryzzly dataset in `database/28114247/` is ignored.
- All `node_modules/` and build directories are ignored.

### Step 2: Remove Nested `client/.git`
When Create React App was initially initialized, it placed a nested `.git` folder inside `client/`. To prevent Git from treating `client` as a submodule, remove that nested directory:
```bash
# Remove nested git folder inside client
rm -rf client/.git
```

### Step 3: Initialize Root Git Repository & Verify
```bash
# Initialize git at the root of the project
git init

# Check git status (CONFIRM that .env and database/backups are NOT listed)
git status

# Stage clean files
git add .

# Verify staged files (Ensure NO .env files are in the list)
git status

# Commit
git commit -m "feat: prepare EmpMonitor for free demo deployment"
```

### Step 4: Create a Private GitHub Repository
1. Go to [GitHub New Repository](https://github.com/new).
2. Repository name: `employee-monitoring-system` (or `empmonitor`).
3. **Visibility:** Select **Private**.
4. Leave "Add a README", ".gitignore", and "license" unchecked (we already have them).
5. Click **Create repository**.

### Step 5: Push to GitHub
```bash
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPOSITORY_NAME.git
git branch -M main
git push -u origin main
```

---

## 3. MONGODB ATLAS M0 FREE TIER SETUP

MongoDB Atlas provides a permanently free M0 Sandbox cluster (512 MB storage) that does not require a credit card.

### Step 1: Create Free Cluster
1. Sign in or create a free account at [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas).
2. Click **Create Deployment** $\rightarrow$ Select **M0 Free**.
3. Choose a cloud provider and region closest to your users (e.g., AWS / Oregon `us-west-2` or Frankfurt `eu-central-1`).
4. Click **Create Deployment**.

### Step 2: Configure Database User Credentials
1. In the Security Quickstart, choose **Username and Password**.
2. Username: `empmonitor_demo_user`
3. Password: Click **Autogenerate Secure Password** and copy it safely.
4. Click **Create Database User**.

### Step 3: Configure Network IP Access
1. Under "Where would you like to connect from?", select **Cloud Environment**.
2. Add IP: `0.0.0.0/0` (Description: `Allow Render Web Services`).
3. Click **Add Entry** $\rightarrow$ Click **Finish and Close**.

### Step 4: Obtain Connection String
1. On the Atlas Cluster Overview, click **Connect** $\rightarrow$ **Drivers** (Node.js).
2. Copy the connection string format:
   ```
   mongodb+srv://empmonitor_demo_user:<password>@cluster0.xxxxx.mongodb.net/emp-monitor-demo?retryWrites=true&w=majority&appName=Cluster0
   ```
3. Replace `<password>` with your generated database password. Notice the database name is set to `emp-monitor-demo`.

### Step 5: Seed the Sanitized Demo Database
From your local terminal, run the dedicated demo seeder with explicit confirmation and your chosen strong admin password:
```bash
CONFIRM_DEMO_SEED=true \
DEMO_ADMIN_PASSWORD="YourStrongDemoAdminPassword!" \
DEMO_MONGO_URI="mongodb+srv://empmonitor_demo_user:YOUR_PASSWORD@cluster0.xxxxx.mongodb.net/emp-monitor-demo?retryWrites=true&w=majority" \
node scripts/seed_demo_database.js
```
*Note: If `DEMO_ADMIN_PASSWORD` is omitted, the seeder automatically generates a cryptographically random 16-character password and outputs it to your terminal once.*
*Safety Guarantee: The seeder strictly enforces `emp-monitor-demo` as the target database name and will abort immediately if pointed at production or any other database.*

---

## 4. RENDER DEPLOYMENT SETUP (ZERO CREDIT CARD)

Render provides free hosting for both Web Services and Static Sites without requesting credit card details.

### Method A: One-Click Blueprint Deployment (`render.yaml`) — Recommended
Because this repository contains a validated `render.yaml` specification:

1. Sign in to [Render](https://render.com) using your GitHub account.
2. In the top navigation, click **New +** $\rightarrow$ Select **Blueprint**.
3. Connect your private GitHub repository (`employee-monitoring-system`).
4. Render will read `render.yaml` and display the two planned services:
   - `empmonitor-api` (Web Service)
   - `empmonitor-web` (Static Site)
5. Fill in the requested environment variables:
   - `MONGO_URI`: Paste your MongoDB Atlas demo connection string.
   - `CLIENT_URL`: `https://empmonitor-web.onrender.com` (or your static site name).
   - `REACT_APP_API_URL`: `https://empmonitor-api.onrender.com/api`.
6. Click **Apply**. Render will automatically provision and deploy both services!

---

### Method B: Manual Step-by-Step Dashboard Setup

If you prefer configuring services individually through the Render Web UI:

#### Service 1: Backend Web Service (`empmonitor-api`)
1. Click **New +** $\rightarrow$ **Web Service**.
2. Select your repository $\rightarrow$ Click **Connect**.
3. Configure settings:
   - **Name:** `empmonitor-api`
   - **Region:** Same region as your MongoDB Atlas cluster (e.g., Oregon / US West).
   - **Root Directory:** `server`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
4. Expand **Environment Variables** and add:
   - `NODE_ENV`: `production`
   - `PORT`: `10000`
   - `MONGO_URI`: `mongodb+srv://empmonitor_demo_user:PASSWORD@cluster0.xxxxx.mongodb.net/emp-monitor-demo?retryWrites=true&w=majority`
   - `JWT_SECRET`: Click "Generate" (or enter a random 32+ character string).
   - `CLIENT_URL`: `https://empmonitor-web.onrender.com` (leave as placeholder until static site is named).
   - `MONGO_MAX_POOL_SIZE`: `10`
   - `MONGO_MIN_POOL_SIZE`: `2`
5. Click **Create Web Service**.
6. Once deployed, note your service URL (e.g., `https://empmonitor-api.onrender.com`).
   - Test it by visiting: `https://empmonitor-api.onrender.com/api/health`
   - It should return `{"status": "OK", "version": "2.0.0"}`.

---

#### Service 2: Frontend Static Site (`empmonitor-web`)
1. Click **New +** $\rightarrow$ **Static Site**.
2. Select your repository $\rightarrow$ Click **Connect**.
3. Configure settings:
   - **Name:** `empmonitor-web`
   - **Root Directory:** `client`
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `build`
4. Expand **Environment Variables** and add:
   - `REACT_APP_API_URL`: `https://empmonitor-api.onrender.com/api` *(Your backend URL with `/api` suffix)*
5. Configure **Redirects/Rewrites**:
   - In the left sidebar of the static site, click **Redirects/Rewrites**.
   - Add rule:
     - **Type:** `Rewrite`
     - **Source:** `/*`
     - **Destination:** `/index.html`
   - *This ensures React Router client-side routing works on browser refresh without 404 errors.*
6. Click **Create Static Site**.

---

## 5. RENDER FREE-TIER OPERATIONAL CHARACTERISTICS

| Characteristic | Detail / Behavior | Best Practice / Solution |
| :--- | :--- | :--- |
| **Inactivity Spin-Down** | Free web services automatically sleep after **15 minutes** of no incoming HTTP traffic. | When opening the demo after inactivity, the first page load takes **30–50 seconds** (cold start) while the container boots. Subsequent requests are instant. |
| **Static Site CDN** | Static Sites **never sleep** and are served immediately via Render's global CDN. | The frontend UI renders immediately; any delayed response is purely the backend spinning up. |
| **Memory Limit** | 512 MB RAM limit on backend web service. | Connection pool is configured to `minPoolSize: 2`, `maxPoolSize: 10`. Lean RSS footprint is ~22 MB. |
| **No Credit Card** | Render and MongoDB Atlas free tiers require **no payment method**. | Zero risk of accidental billing. |

---

## 6. PUBLIC DEMO CREDENTIALS

The demo database seed script configures verified, isolated demo accounts:

| Role | Demo Email | Demo Password | Quick Email Pre-Fill |
| :--- | :--- | :--- | :---: |
| **System Administrator** | `admin@company.com` | Your configured `DEMO_ADMIN_PASSWORD` (or generated token) | ✅ Click "Pre-fill Administrator Email" on Login Page |
| **Department Manager** | `sarah@company.com` | Unique generated staff password | Manual Login |
| **Staff Member** | `john@company.com` | Unique generated staff password | Manual Login |

*Note: For strict security, zero passwords exist in client bundles, source code, or GitHub. The "Pre-fill Administrator Email" button on the login screen sets the administrator email address and focuses the password field for manual entry.*

---

## 7. VERIFICATION CHECKLIST BEFORE GO-LIVE

- [ ] `.gitignore` checked: `.env` and `database/backups/` are strictly excluded.
- [ ] Nested `client/.git` removed before root `git init`.
- [ ] MongoDB Atlas cluster created on M0 free tier with `0.0.0.0/0` IP access.
- [ ] `scripts/seed_demo_database.js` executed against Atlas URI with 100% success.
- [ ] Render backend Web Service created with `server` root directory.
- [ ] Render frontend Static Site created with `client` root directory and `/* -> /index.html` rewrite.
- [ ] `GET https://empmonitor-api.onrender.com/api/health` returns `HTTP 200 OK`.
- [ ] Demo login tested using the "Quick Fill Admin" button.
- [ ] Attendance, Tasks, Leaves, and Analytics dashboards verified on live demo.
