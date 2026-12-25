/**
 * Attendance Workspace — Google Apps Script Backend (v2)
 * Features:
 *  - Google Identity Services ID Token verification
 *  - Users_Access sheet RBAC + Admin Panel (admin11008@gmail.com)
 *  - Management Invite Codes & Links (stored in "Management_Codes" tab of Users_Access sheet)
 *  - Auto-join via code/link for new users
 *  - Merged Column A (Branch Church) forward-fill
 */

const MAIN_FOLDER_ID = "19HErra5VgVD-3zJl7rqFjW5aQ_268ikO";
const ACCESS_SHEET_ID = "1m4S18FgK4ilXaAZ9vS-Plyp6HhqdFftn1rVJtc9OOP0";
const GOOGLE_CLIENT_ID = "614682951150-4n0i6j11cak6fc9pnmc55uaib0krl64r.apps.googleusercontent.com";
const ADMIN_EMAILS = ["admin11008@gmail.com"];

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function isAdminEmail(email) {
  return ADMIN_EMAILS.indexOf(String(email || "").trim().toLowerCase()) !== -1;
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
  if (isAdminEmail(email)) {
    return { valid: true, isAdmin: true, allowedList: ["ALL"] };
  }
  const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
  const data = ss.getSheets()[0].getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    const rowEmail = String(data[i][0] || "").trim().toLowerCase();
    const allowed = String(data[i][1] || "").trim();
    if (rowEmail && rowEmail === email) {
      const isAll = allowed.toUpperCase() === "ALL";
      return {
        valid: true,
        isAdmin: false,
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
  return { valid: false, isAdmin: false, allowedList: [] };
}

function getOrCreateCodesSheet() {
  const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
  let sheet = ss.getSheetByName("Management_Codes");
  if (!sheet) {
    sheet = ss.insertSheet("Management_Codes");
    sheet.appendRow(["Code", "Management", "Active", "CreatedAt"]);
  }
  return sheet;
}

function listAllowedManagements(auth) {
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
  return managements;
}

function isManagementAllowed(auth, folderName) {
  if (auth.allowedList.indexOf("ALL") !== -1) return true;
  return (
    auth.allowedList.indexOf(String(folderName || "").trim().toLowerCase()) !==
    -1
  );
}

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

function upsertUserInSheet(targetEmail, allowedStr) {
  const cleanEmail = String(targetEmail || "").trim().toLowerCase();
  const cleanAllowed = String(allowedStr || "").trim();
  if (!cleanEmail || !cleanAllowed) return;

  const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
  const sheet = ss.getSheets()[0];
  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0] || "").trim().toLowerCase() === cleanEmail) {
      sheet.getRange(i + 1, 2).setValue(cleanAllowed);
      return;
    }
  }
  sheet.appendRow([cleanEmail, cleanAllowed]);
}

function addManagementToUser(targetEmail, mgmtName) {
  const cleanEmail = String(targetEmail || "").trim().toLowerCase();
  const cleanMgmt = String(mgmtName || "").trim();
  const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
  const sheet = ss.getSheets()[0];
  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0] || "").trim().toLowerCase() === cleanEmail) {
      const existing = String(data[i][1] || "").trim();
      if (existing.toUpperCase() === "ALL" || cleanMgmt.toUpperCase() === "ALL") {
        sheet.getRange(i + 1, 2).setValue("ALL");
        return;
      }
      const list = existing
        .split(",")
        .map(function (s) {
          return s.trim();
        })
        .filter(Boolean);
      const exists = list.some(function (s) {
        return s.toLowerCase() === cleanMgmt.toLowerCase();
      });
      if (!exists) list.push(cleanMgmt);
      sheet.getRange(i + 1, 2).setValue(list.join(", "));
      return;
    }
  }
  sheet.appendRow([cleanEmail, cleanMgmt]);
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

    // Action: Join via Management Invite Code (allowed even before user is in Users_Access)
    if (action === "joinByCode") {
      const joinCode = String(body.code || "").trim().toUpperCase();
      if (!joinCode) {
        return jsonResponse({ error: "Please enter a valid join code." });
      }
      const codesSheet = getOrCreateCodesSheet();
      const rows = codesSheet.getDataRange().getValues();
      let matchedMgmt = "";

      for (let i = 1; i < rows.length; i++) {
        const rowCode = String(rows[i][0] || "").trim().toUpperCase();
        const rowMgmt = String(rows[i][1] || "").trim();
        const rowActive = String(rows[i][2] || "TRUE").trim().toUpperCase();
        if (rowCode === joinCode && rowActive !== "FALSE") {
          matchedMgmt = rowMgmt;
          break;
        }
      }

      if (!matchedMgmt) {
        return jsonResponse({ error: "Invalid or inactive join code." });
      }

      addManagementToUser(email, matchedMgmt);
      const newAuth = getUserAccess(email);
      return jsonResponse({
        status: "ok",
        email: email,
        isAdmin: newAuth.isAdmin,
        joinedManagement: matchedMgmt,
        managements: listAllowedManagements(newAuth),
      });
    }

    // Check Users_Access sheet
    const auth = getUserAccess(email);
    if (!auth.valid) {
      return jsonResponse({
        error: "Access denied for " + email,
        code: "ACCESS_DENIED",
        email: email,
      });
    }

    // Action 1: Login + List Allowed Management Subfolders
    if (action === "login" || action === "listManagements") {
      return jsonResponse({
        status: "ok",
        email: email,
        isAdmin: auth.isAdmin,
        managements: listAllowedManagements(auth),
      });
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

    // Action 3: Get Monthly Tabs Data for Selected Year Sheet (with merged Column A forward-fill)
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

    // ============ ADMIN-ONLY ACTIONS ============
    if (action && action.indexOf("admin") === 0) {
      if (!auth.isAdmin) {
        return jsonResponse({ error: "Admin privileges required", code: "FORBIDDEN" });
      }

      if (action === "adminListUsers") {
        const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
        const data = ss.getSheets()[0].getDataRange().getValues();
        const users = [];
        for (let i = 1; i < data.length; i++) {
          const uEmail = String(data[i][0] || "").trim();
          const uAllowed = String(data[i][1] || "").trim();
          if (uEmail) {
            users.push({ email: uEmail, allowedManagements: uAllowed });
          }
        }
        return jsonResponse({ users: users });
      }

      if (action === "adminUpsertUser") {
        upsertUserInSheet(body.targetEmail, body.allowedManagements);
        return jsonResponse({ status: "ok" });
      }

      if (action === "adminDeleteUser") {
        const target = String(body.targetEmail || "").trim().toLowerCase();
        if (isAdminEmail(target)) {
          return jsonResponse({ error: "Cannot delete primary admin account." });
        }
        const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
        const sheet = ss.getSheets()[0];
        const data = sheet.getDataRange().getValues();
        for (let i = data.length - 1; i >= 1; i--) {
          if (String(data[i][0] || "").trim().toLowerCase() === target) {
            sheet.deleteRow(i + 1);
          }
        }
        return jsonResponse({ status: "ok" });
      }

      if (action === "adminListCodes") {
        const codesSheet = getOrCreateCodesSheet();
        const data = codesSheet.getDataRange().getValues();
        const codes = [];
        for (let i = 1; i < data.length; i++) {
          const c = String(data[i][0] || "").trim();
          if (c) {
            codes.push({
              code: c,
              management: String(data[i][1] || "").trim(),
              active: String(data[i][2] || "TRUE").trim().toUpperCase() !== "FALSE",
              createdAt: data[i][3] ? String(data[i][3]) : "",
            });
          }
        }
        return jsonResponse({ codes: codes });
      }

      if (action === "adminCreateCode") {
        const mgmt = String(body.management || "ALL").trim();
        const customCode = String(body.code || "").trim().toUpperCase();
        const prefix = mgmt
          .replace(/[^a-zA-Z0-9]/g, "")
          .slice(0, 3)
          .toUpperCase() || "ATT";
        const rand = String(Math.floor(1000 + Math.random() * 9000));
        const finalCode = customCode || prefix + "-" + rand;

        const codesSheet = getOrCreateCodesSheet();
        codesSheet.appendRow([finalCode, mgmt, "TRUE", new Date().toISOString()]);
        return jsonResponse({ status: "ok", code: finalCode, management: mgmt });
      }

      if (action === "adminDeleteCode") {
        const targetCode = String(body.code || "").trim().toUpperCase();
        const codesSheet = getOrCreateCodesSheet();
        const data = codesSheet.getDataRange().getValues();
        for (let i = data.length - 1; i >= 1; i--) {
          if (String(data[i][0] || "").trim().toUpperCase() === targetCode) {
            codesSheet.deleteRow(i + 1);
          }
        }
        return jsonResponse({ status: "ok" });
      }
    }

    return jsonResponse({ error: "Unknown action: " + action });
  } catch (err) {
    return jsonResponse({ error: "Server error: " + err.message });
  }
}
