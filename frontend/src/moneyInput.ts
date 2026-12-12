export const MONEY_INPUT_ERROR = 'Geçerli bir tutar girin (ör. 25.000 ya da 25.000,50).';

/**
 * Elle yazılan tutarı API'nin beklediği "25000.50" biçimine çevirir; anlaşılmayan girişte null döner.
 * Türkçe yazımda nokta binlik ayırıcıdır: "25.000" 25 bin liradır, 25 lira değil.
 */
export const parseMoneyInput = (value: string): string | null => {
  const raw = value.replace(/₺|TL/gi, '').replace(/\s/g, '');
  let normalized: string;
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(raw)) normalized = raw.replace(/\./g, '').replace(',', '.');
  else if (/^\d+([.,]\d{1,2})?$/.test(raw)) normalized = raw.replace(',', '.');
  else return null;
  const amount = Number(normalized);
  return amount > 0 ? amount.toFixed(2) : null;
};
