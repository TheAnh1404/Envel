export type MemberRole = 'OWNER' | 'APPROVER' | 'ACCOUNTANT' | 'EMPLOYEE';

export interface ParsedPayrollRow {
  rowNumber: number;
  email: string;
  name: string;
  role: MemberRole;
  amountUsd: number;
  amountCents: bigint;
  splitBps: number;
  department: string;
}

export interface CsvParseResult {
  rows: ParsedPayrollRow[];
  errors: { rowNumber: number; message: string }[];
  totalUsd: number;
  totalCents: bigint;
  totalSplitBps: number;
}

const VALID_ROLES = new Set<MemberRole>(['OWNER', 'APPROVER', 'ACCOUNTANT', 'EMPLOYEE']);

function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

export function parsePayrollCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rows: ParsedPayrollRow[] = [];
  const errors: { rowNumber: number; message: string }[] = [];

  if (lines.length === 0) {
    return { rows, errors: [{ rowNumber: 1, message: 'CSV file is empty' }], totalUsd: 0, totalCents: 0n, totalSplitBps: 0 };
  }

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const idxEmail = header.findIndex((h) => h === 'email');
  const idxName = header.findIndex((h) => h === 'name' || h === 'full_name' || h === 'fullname');
  const idxRole = header.findIndex((h) => h === 'role');
  const idxAmount = header.findIndex((h) => h === 'amount_usd' || h === 'amount' || h === 'salary' || h === 'salary_usd');
  const idxSplit = header.findIndex((h) => h === 'split_bps' || h === 'revenue_split_bps' || h === 'split');
  const idxDept = header.findIndex((h) => h === 'department' || h === 'team');

  if (idxEmail === -1 || idxAmount === -1) {
    return {
      rows,
      errors: [{ rowNumber: 1, message: 'CSV must contain at least "email" and "amount_usd" (or "salary") columns.' }],
      totalUsd: 0,
      totalCents: 0n,
      totalSplitBps: 0,
    };
  }

  const seenEmails = new Set<string>();
  let totalCents = 0n;
  let totalSplitBps = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const rowNumber = i + 1;
    const email = (cols[idxEmail] ?? '').toLowerCase();
    const name = idxName >= 0 ? cols[idxName] || email.split('@')[0] : email.split('@')[0];
    const roleRaw = (idxRole >= 0 ? cols[idxRole] : 'EMPLOYEE').toUpperCase();
    const role = (VALID_ROLES.has(roleRaw as MemberRole) ? roleRaw : 'EMPLOYEE') as MemberRole;
    const amountRaw = (cols[idxAmount] ?? '').replace(/[$,\s]/g, '');
    const amountNum = Number(amountRaw);
    const splitRaw = idxSplit >= 0 ? cols[idxSplit] : '0';
    const splitBps = Number.isFinite(Number(splitRaw)) ? Math.round(Number(splitRaw)) : 0;
    const department = idxDept >= 0 ? cols[idxDept] || 'Core Team' : 'Core Team';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ rowNumber, message: `Invalid email address: "${email}"` });
      continue;
    }
    if (seenEmails.has(email)) {
      errors.push({ rowNumber, message: `Duplicate email in CSV: "${email}"` });
      continue;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0 || amountNum > 40_000_000) {
      errors.push({ rowNumber, message: `Invalid salary amount: "${amountRaw}"` });
      continue;
    }
    if (splitBps < 0 || splitBps > 10_000) {
      errors.push({ rowNumber, message: `split_bps must be between 0 and 10000, got ${splitBps}` });
      continue;
    }

    seenEmails.add(email);
    const amountCents = BigInt(Math.round(amountNum * 100));
    totalCents += amountCents;
    totalSplitBps += splitBps;

    rows.push({
      rowNumber,
      email,
      name,
      role,
      amountUsd: Number(amountCents) / 100,
      amountCents,
      splitBps,
      department,
    });
  }

  return {
    rows,
    errors,
    totalUsd: Number(totalCents) / 100,
    totalCents,
    totalSplitBps,
  };
}

export const SAMPLE_PAYROLL_CSV = `email,name,role,amount_usd,split_bps,department
linh.nguyen@envel.io,Linh Nguyen,OWNER,9500.00,3000,Executive
minh.tran@envel.io,Minh Tran,APPROVER,8200.00,2000,Engineering
anh.pham@envel.io,Anh Pham,EMPLOYEE,6400.00,1500,Engineering
sofia.chen@envel.io,Sofia Chen,EMPLOYEE,5800.00,1500,Product Design
david.kim@envel.io,David Kim,EMPLOYEE,7100.00,1000,Security & ZK
maria.silva@envel.io,Maria Silva,EMPLOYEE,4950.00,1000,Growth
hoang.le@envel.io,Hoang Le,ACCOUNTANT,4200.00,0,Finance & Audit`;
