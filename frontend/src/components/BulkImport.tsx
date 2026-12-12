import axios from 'axios';
import { useState, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as xlsx from 'xlsx';
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, Trash2, Download } from 'lucide-react';
import { bulkCreateLands, getLands } from '../api';
import { ownershipLabels, statusLabels } from '../types';
import type { Land, LandStatus, OwnershipType } from '../types';
import { useNavigate } from 'react-router-dom';
import { parseMoneyInput } from '../moneyInput';

type NewLand = Omit<Land, 'id' | 'title_deed_image'>;

const normalizeColumnName = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]/g, '');

const normalizeLandPart = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i');

const normalizeSalePrice = (value: unknown): string | null => {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  // "1.500.000,-" ve "250.000 TL." gibi yazımların sonundaki işaretler atılır.
  return parseMoneyInput(String(value).replace(/[^\d,.-]/g, '').replace(/[,.-]+$/, ''));
};

// Hisseli parsellerde aynı ada/parsel birden çok satırda olur; hisse no ile ayrılır.
const getLandKey = (land: Pick<Land, 'il' | 'ilce' | 'mahalle' | 'ada' | 'parsel' | 'hisse_no'>) =>
  [land.il, land.ilce, land.mahalle, land.ada, land.parsel, land.hisse_no ?? ''].map(normalizeLandPart).join('|');

const formatSalePrice = (value: string | null) =>
  value
    ? new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(Number(value))
    : '—';

const getImportErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ detail?: string; duplicate_rows?: number[] }>(error)) {
    const detail = error.response?.data?.detail ?? error.message;
    const rows = error.response?.data?.duplicate_rows;
    return rows?.length ? `${detail} Satır numaraları: ${rows.join(', ')}.` : detail;
  }
  return error instanceof Error ? error.message : 'Bilinmeyen bir hata oluştu.';
};

const normalizeLandStatus = (value: unknown): LandStatus | null => {
  const status = String(value ?? '').trim();
  if (!status) return 'BOS';

  const normalized = normalizeColumnName(status);
  const statuses: Record<string, LandStatus> = {
    bos: 'BOS',
    satisa: 'BOS',
    satisauygun: 'BOS',
    rezerv: 'REZERV',
    rezerve: 'REZERV',
    kaporaalindi: 'KAPORA_ALINDI',
    tapu: 'TAPU',
  };
  return statuses[normalized] ?? null;
};

// Tapu Tipi sütunu boşsa hisse no girilen satır hisseli, diğerleri müstakil sayılır.
const normalizeOwnershipType = (value: unknown, hisseNo: string): OwnershipType | null => {
  const normalized = normalizeColumnName(String(value ?? ''));
  if (!normalized) return hisseNo ? 'HISSELI' : 'MUSTAKIL';
  if (normalized.startsWith('mustakil')) return 'MUSTAKIL';
  if (normalized.startsWith('hisse')) return 'HISSELI';
  return null;
};

const getCell = (row: Record<string, unknown>, ...columnNames: string[]) => {
  const normalizedRow = new Map(
    Object.entries(row).map(([key, value]) => [normalizeColumnName(key), value]),
  );
  for (const columnName of columnNames) {
    const value = normalizedRow.get(normalizeColumnName(columnName));
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return '';
};

// İsteğe bağlı konum sütunları: Enlem, Boylam (virgüllü ondalık da olur) ve Parsel Sorgu Linki.
const parseLocationCells = (row: Record<string, unknown>) => {
  const toCoordinate = (value: unknown) => {
    const number = Number(String(value ?? '').trim().replace(',', '.'));
    return String(value ?? '').trim() && Number.isFinite(number) ? number.toFixed(6) : null;
  };
  const latitude = toCoordinate(getCell(row, 'Enlem', 'Latitude'));
  const longitude = toCoordinate(getCell(row, 'Boylam', 'Longitude'));
  return {
    latitude: latitude && longitude ? latitude : null,
    longitude: latitude && longitude ? longitude : null,
    parcel_query_url: String(getCell(row, 'Parsel Sorgu Linki', 'Parsel Sorgu', 'Parcel Query URL') ?? '').trim(),
  };
};

const TEMPLATE_HEADERS = [
  'İl', 'İlçe', 'Mahalle', 'Ada No', 'Parsel No', 'Tapu Tipi', 'Hisse No',
  'Durum', 'Satış Bedeli', 'Not', 'Enlem', 'Boylam', 'Parsel Sorgu Linki',
];

const TEMPLATE_ROWS: (string | number)[][] = [
  ['İstanbul', 'Arnavutköy', 'Yassıören', '101', '1', 'Müstakil', '', 'Satışa Uygun', '', '', '', '', ''],
  ['İstanbul', 'Silivri', 'Çanta', '255', '12', 'Müstakil', '', 'Tapu', 1500000, 'Örnek not', '41.0731', '28.2465', ''],
  ['Tekirdağ', 'Çorlu', 'Esentepe', '45', '7', 'Hisseli', '1', 'Satışa Uygun', '', '', '', '', ''],
  ['Tekirdağ', 'Çorlu', 'Esentepe', '45', '7', 'Hisseli', '2', 'Rezerv', '', '', '', '', ''],
];

const downloadTemplate = () => {
  const sheet = xlsx.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...TEMPLATE_ROWS]);
  sheet['!cols'] = TEMPLATE_HEADERS.map(header => ({ wch: Math.max(12, header.length + 4) }));
  const guide = xlsx.utils.aoa_to_sheet([
    ['Sütun', 'Zorunlu', 'Açıklama'],
    ['İl / İlçe / Mahalle', 'Evet', 'Arsanın konumu'],
    ['Ada No / Parsel No', 'Evet', 'Tapu ada ve parsel numarası'],
    ['Durum', 'Evet', 'Satışa Uygun, Rezerv, Kapora Alındı veya Tapu (boşsa Satışa Uygun)'],
    ['Tapu Tipi', 'Hayır', 'Müstakil veya Hisseli (boşsa Hisse No varsa Hisseli, yoksa Müstakil)'],
    ['Hisse No', 'Hisseli ise', 'Her hisse ayrı satır; aynı ada/parselde her numara bir kez (ör. 1, 2 ya da 1/10)'],
    ['Satış Bedeli', 'Tapu ise', 'TL, sıfırdan büyük (ör. 1500000, 1.500.000 veya 1.500.000,00)'],
    ['Not', 'Hayır', 'Serbest metin'],
    ['Enlem / Boylam', 'Hayır', 'Ondalık koordinat (ör. 41.0731 / 28.2465); ikisi birlikte girilmeli'],
    ['Parsel Sorgu Linki', 'Hayır', 'TKGM parsel sorgu bağlantısı'],
    ['', '', 'Örnek satırları silip kendi verinizi girin. Sadece ilk sayfa (Arsalar) okunur.'],
  ]);
  guide['!cols'] = [{ wch: 22 }, { wch: 12 }, { wch: 80 }];
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, 'Arsalar');
  xlsx.utils.book_append_sheet(workbook, guide, 'Açıklama');
  xlsx.writeFile(workbook, 'toplu_arsa_sablonu.xlsx');
};

export default function BulkImport({
  returnPath = '/board',
  isSalesSupport = false,
}: {
  returnPath?: string;
  isSalesSupport?: boolean;
}) {
  const [data, setData] = useState<NewLand[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const landsQuery = useQuery({ queryKey: ['lands'], queryFn: getLands });

  const mutation = useMutation({
    mutationFn: bulkCreateLands,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lands'] });
      navigate(returnPath);
    },
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDuplicateNotice(null);
    setError(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = xlsx.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rawData = xlsx.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        const columnNames = Object.keys(rawData[0] ?? {}).map(normalizeColumnName);
        const hasColumn = (...names: string[]) =>
          names.some(name => columnNames.includes(normalizeColumnName(name)));
        const hasRequiredColumns =
          hasColumn('İl') &&
          hasColumn('İlçe') &&
          hasColumn('Mahalle') &&
          hasColumn('Ada No', 'Ada') &&
          hasColumn('Parsel No', 'Parsel') &&
          hasColumn('Durum', 'Status');

        if (!hasRequiredColumns) {
          setData([]);
          setError('Excel sütunları bulunamadı. Şablondaki başlıkları kullanın: İl, İlçe, Mahalle, Ada No, Parsel No, Durum.');
          return;
        }

        const invalidStatuses: string[] = [];
        const invalidSalePrices: string[] = [];
        const unreadableSalePrices: string[] = [];
        const invalidOwnership: string[] = [];
        const parsedData: NewLand[] = rawData.map((row, index) => {
          const rawStatus = getCell(row, 'Durum', 'Status');
          const status = normalizeLandStatus(rawStatus);
          if (!status) invalidStatuses.push(`${index + 2}. satır: ${String(rawStatus)}`);
          const rawSalePrice = getCell(row, 'Satış Bedeli', 'Sale Price');
          const salePrice = normalizeSalePrice(rawSalePrice);
          if (salePrice === null && /\d/.test(String(rawSalePrice))) {
            unreadableSalePrices.push(`${index + 2}. satır: ${String(rawSalePrice)}`);
          } else if (status === 'TAPU' && (!salePrice || Number(salePrice) <= 0)) {
            invalidSalePrices.push(`${index + 2}. satır`);
          }
          const hisseNo = String(getCell(row, 'Hisse No', 'Hisse', 'Hisse Numarası', 'Pay No')).trim();
          const rawOwnership = getCell(row, 'Tapu Tipi', 'Tapu Türü', 'Hisseli/Müstakil', 'Mülkiyet');
          const ownershipType = normalizeOwnershipType(rawOwnership, hisseNo);
          if (!ownershipType) {
            invalidOwnership.push(`${index + 2}. satır: "${String(rawOwnership)}" tanınmadı`);
          } else if (ownershipType === 'HISSELI' && !hisseNo) {
            invalidOwnership.push(`${index + 2}. satır: hisseli ama Hisse No boş`);
          } else if (ownershipType === 'MUSTAKIL' && hisseNo) {
            invalidOwnership.push(`${index + 2}. satır: müstakil ama Hisse No dolu`);
          }

          return {
            il: String(getCell(row, 'İl')),
            ilce: String(getCell(row, 'İlçe')),
            mahalle: String(getCell(row, 'Mahalle')),
            ada: String(getCell(row, 'Ada No', 'Ada')),
            parsel: String(getCell(row, 'Parsel No', 'Parsel')),
            ownership_type: ownershipType ?? 'MUSTAKIL',
            hisse_no: ownershipType === 'HISSELI' ? hisseNo : '',
            status: status ?? 'BOS',
            is_reserved: false,
            reservation_notes: String(getCell(row, 'Not', 'Notes')),
            ...parseLocationCells(row),
            reservation_date: null,
            customer_name: '',
            customer_phone: '',
            deposit_amount: null,
            sale_price: salePrice,
            installment_plan: [],
            status_history: [],
          };
        }).filter(land => land.il && land.ilce && land.mahalle && land.ada && land.parsel);

        if (parsedData.length === 0) {
          setData([]);
          setError('Excel dosyasında aktarılabilir arsa kaydı bulunamadı. İl, İlçe, Mahalle, Ada No ve Parsel No alanlarını kontrol edin.');
        } else if (invalidStatuses.length > 0) {
          setData([]);
          setError(`Durum bilgisi tanınmayan satırlar var: ${invalidStatuses.join(', ')}. Durum için Satışa Uygun, Rezerv, Kapora Alındı veya Tapu kullanın.`);
        } else if (invalidOwnership.length > 0) {
          setData([]);
          setError(`Tapu tipi / hisse no hatalı satırlar var: ${invalidOwnership.join('; ')}. Tapu Tipi için Müstakil veya Hisseli yazın; hisseli satırlarda Hisse No zorunludur.`);
        } else if (unreadableSalePrices.length > 0) {
          setData([]);
          setError(`Satış Bedeli okunamayan satırlar var: ${unreadableSalePrices.join('; ')}. 1500000, 1.500.000 ya da 1.500.000,50 biçiminde yazın.`);
        } else if (invalidSalePrices.length > 0) {
          setData([]);
          setError(`Tapu durumundaki arsalar için sıfırdan büyük Satış Bedeli girilmelidir: ${invalidSalePrices.join(', ')}.`);
        } else {
          const existingKeys = new Set((landsQuery.data ?? []).map(getLandKey));
          const seenKeys = new Set<string>();
          let existingDuplicates = 0;
          let fileDuplicates = 0;
          const uniqueRows = parsedData.filter(land => {
            const key = getLandKey(land);
            if (existingKeys.has(key)) {
              existingDuplicates += 1;
              return false;
            }
            if (seenKeys.has(key)) {
              fileDuplicates += 1;
              return false;
            }
            seenKeys.add(key);
            return true;
          });
          setData(uniqueRows);
          if (existingDuplicates || fileDuplicates) {
            setDuplicateNotice(
              `${existingDuplicates} satır sistemde zaten bulunduğu, ${fileDuplicates} satır Excel içinde tekrarlandığı için atlandı.`,
            );
          }
          if (uniqueRows.length === 0) {
            setError('Aktarılacak yeni arsa kaydı bulunamadı; tüm satırlar mevcut veya yinelenen kayıt.');
          }
        }
      } catch (err) {
        setError("Dosya okunurken bir hata oluştu. Lütfen geçerli bir Excel dosyası (.xlsx) yükleyin.");
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleSave = () => {
    if (data.length > 0) {
      mutation.mutate(data);
    }
  };

  return (
    <div className="h-full flex flex-col max-w-4xl mx-auto">
      <div className={`mb-8 rounded-2xl border p-5 ${
        isSalesSupport
          ? 'border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-blue-50'
          : 'border-transparent'
      }`}>
        {isSalesSupport && (
          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-indigo-100 bg-white/80 px-2.5 py-1 text-xs font-semibold text-indigo-700">
            TOPLU İŞLEM
          </span>
        )}
        <h1 className="text-3xl font-bold text-slate-800 tracking-tight">
          {isSalesSupport ? 'Arsa Aktarım Merkezi' : 'Toplu Arsa Ekle (Excel)'}
        </h1>
        <p className="mt-1 text-slate-500">
          {isSalesSupport
            ? 'Excel dosyanızı yükleyin, kayıtları önizleyin ve arsaları sisteme aktarın.'
            : 'Excel dosyasından toplu olarak arsa kayıtlarını sisteme aktarın.'}
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 mb-8">
        <div
          className="border-2 border-dashed border-blue-200 rounded-xl bg-gradient-to-b from-blue-50/50 to-white p-10 text-center hover:border-blue-400 hover:bg-blue-50/70 transition-colors cursor-pointer"
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".xlsx, .xls"
            disabled={landsQuery.isLoading || landsQuery.isError}
            className="hidden"
          />
          <div className="bg-blue-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-blue-600">
            <Upload size={30} />
          </div>
          <h3 className="text-lg font-semibold text-slate-700 mb-1">Excel Dosyası Yükle</h3>
          <p className="text-slate-500 text-sm mb-4">
            {landsQuery.isLoading ? 'Mevcut arsalar kontrol ediliyor...' : '.xlsx veya .xls formatındaki dosyalarınızı seçin veya sürükleyin.'}
          </p>
          <button className="px-4 py-2 bg-slate-800 text-white font-medium rounded-lg hover:bg-slate-700 transition-colors">
            Dosya Seç
          </button>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-medium text-green-700 hover:bg-green-100 transition-colors"
          >
            <Download size={16} className="mr-1.5" /> Excel Şablonunu İndir
          </button>
        </div>

        <div className="mt-4 p-4 bg-slate-50 rounded-lg border border-slate-100 flex items-start text-sm text-slate-600">
          <AlertCircle size={20} className="text-amber-500 mr-3 shrink-0 mt-0.5" />
          <div>
            <strong>Excel sütunları:</strong> İl, İlçe, Mahalle, Ada No, Parsel No ve Durum.
            Başlıklar büyük/küçük harfe duyarsızdır. Durum değerleri: Satışa Uygun, Rezerv, Kapora Alındı veya Tapu. Tapu durumu için Satış Bedeli sütunu zorunludur. Not, Enlem, Boylam ve Parsel Sorgu Linki sütunları isteğe bağlıdır.
            <br />
            <strong>Tapu tipi:</strong> İsteğe bağlı <strong>Tapu Tipi</strong> sütununa Müstakil veya Hisseli yazın (boşsa müstakil sayılır).
            Hisseli parselde her hisse için ayrı satır açın ve <strong>Hisse No</strong> sütununa numarasını yazın (ör. 1, 2, … 10 ya da 1/10).
            Aynı ada/parselde her hisse no yalnızca bir kez kullanılabilir; bir parsel hem müstakil hem hisseli olamaz.
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-lg border border-red-100 mb-6 flex items-center">
          <AlertCircle size={20} className="mr-2" />
          {error}
        </div>
      )}
      {landsQuery.isError && (
        <div role="alert" className="mb-6 flex items-center rounded-lg border border-red-100 bg-red-50 p-4 text-red-600">
          <AlertCircle size={20} className="mr-2 shrink-0" />
          Mevcut arsalar kontrol edilemedi: {landsQuery.error.message}
        </div>
      )}
      {duplicateNotice && (
        <div role="status" className="mb-6 flex items-center rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800">
          <AlertCircle size={20} className="mr-2 shrink-0" />
          {duplicateNotice}
        </div>
      )}
      {mutation.isError && (
        <div role="alert" className="mb-6 flex items-center rounded-lg border border-red-100 bg-red-50 p-4 text-red-600">
          <AlertCircle size={20} className="mr-2 shrink-0" />
          Aktarım başarısız: {getImportErrorMessage(mutation.error)}
        </div>
      )}

      {data.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex-1 flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h3 className="font-semibold text-slate-700 flex items-center">
              <FileSpreadsheet size={18} className="text-green-600 mr-2" />
              Önizleme <span className="ml-2 text-slate-400 text-sm font-normal">({data.length} kayıt bulundu)</span>
            </h3>
            <div className="flex gap-2">
              <button
                onClick={() => setData([])}
                className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium flex items-center transition-colors"
              >
                <Trash2 size={16} className="mr-1.5" /> Temizle
              </button>
              <button
                onClick={handleSave}
                disabled={mutation.isPending}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-lg text-sm font-medium flex items-center shadow-sm transition-colors"
              >
                {mutation.isPending ? 'Kaydediliyor...' : <><CheckCircle2 size={16} className="mr-1.5" /> Sisteme Aktar</>}
              </button>
            </div>
          </div>

          <div className="overflow-auto flex-1 p-0">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-white sticky top-0 z-10 shadow-sm shadow-slate-100">
                <tr>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">İl</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">İlçe</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">Mahalle</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">Ada</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">Parsel</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">Tapu Tipi</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">Hisse No</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">Durum</th>
                  <th className="py-3 px-6 text-slate-500 font-semibold border-b border-slate-200">Satış Bedeli</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-slate-300">
                {data.map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-2.5 px-6 text-slate-700">{row.il}</td>
                    <td className="py-2.5 px-6 text-slate-700">{row.ilce}</td>
                    <td className="py-2.5 px-6 text-slate-700">{row.mahalle}</td>
                    <td className="py-2.5 px-6 font-medium text-slate-800">{row.ada}</td>
                    <td className="py-2.5 px-6 font-medium text-slate-800">{row.parsel}</td>
                    <td className="py-2.5 px-6 text-slate-700">{ownershipLabels[row.ownership_type ?? 'MUSTAKIL']}</td>
                    <td className="py-2.5 px-6 text-slate-700">{row.hisse_no || '—'}</td>
                    <td className="py-2.5 px-6 text-slate-700">{statusLabels[row.status]}</td>
                    <td className="py-2.5 px-6 text-slate-700">{formatSalePrice(row.sale_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
