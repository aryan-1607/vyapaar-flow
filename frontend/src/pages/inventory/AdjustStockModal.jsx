import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Modal } from '../../components/Modal';
import { FormField } from '../../components/FormField';
import { inventoryApi } from '../../api/endpoints';
import { getErrorMessage } from '../../utils/errors';

export function AdjustStockModal({ open, onClose, product }) {
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: {
      type: 'ADJUSTMENT',
      delta: '',
      note: '',
    },
  });

  useEffect(() => {
    if (open) {
      reset({ type: 'ADJUSTMENT', delta: '', note: '' });
    }
  }, [open, product?.id, reset]);

  const type = watch('type');
  const deltaRaw = watch('delta');
  const parsedDelta = Number(deltaRaw);
  const hasValidNum = deltaRaw !== '' && Number.isInteger(parsedDelta);
  const currentOnHand = product?.on_hand ?? 0;
  const projected = hasValidNum ? currentOnHand + parsedDelta : currentOnHand;

  const mutation = useMutation({
    mutationFn: (payload) => inventoryApi.adjust(payload),
    onSuccess: () => {
      toast.success('Stock updated');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product', product.id] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['ai-reorder'] });
      onClose();
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
    },
  });

  const onSubmit = (values) => {
    if (!product) return;
    mutation.mutate({
      productId: product.id,
      type: values.type,
      delta: Number(values.delta),
      note: values.note.trim(),
    });
  };

  return (
    <Modal
      open={open}
      onClose={mutation.isPending ? undefined : onClose}
      title={`Adjust stock: ${product?.name || ''}`}
      width="sm"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          label="Type"
          as="select"
          error={errors.type?.message}
          {...register('type', { required: 'Required' })}
        >
          <option value="ADJUSTMENT">Adjustment (count correction)</option>
          <option value="PURCHASE_IN">Purchase In (stock received)</option>
          <option value="DAMAGE">Damage</option>
        </FormField>

        <FormField
          label="Change (+/-)"
          type="number"
          step="1"
          placeholder={type === 'DAMAGE' ? '-3' : type === 'PURCHASE_IN' ? '10' : '-2 or +5'}
          error={errors.delta?.message}
          {...register('delta', {
            required: 'Required',
            validate: (val) => {
              const n = Number(val);
              if (!Number.isInteger(n) || n === 0) return 'Enter a non-zero integer';
              if (type === 'PURCHASE_IN' && n < 0) return 'Purchase In requires a positive number';
              if (type === 'DAMAGE' && n > 0) return 'Damage requires a negative number (e.g. -3)';
              return true;
            },
          })}
        />

        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-sm">
          <span className="text-slate-600 dark:text-slate-400">Preview: </span>
          <span className="font-medium text-slate-900 dark:text-slate-100">Current {currentOnHand}</span>
          <span className="mx-1.5 text-slate-400 dark:text-slate-500">→</span>
          <span className={`font-semibold ${projected < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>
            After {projected}
          </span>
          {projected < 0 && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">Stock cannot go below 0.</p>
          )}
        </div>

        <FormField
          label="Reason / note"
          type="text"
          placeholder="e.g. Supplier delivery, damaged in transit"
          error={errors.note?.message}
          {...register('note', {
            required: 'Required',
            minLength: { value: 3, message: 'At least 3 characters' },
          })}
        />

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={mutation.isPending || (hasValidNum && projected < 0)}
          >
            {mutation.isPending ? 'Saving...' : 'Save adjustment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
