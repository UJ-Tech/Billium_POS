/* INR money, date, and time helpers shared by the POS services.
   Money is stored as integer paise; the API and UI exchange rupees. */

function toPaise(value) {
  if (value === null || value === undefined || value === '') return NaN;
  const n =
    typeof value === 'number'
      ? value
      : Number.parseFloat(String(value).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

function fromPaise(paise) {
  return Math.round(Number(paise) || 0) / 100;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function localDateTimeString(date = new Date()) {
  return `${localDateString(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(
    date.getSeconds()
  )}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}

function parseSqlDateTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(
    String(value || '')
  );
  if (!match) {
    const fallback = new Date(value);
    return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
  }
  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] || 0)
  );
}

function displayDate(value) {
  const date = parseSqlDateTime(value);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function displayTime(value) {
  const date = parseSqlDateTime(value);
  const hours = date.getHours();
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${pad2(hour12)}:${pad2(date.getMinutes())} ${suffix}`;
}

function addDays(dateString, days) {
  const [year, month, day] = String(dateString).split('-').map(Number);
  const date = new Date(year, month - 1, day + days);
  return localDateString(date);
}

module.exports = {
  toPaise,
  fromPaise,
  localDateString,
  localDateTimeString,
  parseSqlDateTime,
  displayDate,
  displayTime,
  addDays
};
