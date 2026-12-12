// Raporların ortak sayı, para ve ad yazımı.
export const number = (value: number, digits = 1) => value.toLocaleString('tr-TR', { maximumFractionDigits: digits });
export const fullMoney = (amount: number) => `₺${number(amount, 0)}`;

// "₺58,6 mn" (short) ya da "₺58,6 milyon"
export const money = (amount: number, { short = false, digits = 1 } = {}) => {
  if (amount >= 1_000_000_000) return `₺${number(amount / 1_000_000_000, digits)} ${short ? 'mr' : 'milyar'}`;
  if (amount >= 1_000_000) return `₺${number(amount / 1_000_000, digits)} ${short ? 'mn' : 'milyon'}`;
  if (amount >= 1_000) return `₺${number(amount / 1_000, digits)} bin`;
  return `₺${number(amount, 0)}`;
};

// "demo.ahmet.yilmaz" -> "Ahmet Yilmaz"
export const displayName = (username: string) =>
  username
    .split(/[._-]+/)
    .filter(part => part && part !== 'demo')
    .map(part => part.charAt(0).toLocaleUpperCase('tr-TR') + part.slice(1))
    .join(' ') || username;
