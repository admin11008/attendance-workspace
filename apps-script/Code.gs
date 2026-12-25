/**
 * Attendance Workspace — Google Apps Script Backend (v3)
 * Features:
 *  - Google Identity Services ID Token verification
 *  - Admin Approval Request workflow (Pending_Requests tab in Users_Access sheet)
 *  - Users_Access sheet RBAC + Admin Panel (admin11008@gmail.com)
 *  - Management Invite Codes & Links (Management_Codes tab)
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

function tokenCacheKey(idToken) {
  const sig = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken);
  return (
    "tok_" +
    Utilities.base64EncodeWebSafe(sig).slice(0, 32)
  );
}

/**
 * 1. Verify Google ID Token via Google tokeninfo endpoint (cached 5 min in CacheService for ultra-fast responses)
 */
function verifyGoogleToken(idToken) {
  if (!idToken) return null;
  const cache = CacheService.getScriptCache();
  const cKey = tokenCacheKey(idToken);
  const cached = cache.get(cKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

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

    if (!payload.email) return null;
    const identity = {
      email: String(payload.email).trim().toLowerCase(),
      name: String(payload.name || "").trim(),
      picture: String(payload.picture || "").trim(),
    };
    cache.put(cKey, JSON.stringify(identity), 300);
    return identity;
  } catch (err) {
    return null;
  }
}

/**
 * 2. Check Users_Access sheet for Email -> Allowed_Managements (cached 2 min in CacheService)
 */
function getUserAccess(email) {
  if (isAdminEmail(email)) {
    return { valid: true, isAdmin: true, allowedList: ["ALL"] };
  }
  const cache = CacheService.getScriptCache();
  const cKey = "acc_" + email;
  const cached = cache.get(cKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
  const data = ss.getSheets()[0].getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    const rowEmail = String(data[i][0] || "").trim().toLowerCase();
    const allowed = String(data[i][1] || "").trim();
    if (rowEmail && rowEmail === email) {
      const isAll = allowed.toUpperCase() === "ALL";
      const result = {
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
      cache.put(cKey, JSON.stringify(result), 120);
      return result;
    }
  }
  return { valid: false, isAdmin: false, allowedList: [] };
}

function invalidateAccessCache(targetEmail) {
  try {
    CacheService.getScriptCache().remove(
      "acc_" + String(targetEmail || "").trim().toLowerCase()
    );
  } catch (e) {}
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

function getOrCreateRequestsSheet() {
  const ss = SpreadsheetApp.openById(ACCESS_SHEET_ID);
  let sheet = ss.getSheetByName("Pending_Requests");
  if (!sheet) {
    sheet = ss.insertSheet("Pending_Requests");
    sheet.appendRow([
      "Email",
      "Name",
      "RequestedManagement",
      "JoinCode",
      "Status",
      "RequestedAt",
    ]);
  }
  return sheet;
}

function recordPendingRequest(email, name, requestedMgmt, joinCode) {
  const sheet = getOrCreateRequestsSheet();
  const data = sheet.getDataRange().getValues();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const nowIso = new Date().toISOString();

  for (let i = 1; i < data.length; i++) {
    const rowEmail = String(data[i][0] || "").trim().toLowerCase();
    if (rowEmail === cleanEmail) {
      const currentStatus = String(data[i][4] || "").trim().toUpperCase();
      if (currentStatus === "REJECTED" && !joinCode) {
        return { status: "REJECTED" };
      }
      if (name) sheet.getRange(i + 1, 2).setValue(name);
      if (requestedMgmt) sheet.getRange(i + 1, 3).setValue(requestedMgmt);
      if (joinCode) sheet.getRange(i + 1, 4).setValue(joinCode);
      sheet.getRange(i + 1, 5).setValue("PENDING");
      sheet.getRange(i + 1, 6).setValue(nowIso);
      return { status: "PENDING" };
    }
  }

  sheet.appendRow([
    cleanEmail,
    name || "",
    requestedMgmt || "ALL",
    joinCode || "",
    "PENDING",
    nowIso,
  ]);
  return { status: "PENDING" };
}

function updateRequestStatus(targetEmail, newStatus) {
  const sheet = getOrCreateRequestsSheet();
  const data = sheet.getDataRange().getValues();
  const cleanEmail = String(targetEmail || "").trim().toLowerCase();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0] || "").trim().toLowerCase() === cleanEmail) {
      sheet.getRange(i + 1, 5).setValue(newStatus);
    }
  }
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

function lookupJoinCode(code) {
  const joinCode = String(code || "").trim().toUpperCase();
  if (!joinCode) return null;
  const codesSheet = getOrCreateCodesSheet();
  const rows = codesSheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const rowCode = String(rows[i][0] || "").trim().toUpperCase();
    const rowMgmt = String(rows[i][1] || "").trim();
    const rowActive = String(rows[i][2] || "TRUE").trim().toUpperCase();
    if (rowCode === joinCode && rowActive !== "FALSE") {
      return { code: rowCode, management: rowMgmt };
    }
  }
  return null;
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
    const identity = verifyGoogleToken(idToken);
    if (!identity) {
      return jsonResponse({
        error: "Invalid or expired Google login",
        code: "TOKEN_EXPIRED",
      });
    }
    const email = identity.email;
    const name = identity.name;

    // Action: Request access with a Management Join Code (still requires Admin Approval!)
    if (action === "joinByCode") {
      const matched = lookupJoinCode(body.code);
      if (!matched) {
        return jsonResponse({ error: "Invalid or inactive join code." });
      }
      const authExisting = getUserAccess(email);
      if (authExisting.valid) {
        return jsonResponse({
          status: "ok",
          email: email,
          isAdmin: authExisting.isAdmin,
          managements: listAllowedManagements(authExisting),
        });
      }
      recordPendingRequest(email, name, matched.management, matched.code);
      return jsonResponse({
        status: "pending",
        code: "APPROVAL_PENDING",
        email: email,
        name: name,
        requestedManagement: matched.management,
        message:
          "Access request for " +
          matched.management +
          " sent to Admin. You will get access once approved.",
      });
    }

    // Check Users_Access sheet
    const auth = getUserAccess(email);
    if (!auth.valid) {
      // Automatically create/check Admin Approval Request when an unapproved user signs in!
      const reqInfo = recordPendingRequest(email, name, "", "");
      if (reqInfo.status === "REJECTED") {
        return jsonResponse({
          error: "Your access request was declined by the Admin.",
          code: "APPROVAL_REJECTED",
          email: email,
        });
      }
      return jsonResponse({
        status: "pending",
        code: "APPROVAL_PENDING",
        email: email,
        name: name,
        message:
          "Your sign-in request has been sent to the Admin for approval. Please wait for approval.",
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

      if (action === "adminListRequests") {
        const sheet = getOrCreateRequestsSheet();
        const data = sheet.getDataRange().getValues();
        const requests = [];
        for (let i = 1; i < data.length; i++) {
          const rEmail = String(data[i][0] || "").trim();
          const rStatus = String(data[i][4] || "").trim().toUpperCase();
          if (rEmail && rStatus === "PENDING") {
            requests.push({
              email: rEmail,
              name: String(data[i][1] || "").trim(),
              requestedManagement: String(data[i][2] || "ALL").trim(),
              joinCode: String(data[i][3] || "").trim(),
              status: rStatus,
              requestedAt: data[i][5] ? String(data[i][5]) : "",
            });
          }
        }
        return jsonResponse({ requests: requests });
      }

      if (action === "adminApproveRequest") {
        const target = String(body.targetEmail || "").trim().toLowerCase();
        const allowed = String(body.allowedManagements || "ALL").trim();
        if (!target) return jsonResponse({ error: "Missing targetEmail" });
        upsertUserInSheet(target, allowed);
        updateRequestStatus(target, "APPROVED");
        invalidateAccessCache(target);
        return jsonResponse({ status: "ok" });
      }

      if (action === "adminRejectRequest") {
        const target = String(body.targetEmail || "").trim().toLowerCase();
        if (!target) return jsonResponse({ error: "Missing targetEmail" });
        updateRequestStatus(target, "REJECTED");
        invalidateAccessCache(target);
        return jsonResponse({ status: "ok" });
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
        updateRequestStatus(body.targetEmail, "APPROVED");
        invalidateAccessCache(body.targetEmail);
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
        invalidateAccessCache(target);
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
        const prefix =
          mgmt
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

      if (action === "adminCreateManagement") {
        const mgmtName = String(body.managementName || "").trim();
        const yr = String(body.year || new Date().getFullYear()).trim();
        const branchesRaw = String(body.branches || "").trim();
        if (!mgmtName) {
          return jsonResponse({ error: "Management name is required." });
        }

        const mainFolder = DriveApp.getFolderById(MAIN_FOLDER_ID);
        // Reuse existing folder if same name exists, else create new subfolder
        let targetFolder = null;
        const existingFolders = mainFolder.getFoldersByName(mgmtName);
        if (existingFolders.hasNext()) {
          targetFolder = existingFolders.next();
        } else {
          targetFolder = mainFolder.createFolder(mgmtName);
        }

        const sheetName = mgmtName + "_" + yr + " Attendance";
        const ss = SpreadsheetApp.create(sheetName);
        const file = DriveApp.getFileById(ss.getId());
        targetFolder.addFile(file);
        try {
          DriveApp.getRootFolder().removeFile(file);
        } catch (e) {}

        const headers = [
          "Branch Church",
          "1 Attendance/4 Attendance",
          "Adult(M)",
          "Adult(F)",
          "Young Adult(M)",
          "Young Adult(F)",
          "Mid. & High Sch. Stu.(M)",
          "Mid. & High Sch. Stu.(F)",
          "Mid. Sch. Stu.+",
          "Elem. Sch. Stu.(M)",
          "Elem. Sch. Stu.(F)",
          "Preschooler(M)",
          "Preschooler(F)",
          "Pre. & Ele. Schooler",
          "Total",
        ];
        const branchList = branchesRaw
          ? branchesRaw
              .split(",")
              .map(function (b) {
                return b.trim();
              })
              .filter(Boolean)
          : ["Branch 1", "Branch 2"];

        const months = [
          "Jan",
          "Feb",
          "Mar",
          "Apr",
          "May",
          "Jun",
          "Jul",
          "Aug",
          "Sep",
          "Oct",
          "Nov",
          "Dec",
        ];

        months.forEach(function (m, idx) {
          const sh = idx === 0 ? ss.getSheets()[0] : ss.insertSheet(m);
          sh.setName(m);
          sh.getRange(1, 1, 1, headers.length).setValues([headers]);
          sh.setFrozenRows(1);

          const rows = [];
          branchList.forEach(function (bName, bIdx) {
            const r1 = 2 + bIdx * 2;
            const r2 = r1 + 1;
            rows.push([
              bName,
              1,
              0,
              0,
              0,
              0,
              0,
              0,
              "=SUM(C" + r1 + ":H" + r1 + ")",
              0,
              0,
              0,
              0,
              "=SUM(J" + r1 + ":M" + r1 + ")",
              "=I" + r1 + "+N" + r1,
            ]);
            rows.push([
              bName,
              4,
              0,
              0,
              0,
              0,
              0,
              0,
              "=SUM(C" + r2 + ":H" + r2 + ")",
              0,
              0,
              0,
              0,
              "=SUM(J" + r2 + ":M" + r2 + ")",
              "=I" + r2 + "+N" + r2,
            ]);
          });
          if (rows.length > 0) {
            sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
          }
        });

        return jsonResponse({
          status: "ok",
          managementName: mgmtName,
          folderId: targetFolder.getId(),
          sheetName: sheetName,
          fileId: ss.getId(),
          sheetUrl: ss.getUrl(),
        });
      }
    }

    return jsonResponse({ error: "Unknown action: " + action });
  } catch (err) {
    return jsonResponse({ error: "Server error: " + err.message });
  }
}
