/**
 * Realistic multi-management, multi-year demo dataset.
 * Intentionally shuffles row order across months & years to demonstrate
 * index-independent, case-insensitive & trimmed Key Column matching.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DEMO_MANAGEMENTS = [
  { id: 'demo-mgmt-north', name: 'Management_A (North Zone)' },
  { id: 'demo-mgmt-south', name: 'Management_B (South Zone)' },
  { id: 'demo-mgmt-hq', name: 'Corporate_HQ' },
];

const DEMO_YEARS = {
  'demo-mgmt-north': [
    { id: 'demo-north-2026', name: '2026' },
    { id: 'demo-north-2025', name: '2025' },
  ],
  'demo-mgmt-south': [
    { id: 'demo-south-2026', name: '2026' },
    { id: 'demo-south-2025', name: '2025' },
  ],
  'demo-mgmt-hq': [
    { id: 'demo-hq-2026', name: '2026' },
  ],
};

const STAFF_BY_MGMT = {
  north: [
    { name: 'Ramesh Kumar', location: 'Hyderabad North', role: 'Supervisor' },
    { name: 'Lakshmi Devi', location: 'Secunderabad', role: 'Coordinator' },
    { name: 'Suresh Reddy', location: 'Kukatpally', role: 'Technician' },
    { name: 'Anitha Rao', location: 'Miyapur', role: 'Analyst' },
    { name: 'Venkat Naidu', location: 'Ameerpet', role: 'Technician' },
    { name: 'Priya Sharma', location: 'Begumpet', role: 'Lead' },
  ],
  south: [
    { name: 'Kiran Babu', location: 'Vijayawada', role: 'Supervisor' },
    { name: 'Swathi Goud', location: 'Guntur', role: 'Coordinator' },
    { name: 'Mahesh Varma', location: 'Nellore', role: 'Technician' },
    { name: 'Deepika Nair', location: 'Tirupati', role: 'Lead' },
    { name: 'Prasad Raju', location: 'Ongole', role: 'Technician' },
  ],
  hq: [
    { name: 'Surya Teja', location: 'Central Office', role: 'Operations Head' },
    { name: 'Meghana Chowdary', location: 'Central Office', role: 'HR Lead' },
    { name: 'Arjun Krishna', location: 'Central Office', role: 'Finance' },
    { name: 'Divya Sri', location: 'Central Office', role: 'Admin' },
  ],
};

function seededRandom(seed) {
  let x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function generateYearSheet(fileId) {
  const group = fileId.includes('north')
    ? 'north'
    : fileId.includes('south')
      ? 'south'
      : 'hq';
  const yearNum = fileId.includes('2025') ? 2025 : 2026;
  const baseStaff = STAFF_BY_MGMT[group];
  const data = {};

  MONTHS.forEach((month, mIdx) => {
    // Rotate & shuffle order every month to prove row-index independence
    const rotated = baseStaff.map((person, pIdx) => ({
      person,
      sortKey: seededRandom((mIdx + 1) * 31 + (pIdx + 1) * 17 + yearNum),
    }));
    rotated.sort((a, b) => a.sortKey - b.sortKey);

    data[month] = rotated.map(({ person }, idx) => {
      const seed = (mIdx + 1) * 100 + idx * 13 + yearNum;
      const workingDays = 26;
      const absent = Math.floor(seededRandom(seed) * 4);
      const leaves = Math.floor(seededRandom(seed + 7) * 2);
      const present = workingDays - absent - leaves;
      const pct = Math.round((present / workingDays) * 100);

      // Occasionally vary casing/spacing to test case-insensitive & trimmed matching
      const displayName =
        mIdx % 3 === 1
          ? `  ${person.name.toUpperCase()} `
          : mIdx % 4 === 2
            ? person.name.toLowerCase()
            : person.name;

      return {
        Name: displayName,
        Location: person.location,
        Role: person.role,
        'Working Days': workingDays,
        Present: present,
        Absent: absent,
        Leave: leaves,
        'Attendance %': `${pct}%`,
        Status: pct >= 90 ? 'Excellent' : pct >= 80 ? 'Good' : 'Review',
      };
    });
  });

  return data;
}

export async function demoApiCall(payload) {
  await new Promise((r) => setTimeout(r, 240));
  const { action, folderId, fileId } = payload;

  if (action === 'login' || action === 'listManagements') {
    return {
      status: 'ok',
      email: 'admin11008@gmail.com',
      isAdmin: true,
      managements: DEMO_MANAGEMENTS,
    };
  }

  if (action === 'adminListUsers') {
    return {
      users: [
        { email: 'admin11008@gmail.com', allowedManagements: 'ALL' },
        { email: 'manager@company.com', allowedManagements: 'Management_A (North Zone)' },
      ],
    };
  }

  if (action === 'adminListCodes') {
    return {
      codes: [
        { code: 'NLR-2026', management: 'Management_A (North Zone)', active: true },
      ],
    };
  }

  if (action === 'adminListRequests') {
    return {
      requests: [
        {
          email: 'new.member@gmail.com',
          name: 'Ravi Kumar',
          requestedManagement: 'Management_A (North Zone)',
          joinCode: 'NLR-2026',
          status: 'PENDING',
          requestedAt: new Date().toISOString(),
        },
      ],
    };
  }

  if (
    action === 'adminUpsertUser' ||
    action === 'adminDeleteUser' ||
    action === 'adminCreateCode' ||
    action === 'adminDeleteCode' ||
    action === 'adminApproveRequest' ||
    action === 'adminRejectRequest'
  ) {
    return { status: 'ok' };
  }

  if (action === 'joinByCode') {
    return {
      status: 'ok',
      email: 'new.user@gmail.com',
      isAdmin: false,
      joinedManagement: DEMO_MANAGEMENTS[0].name,
      managements: [DEMO_MANAGEMENTS[0]],
    };
  }

  if (action === 'listYears') {
    return {
      years: DEMO_YEARS[folderId] || [],
    };
  }

  if (action === 'getSheetData') {
    return {
      data: generateYearSheet(fileId),
    };
  }

  return { error: 'Unknown demo action' };
}
