import type { Incident } from '@shared/types';

function escapeCsvCell(value: string | number | boolean | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportIncidentsCsv(incidents: Incident[]): void {
  const headers = [
    'ID',
    'CreatedAt',
    'Zone',
    'Source',
    'Severity',
    'RiskScore',
    'Status',
    'Confidence',
    'Violations',
    'Headline',
    'Escalated',
    'AuthorityUnit',
    'ResolutionNote',
  ];

  const rows = incidents.map((inc) =>
    [
      inc.id,
      inc.createdAt,
      inc.zoneName,
      inc.source,
      inc.severity,
      inc.riskScore,
      inc.status,
      Math.round(inc.confidence * 100) + '%',
      inc.violations.join('; '),
      inc.headline,
      inc.escalated ? 'yes' : 'no',
      inc.authorityUnit,
      inc.resolutionNote ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(`sentinel-ppe-incidents-${stamp}.csv`, [headers.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
}

export function exportIncidentsJson(incidents: Incident[]): void {
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(
    `sentinel-ppe-incidents-${stamp}.json`,
    JSON.stringify({ exportedAt: new Date().toISOString(), count: incidents.length, incidents }, null, 2),
    'application/json',
  );
}
