/** Sayıya iyelik eki ekler: 4 -> "4'ü", 6 -> "6'sı", 10 -> "10'u". */
export const withSuffix = (value: number) => {
  const units = ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'];
  const tens = ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'];
  const suffix =
    value === 0 ? 'ı'
      : value % 10 ? units[value % 10]
        : value % 100 ? tens[(value % 100) / 10]
          : value % 1000 ? 'ü' : 'i';
  return `${value}'${suffix}`;
};
