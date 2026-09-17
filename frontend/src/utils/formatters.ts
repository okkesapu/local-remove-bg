/**
 * Localized formatting helpers using Indonesian regional standards (id-ID)
 * as specified in CLAUDE.md guidelines.
 */

export function formatIndonesianDate(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;

    const formatter = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short'
    });
    return formatter.format(date);
  } catch {
    return isoString;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const val = bytes / Math.pow(k, i);
  
  const numFormatter = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 1
  });
  return `${numFormatter.format(val)} ${sizes[i]}`;
}

export function formatNumber(val: number, maxDecimals: number = 1): string {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: maxDecimals
  }).format(val);
}
