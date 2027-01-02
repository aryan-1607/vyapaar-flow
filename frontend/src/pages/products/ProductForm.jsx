import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { inventoryApi, productsApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { can } from '../../utils/permissions';
import { getErrorMessage } from '../../utils/errors';
import { toNumber } from '../../utils/format';
import { PageHeader } from '../../components/PageHeader';
import { FormField } from '../../components/FormField';
import { Spinner } from '../../components/Spinner';

export function ProductForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { isHindi } = useI18n();
  const [submitting, setSubmitting] = useState(false);

  const allowed = can(user?.role, 'product:write');

  useEffect(() => {
    document.title = isEdit ? 'Edit Product — VyaparFlow' : 'New Product — VyaparFlow';
  }, [isEdit]);

  const {
    data: existing,
    isLoading: loadingProduct,
    error: loadError,
  } = useQuery({
    queryKey: ['product', id],
    queryFn: () => productsApi.get(id),
    enabled: isEdit && allowed,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: {
      sku: '',
      name: '',
      description: '',
      unit: 'pcs',
      reorderLevel: 0,
      costPrice: 0,
      sellPrice: 0,
      taxPct: 0,
      openingStock: 0,
    },
  });

  useEffect(() => {
    if (existing) {
      reset({
        sku: existing.sku || '',
        name: existing.name || '',
        description: existing.description || '',
        unit: existing.unit || 'pcs',
        reorderLevel: existing.reorder_level ?? 0,
        costPrice: toNumber(existing.cost_price),
        sellPrice: toNumber(existing.sell_price),
        taxPct: toNumber(existing.tax_pct),
      });
    }
  }, [existing, reset]);

  if (!allowed) {
    return <Navigate to="/403" replace />;
  }

  if (isEdit && loadingProduct) {
    return (
      <div className="flex justify-center py-16">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isEdit && loadError) {
    return (
      <div className="card border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 p-6 text-sm text-red-700 dark:text-red-300">
        {getErrorMessage(loadError)}
      </div>
    );
  }

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      const payload = {
        sku: values.sku.trim(),
        name: values.name.trim(),
        description: values.description ? values.description.trim() : '',
        unit: values.unit,
        reorderLevel: Number(values.reorderLevel || 0),
        costPrice: Number(values.costPrice || 0),
        sellPrice: Number(values.sellPrice || 0),
        taxPct: Number(values.taxPct || 0),
      };

      if (isEdit) {
        await productsApi.update(id, payload);
        toast.success('Product updated');
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['product', id] });
        queryClient.invalidateQueries({ queryKey: ['low-stock'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        navigate(`/products/${id}`);
      } else {
        const created = await productsApi.create(payload);
        const opening = Number(values.openingStock || 0);
        if (opening > 0) {
          try {
            await inventoryApi.adjust({
              productId: created.id,
              type: 'PURCHASE_IN',
              delta: opening,
              note: 'Opening stock',
            });
            toast.success('Product created');
          } catch (stockErr) {
            toast.error(
              `Product created, but opening stock could not be added (${getErrorMessage(stockErr)}). Please add it manually using Adjust stock.`
            );
          }
        } else {
          toast.success('Product created');
        }
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['product', created.id] });
        queryClient.invalidateQueries({ queryKey: ['movements'] });
        queryClient.invalidateQueries({ queryKey: ['low-stock'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        navigate(`/products/${created.id}`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={isEdit ? (isHindi ? `बदलें: ${existing?.name || 'सामान'}` : `Edit: ${existing?.name || 'Product'}`) : (isHindi ? 'नया सामान' : 'New Product')}
        subtitle={isEdit ? (isHindi ? 'सामान का विवरण अपडेट करें' : 'Update product details') : (isHindi ? 'अपने कैटलॉग में नया सामान जोड़ें' : 'Add a new product to your catalog')}
      />

      <form onSubmit={handleSubmit(onSubmit)} className="card p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField
            label={isHindi ? 'कोड (SKU)' : 'SKU'}
            type="text"
            placeholder="e.g. PEN-BLK-01"
            error={errors.sku?.message}
            {...register('sku', { required: isHindi ? 'आवश्यक' : 'Required', maxLength: { value: 64, message: isHindi ? 'अधिकतम 64 अक्षर' : 'Max 64 characters' } })}
          />

          <FormField
            label={isHindi ? 'नाम' : 'Name'}
            type="text"
            placeholder={isHindi ? 'उदा. जेल पेन ब्लैक' : 'e.g. Gel Pen Black'}
            error={errors.name?.message}
            {...register('name', { required: isHindi ? 'आवश्यक' : 'Required', maxLength: { value: 200, message: isHindi ? 'अधिकतम 200 अक्षर' : 'Max 200 characters' } })}
          />

          <FormField
            label={isHindi ? 'इकाई (Unit)' : 'Unit'}
            as="select"
            error={errors.unit?.message}
            {...register('unit', { required: isHindi ? 'आवश्यक' : 'Required' })}
          >
            <option value="pcs">pcs</option>
            <option value="kg">kg</option>
            <option value="box">box</option>
          </FormField>

          <FormField
            label={isHindi ? 'रीऑर्डर स्तर' : 'Reorder level'}
            type="number"
            min="0"
            step="1"
            hint={isHindi ? 'स्टॉक इस स्तर पर या इससे नीचे जाने पर अलर्ट' : 'Alert when stock falls to or below this level'}
            error={errors.reorderLevel?.message}
            {...register('reorderLevel', {
              min: { value: 0, message: isHindi ? '0 या अधिक होना चाहिए' : 'Must be 0 or greater' },
              validate: (v) => Number.isInteger(Number(v)) || (isHindi ? 'पूर्णांक होना चाहिए' : 'Must be an integer'),
            })}
          />

          <FormField
            label={isHindi ? 'लागत मूल्य (₹)' : 'Cost price (₹)'}
            type="number"
            min="0"
            max="9999999.99"
            step="0.01"
            error={errors.costPrice?.message}
            {...register('costPrice', {
              required: isHindi ? 'आवश्यक' : 'Required',
              min: { value: 0, message: isHindi ? '0 या अधिक होना चाहिए' : 'Must be 0 or greater' },
              max: { value: 9999999.99, message: isHindi ? '1,00,00,000 से कम होना चाहिए' : 'Must be less than 1,00,00,000' },
            })}
          />

          <FormField
            label={isHindi ? 'बिक्री मूल्य (₹)' : 'Selling price (₹)'}
            type="number"
            min="0"
            max="9999999.99"
            step="0.01"
            error={errors.sellPrice?.message}
            {...register('sellPrice', {
              required: isHindi ? 'आवश्यक' : 'Required',
              min: { value: 0, message: isHindi ? '0 या अधिक होना चाहिए' : 'Must be 0 or greater' },
              max: { value: 9999999.99, message: isHindi ? '1,00,00,000 से कम होना चाहिए' : 'Must be less than 1,00,00,000' },
            })}
          />

          <FormField
            label={isHindi ? 'टैक्स %' : 'Tax %'}
            type="number"
            min="0"
            max="100"
            step="0.01"
            error={errors.taxPct?.message}
            {...register('taxPct', {
              min: { value: 0, message: isHindi ? '0 से 100 के बीच होना चाहिए' : 'Must be between 0 and 100' },
              max: { value: 100, message: isHindi ? '0 से 100 के बीच होना चाहिए' : 'Must be between 0 and 100' },
            })}
          />

          {!isEdit && (
            <FormField
              label={isHindi ? 'शुरुआती स्टॉक' : 'Opening stock'}
              type="number"
              min="0"
              step="1"
              hint={isHindi ? 'स्टॉक लेजर में PURCHASE_IN प्रविष्टि के रूप में दर्ज' : 'Recorded as a PURCHASE_IN entry in the stock ledger'}
              error={errors.openingStock?.message}
              {...register('openingStock', {
                min: { value: 0, message: isHindi ? '0 या अधिक होना चाहिए' : 'Must be 0 or greater' },
                validate: (v) => Number.isInteger(Number(v)) || (isHindi ? 'पूर्णांक होना चाहिए' : 'Must be an integer'),
              })}
            />
          )}

          <div className="md:col-span-2">
            <FormField
              label={isHindi ? 'विवरण' : 'Description'}
              as="textarea"
              rows={3}
              placeholder={isHindi ? 'वैकल्पिक विवरण...' : 'Optional description...'}
              error={errors.description?.message}
              {...register('description', {
                maxLength: { value: 2000, message: isHindi ? 'अधिकतम 2000 अक्षर' : 'Max 2000 characters' },
              })}
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
          <button
            type="button"
            className="btn-secondary"
            disabled={submitting}
            onClick={() => navigate(-1)}
          >
            {isHindi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? (isHindi ? 'सेव हो रहा है...' : 'Saving...') : (isHindi ? 'सेव करें' : 'Save')}
          </button>
        </div>
      </form>
    </div>
  );
}
