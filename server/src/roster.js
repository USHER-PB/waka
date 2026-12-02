// Parse a pasted passenger list. One person per line: "name, phone, bags".
// Separators: comma, semicolon or tab. bags: yes/y/1/oui/o/bag/bags/🧳 (anything else = no).
const YES = new Set(['yes', 'y', '1', 'oui', 'o', 'true', 'bag', 'bags', 'luggage', '🧳']);

export function parseRoster(text) {
  const rows = [];
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, i) => {
    const [name, phone, bags] = line.split(/[,;\t]/).map((x) => x.trim());
    const digits = (phone || '').replace(/[^\d+]/g, '');
    if (!name) return rows.push({ line: i + 1, error: 'missing name', raw: line });
    if (digits.replace(/\D/g, '').length < 6) return rows.push({ line: i + 1, error: 'phone looks too short', raw: line });
    rows.push({ line: i + 1, name, phone: digits, hasLuggage: YES.has((bags || '').toLowerCase()) });
  });
  return rows;
}
