# Attendance Workspace

Multi-management, multi-year attendance web app connected to a Google Apps Script backend with **Google Sign-In (ID Token verification)**, **folder-level access control**, **index-independent row matching**, and a **dynamic SVG session watermark**.

## Quick Setup (4 Steps)

### 1. Create `Users_Access` Google Sheet
Inside your `Main_App_Data` folder (`19HErra5VgVD-3zJl7rqFjW5aQ_268ikO`), create a Google Sheet named `Users_Access` with 2 columns in Row 1:

| Email | Allowed_Managements |
| --- | --- |
| `admin@gmail.com` | `ALL` |
| `manager@gmail.com` | `Management_A, Management_B` |

Copy its Sheet ID from the URL.

### 2. Create Google OAuth Client ID
1. Open [Google Cloud Console](https://console.cloud.google.com) → **APIs & Services → OAuth consent screen** (External).
2. Go to **Credentials → Create Credentials → OAuth client ID → Web application**.
3. Under **Authorized JavaScript origins**, add `http://localhost:5173` (and your production domain when deployed).
4. Copy the Client ID (`...apps.googleusercontent.com`).

### 3. Deploy Google Apps Script
1. Open [script.google.com](https://script.google.com) and paste [`apps-script/Code.gs`](apps-script/Code.gs).
   - `MAIN_FOLDER_ID` is already set to `19HErra5VgVD-3zJl7rqFjW5aQ_268ikO`.
   - Replace `ACCESS_SHEET_ID` and `GOOGLE_CLIENT_ID` with your values.
2. Click **Deploy → New deployment** (or **Manage deployments → Edit → New version**) → **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
3. Copy the Web App URL (ends with `/exec`).

### 4. Configure & Run Frontend
Copy `.env.example` to `.env` and fill in your values (or click **API Setup** directly inside the app):

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. You can also click **Preview Demo Workspace** on the login screen to explore all features immediately.
