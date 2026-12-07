const escapePdfText = (value = '') =>
  String(value)
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const CERT_TITLES = {
  tc: 'OFFICIAL TRANSFER CERTIFICATE',
  migration: 'SCHOOL MIGRATION CERTIFICATE',
  character: 'CHARACTER & CONDUCT CERTIFICATE',
  bonafide: 'BONAFIDE STUDENT CERTIFICATE',
  study: 'OFFICIAL STUDY CERTIFICATE',
};

const wrapLines = (text, maxLen = 78) => {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur ? `${cur} ${w}` : w).length > maxLen) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
};

/**
 * Generate a clean, valid single-page PDF-1.4 document for issued school certificates
 * from verified student & school database fields without external binary dependencies.
 */
export const buildCertificatePdfBuffer = ({
  certificateType,
  certificateNumber,
  issueDate,
  schoolName,
  schoolCode,
  studentName,
  scholarNumber,
  enrollmentNumber,
  dob,
  lastClassName,
  reason,
  conduct,
  remarks,
  isAlumni,
}) => {
  const title = CERT_TITLES[certificateType] || 'OFFICIAL SCHOOL CERTIFICATE';
  const cleanDate = String(issueDate || new Date().toISOString()).slice(0, 10);
  const bodyPara = `This is to certify that ${studentName || 'Student'} (Scholar No: ${scholarNumber || '-'}, Enrollment No: ${enrollmentNumber || '-'}, Date of Birth: ${dob ? String(dob).slice(0, 10) : '-'}) is/was a bonafide student of ${schoolName || 'School'}${lastClassName ? ` in ${lastClassName}` : ''}.`;
  const reasonPara = `Purpose / Reason: ${reason || 'Academic record issuance'} | Conduct & Character: ${conduct || 'Good'}.`;
  const alumniPara = isAlumni ? 'Student Status: Alumni / Graduated.' : '';

  const contentOps = [
    'BT',
    '/F2 16 Tf',
    '56 755 Td',
    `(${escapePdfText(schoolName || 'SCHOOLHUB ERP SCHOOL')}) Tj`,
    '/F1 10 Tf',
    '0 -18 Td',
    `(${escapePdfText(`School Code: ${schoolCode || '-'}   |   Certificate No: ${certificateNumber || '-'}   |   Issued: ${cleanDate}`)}) Tj`,
    '/F2 14 Tf',
    '0 -36 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 11 Tf',
    '0 -28 Td',
  ];

  const bodyLines = [
    ...wrapLines(bodyPara, 80),
    '',
    ...wrapLines(reasonPara, 80),
    ...(remarks ? [...wrapLines(`Remarks: ${remarks}`, 80)] : []),
    ...(alumniPara ? [alumniPara] : []),
  ];

  for (const line of bodyLines) {
    if (line === '') {
      contentOps.push('0 -12 Td');
    } else {
      contentOps.push(`(${escapePdfText(line)}) Tj`);
      contentOps.push('0 -17 Td');
    }
  }

  contentOps.push('0 -42 Td');
  contentOps.push('/F2 10 Tf');
  contentOps.push('(Authorized Signatory / Principal) Tj');
  contentOps.push('320 0 Td');
  contentOps.push(`(${escapePdfText('Office Seal')}) Tj`);
  contentOps.push('ET');

  const streamBody = contentOps.join('\n');
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj\n',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n',
    `6 0 obj << /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
};
