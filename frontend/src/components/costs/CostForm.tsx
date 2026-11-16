import { useState } from 'react';
import { COST_CATEGORIES, type CostCategory, type CostPer, type NewCost } from '@/api/types';
import { useLanguage } from '@/contexts/LanguageContext';
import { groupDigits } from '@/utils/format';
import { Button } from '../ui/Button';
import { Field, inputClass, Segmented } from '../ui/Controls';
import { Dialog } from '../ui/Dialog';

interface CostFormProps {
  open: boolean;
  unit: string;
  onClose: () => void;
  onSubmit: (cost: NewCost) => Promise<void>;
}

const digits = (v: string) => Number(v.replace(/\D/g, '')) || 0;

/** Manual cost entry. `type` is derived from "per" — never asked (FRONTEND_GUIDE §6.3). */
export function CostForm({ open, unit, onClose, onSubmit }: CostFormProps) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CostCategory>('material');
  const [amount, setAmount] = useState(0);
  const [per, setPer] = useState<CostPer>('unit');
  const [batchSize, setBatchSize] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setName('');
    setCategory('material');
    setAmount(0);
    setPer('unit');
    setBatchSize(0);
    setError('');
  };

  const submit = async () => {
    if (name.trim().length < 1 || amount <= 0 || (per === 'batch' && batchSize <= 0)) {
      setError(t.costs.formInvalid);
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        category,
        amount,
        per,
        type: per === 'month' ? 'fixed' : 'variable',
        ...(per === 'batch' ? { batchSize } : {}),
      });
      reset();
      onClose();
    } catch {
      /* toast shown by the hook */
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.costs.add}
      closeLabel={t.common.close}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button loading={saving} onClick={submit}>
            {t.common.save}
          </Button>
        </div>
      }
    >
      <form
        className="space-y-4 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={t.costs.name}>
          <input data-autofocus className={inputClass} value={name} maxLength={120} placeholder={t.costs.namePlaceholder} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t.costs.category}>
          <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as CostCategory)}>
            {COST_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t.categories[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`${t.costs.amount}, ${t.meta.currency}`}>
          <input
            className={`${inputClass} num`}
            inputMode="numeric"
            value={amount ? groupDigits(amount) : ''}
            placeholder="0"
            onChange={(e) => setAmount(digits(e.target.value))}
          />
        </Field>
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">{t.costs.per}</span>
          <Segmented<CostPer>
            label={t.costs.per}
            value={per}
            onChange={setPer}
            options={[
              { value: 'unit', label: t.costs.perUnit(unit) },
              { value: 'batch', label: t.costs.perBatch },
              { value: 'month', label: t.costs.perMonth },
            ]}
          />
        </div>
        {per === 'batch' && (
          <Field label={`${t.costs.batchSize}, ${unit}`}>
            <input
              className={`${inputClass} num`}
              inputMode="numeric"
              value={batchSize ? groupDigits(batchSize) : ''}
              placeholder="200"
              onChange={(e) => setBatchSize(digits(e.target.value))}
            />
          </Field>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
