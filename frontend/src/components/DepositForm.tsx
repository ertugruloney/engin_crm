import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { takeLandDeposit } from '../api';
import type { RepresentativeLand } from '../api';
import { MONEY_INPUT_ERROR, parseMoneyInput } from '../moneyInput';
import { EMPTY_ID_IMAGES, IdImageFields, idImagesError } from './IdImageFields';
import type { IdImages } from './IdImageFields';

// Satış temsilcisi: rezervdeki arsanın ayrıntısında hazır açık duran kapora formu.
// Müşteri rezervasyonda girildiği için yalnızca tutar ve kimlik fotoğrafları istenir.
export default function DepositForm({ land }: { land: RepresentativeLand }) {
  const queryClient = useQueryClient();
  const [amountText, setAmountText] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [idImages, setIdImages] = useState<IdImages>(EMPTY_ID_IMAGES);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  // Arsa yeni rezerve edildiyse form, ayrıntının neresinde olunursa olunsun görünür alana gelir.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  const mutation = useMutation({
    mutationFn: (amount: string) => {
      if (!idImages.front || !idImages.back) throw new Error('Kimliğin ön ve arka yüz fotoğraflarını yükleyin.');
      return takeLandDeposit(land.id, { deposit_amount: amount, id_front_image: idImages.front, id_back_image: idImages.back });
    },
    onSuccess: updatedLand => {
      queryClient.setQueryData<RepresentativeLand[]>(['representativeLands'], current =>
        current?.map(item => item.id === updatedLand.id ? updatedLand : item),
      );
      return queryClient.invalidateQueries({ queryKey: ['representativeLands'] });
    },
  });

  const errorMessage = mutation.error
    ? isAxiosError<Record<string, unknown>>(mutation.error)
      ? Object.values(mutation.error.response?.data || {})
        .flatMap(value => Array.isArray(value) ? value : [value])
        .filter((value): value is string => typeof value === 'string')
        .join(' ')
        || mutation.error.message
      : mutation.error.message
    : null;

  return (
    <form
      ref={formRef}
      noValidate
      className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4"
      onSubmit={event => {
        event.preventDefault();
        const amount = parseMoneyInput(amountText);
        setAmountError(amount ? null : MONEY_INPUT_ERROR);
        setSubmitAttempted(true);
        if (!amount || idImagesError(idImages, true)) return;
        mutation.mutate(amount);
      }}
    >
      <div>
        <h3 className="font-semibold text-slate-800">Kapora</h3>
        <p className="mt-0.5 text-sm text-slate-600">
          Kapora, rezervasyondaki müşteri adına kaydedilir
          {land.customer_name ? <> (<span className="font-medium text-slate-800">{land.customer_name}</span>)</> : null}.
        </p>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Kapora tutarı (₺)
        <input
          inputMode="decimal"
          value={amountText}
          onChange={event => {
            setAmountText(event.target.value);
            setAmountError(null);
          }}
          placeholder="ör. 25.000"
          aria-invalid={Boolean(amountError)}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
        {amountError && <span className="mt-1 block text-xs text-red-600">{amountError}</span>}
      </label>
      <IdImageFields value={idImages} onChange={setIdImages} required showError={submitAttempted} />
      {errorMessage && <p role="alert" className="text-sm text-red-600">{errorMessage}</p>}
      <button
        type="submit"
        disabled={mutation.isPending}
        className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {mutation.isPending ? 'Kaydediliyor...' : 'Kaporayı kaydet'}
      </button>
    </form>
  );
}
