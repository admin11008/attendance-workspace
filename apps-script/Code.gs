/**
 * Attendance Workspace — Google Apps Script Backend
 * Security: Google Identity Services (ID Token verification) + Users_Access sheet RBAC
 *
 * Setup:
 * 1. Create a Google Sheet named "Users_Access" inside your Main_App_Data folder
 *    with 2 columns in Row 1: Email | Allowed_Managements
 *    Example rows:
 *      admin@gmail.com   | ALL
 *      manager@gmail.com | Management_A, Management_B
 * 2. Paste its Sheet ID into ACCESS_SHEET_ID below.
 * 3. Paste your Google Cloud OAuth Web Client ID into GOOGLE_CLIENT_ID below.
 * 4. Deploy -> New deployment (or Manage deployments -> Edit -> New version) -> Web app
 *    Execute as: Me | Who has access: Anyone
 */

const MAIN_FOLDER_ID = "19HErra5VgVD-3zJl7rqFjW5aQ_268ikO";
const ACCESS_SHEET_ID = "1m4S18FgK4ilXaAZ9vS-Plyp6HhqdFftn1rVJtc9OOP0";
const GOOGLE_CLIENT_ID = "614682951150-4n0i6j11cak6fc9pnmc55uaib0krl64r.apps.googleusercontent.com";

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * 1. Verify Google ID Token via Google tokeninfo endpoint and check audience
 */
function verifyGoogleToken(idToken) {
  if (!idToken) return null;
  try {
    const url =
      "https://oauth2.googleapis.com/tokeninfo?id_token=" +
      encodeURIComponent(idToken);
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;

    const payload = JSON.parse(res.getContentText());
    if (payload.aud !== GOOGLE_CLIENT_ID) return null;
    if (payload.email_verified && String(payload.email_verified) !== "true") {
      return null;
    }

    return payload.email ? String(payload.email).trim().toLowerCase() : null;
  } catch (err) {
    return null;
  }
}

/**
 * 2. Check Users_Access sheet for Email -> Allowed_Managements
 */
function getUserAccess(email) {
  const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
  const data = ss.getSheets()[0].getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    const rowEmail = String(data[i][0] || "").trim().toLowerCase();
    const allowed = String(data[i][1] || "").trim();
    if (rowEmail && rowEmail === email) {
      const isAll = allowed.toUpperCase() === "ALL";
      return {
        valid: true,
        allowedList: isAll
          ? ["ALL"]
          : allowed
              .split(",")
              .map(function (s) {
                return s.trim().toLowerCase();
              })
              .filter(Boolean),
      };
    }
  }
  return { valid: false, allowedList: [] };
}

function isManagementAllowed(auth, folderName) {
  if (auth.allowedList.indexOf("ALL") !== -1) return true;
  return (
    auth.allowedList.indexOf(String(folderName || "").trim().toLowerCase()) !==
    -1
  );
}

/**
 * Verify that a fileId actually resides inside an authorized Management subfolder
 */
function isFileAllowed(auth, fileId) {
  if (auth.allowedList.indexOf("ALL") !== -1) return true;
  try {
    const file = DriveApp.getFileById(fileId);
    const parents = file.getParents();
    while (parents.hasNext()) {
      const parent = parents.next();
      if (isManagementAllowed(auth, parent.getName())) {
        return true;
      }
    }
  } catch (err) {
    return false;
  }
  return false;
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ error: "Missing request body" });
    }

    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    const idToken = body.idToken;
    const folderId = body.folderId;
    const fileId = body.fileId;

    // Verify Google ID Token on every request
    const email = verifyGoogleToken(idToken);
    if (!email) {
      return jsonResponse({
        error: "Invalid or expired Google login",
        code: "TOKEN_EXPIRED",
      });
    }

    // Check Users_Access sheet
    const auth = getUserAccess(email);
    if (!auth.valid) {
      return jsonResponse({
        error: "Access denied for " + email,
        code: "ACCESS_DENIED",
      });
    }

    // Action 1: Login + List Allowed Management Subfolders
    if (action === "login" || action === "listManagements") {
      const subFolders = DriveApp.getFolderById(MAIN_FOLDER_ID).getFolders();
      const managements = [];
      while (subFolders.hasNext()) {
        const folder = subFolders.next();
        const folderName = folder.getName();
        if (isManagementAllowed(auth, folderName)) {
          managements.push({ id: folder.getId(), name: folderName });
        }
      }
      managements.sort(function (a, b) {
        return a.name.localeCompare(b.name);
      });
      return jsonResponse({ status: "ok", email: email, managements: managements });
    }

    // Action 2: List Year Sheets in Selected Management Folder
    if (action === "listYears") {
      if (!folderId) return jsonResponse({ error: "Missing folderId" });
      const folder = DriveApp.getFolderById(folderId);
      if (!isManagementAllowed(auth, folder.getName())) {
        return jsonResponse({
          error: "Access Denied to this Management",
          code: "FORBIDDEN",
        });
      }
      const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
      const years = [];
      while (files.hasNext()) {
        const file = files.next();
        years.push({ id: file.getId(), name: file.getName() });
      }
      years.sort(function (a, b) {
        return b.name.localeCompare(a.name);
      });
      return jsonResponse({ years: years });
    }

    // Action 3: Get Monthly Tabs Data for Selected Year Sheet
    if (action === "getSheetData") {
      if (!fileId) return jsonResponse({ error: "Missing fileId" });
      if (!isFileAllowed(auth, fileId)) {
        return jsonResponse({
          error: "Access Denied to this Sheet",
          code: "FORBIDDEN",
        });
      }
      const ss = SpreadsheetApp.openById(fileId);
      const result = {};
      ss.getSheets().forEach(function (sheet) {
        const data = sheet.getDataRange().getValues();
        if (data.length > 0) {
          const headers = data[0].map(function (h) {
            return String(h).trim();
          });
          var lastA1 = "";
          result[sheet.getName()] = data.slice(1).reduce(function (acc, row) {
            var hasValue = row.some(function (cell) {
              return cell !== "" && cell !== null && cell !== undefined;
            });
            if (!hasValue) return acc;

            var obj = {};
            headers.forEach(function (h, i) {
              if (!h) return;
              if (i === 0) {
                var val = String(row[0] || "").trim();
                if (val) {
                  lastA1 = val;
                  obj[h] = val;
                } else {
                  obj[h] = lastA1;
                }
              } else {
                obj[h] = row[i];
              }
            });
            acc.push(obj);
            return acc;
          }, []);
        } else {
          result[sheet.getName()] = [];
        }
      });
      return jsonResponse({ data: result });
    }

    return jsonResponse({ error: "Unknown action: " + action });
  } catch (err) {
    return jsonResponse({ error: "Server error: " + err.message });
  }
}

