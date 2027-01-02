import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Modal } from '../../components/Modal';
import { FormField } from '../../components/FormField';
import { customersApi } from '../../api/endpoints';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../utils/errors';

export function CustomerFormModal({ open, onClose, customer = null, onSuccess }) {
  const isEdit = Boolean(customer);
  const queryClient = useQueryClient();
  const { isHindi } = useI18n();
  const [sameAsBilling, setSameAsBilling] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      billingAddress: '',
      shippingAddress: '',
      taxId: '',
      notes: '',
    },
  });

  const billingValue = watch('billingAddress');

  useEffect(() => {
    if (!open) return;
    if (customer) {
      reset({
        name: customer.name || '',
        email: customer.email || '',
        phone: customer.phone || '',
        billingAddress: customer.billing_address || '',
        shippingAddress: customer.shipping_address || '',
        taxId: customer.tax_id || '',
        notes: customer.notes || '',
      });
      setSameAsBilling(
        Boolean(customer.billing_address && customer.billing_address === customer.shipping_address)
      );
    } else {
      reset({
        name: '',
        email: '',
        phone: '',
        billingAddress: '',
        shippingAddress: '',
        taxId: '',
        notes: '',
      });
      setSameAsBilling(false);
    }
  }, [open, customer, reset]);

  useEffect(() => {
    if (sameAsBilling) {
      setValue('shippingAddress', billingValue);
    }
  }, [sameAsBilling, billingValue, setValue]);

  const mutation = useMutation({
    mutationFn: (payload) =>
      isEdit ? customersApi.update(customer.id, payload) : customersApi.create(payload),
    onSuccess: (saved) => {
      toast.success(isEdit ? 'Customer updated' : 'Customer created');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      if (customer?.id) queryClient.invalidateQueries({ queryKey: ['customer', customer.id] });
      onSuccess?.(saved);
      onClose();
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
    },
  });

  const onSubmit = (values) => {
    mutation.mutate({
      name: values.name.trim(),
      email: values.email.trim() || null,
      phone: values.phone.trim() || null,
      billingAddress: values.billingAddress.trim() || null,
      shippingAddress: (sameAsBilling ? values.billingAddress : values.shippingAddress).trim() || null,
      taxId: values.taxId.trim() || null,
      notes: values.notes.trim() || null,
    });
  };

  return (
    <Modal
      open={open}
      onClose={mutation.isPending ? undefined : onClose}
      title={isEdit ? (isHindi ? `बदलें: ${customer.name}` : `Edit: ${customer.name}`) : (isHindi ? 'नया ग्राहक जोड़ें' : 'Add customer')}
      width="lg"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            label={isHindi ? 'नाम' : 'Name'}
            type="text"
            placeholder={isHindi ? 'उदा. अमित जनरल स्टोर' : 'e.g. Amit General Store'}
            error={errors.name?.message}
            {...register('name', {
              required: isHindi ? 'आवश्यक' : 'Required',
              maxLength: { value: 200, message: isHindi ? 'अधिकतम 200 अक्षर' : 'Max 200 characters' },
            })}
          />

          <FormField
            label={isHindi ? 'ईमेल' : 'Email'}
            type="email"
            placeholder="optional@example.com"
            error={errors.email?.message}
            {...register('email', {
              pattern: {
                value: /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                message: isHindi ? 'सही ईमेल पता दर्ज करें' : 'Enter a valid email address',
              },
            })}
          />

          <FormField
            label={isHindi ? 'फ़ोन नंबर' : 'Phone'}
            type="text"
            placeholder="+91 98765 43210"
            error={errors.phone?.message}
            {...register('phone', {
              maxLength: { value: 30, message: isHindi ? 'अधिकतम 30 अक्षर' : 'Max 30 characters' },
            })}
          />

          <FormField
            label={isHindi ? 'टैक्स / GST ID' : 'Tax / GST ID'}
            type="text"
            placeholder={isHindi ? 'वैकल्पिक GSTIN' : 'Optional GSTIN'}
            error={errors.taxId?.message}
            {...register('taxId', {
              maxLength: { value: 50, message: isHindi ? 'अधिकतम 50 अक्षर' : 'Max 50 characters' },
            })}
          />
        </div>

        <FormField
          label={isHindi ? 'बिलिंग पता' : 'Billing address'}
          as="textarea"
          rows={2}
          placeholder={isHindi ? 'वैकल्पिक बिलिंग पता' : 'Optional billing address'}
          error={errors.billingAddress?.message}
          {...register('billingAddress', {
            maxLength: { value: 500, message: isHindi ? 'अधिकतम 500 अक्षर' : 'Max 500 characters' },
          })}
        />

        <div>
          <label className="mb-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={sameAsBilling}
              onChange={(e) => setSameAsBilling(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
            />
            {isHindi ? 'शिपिंग = बिलिंग पता' : 'Shipping = Billing address'}
          </label>

          <FormField
            label={isHindi ? 'शिपिंग पता' : 'Shipping address'}
            as="textarea"
            rows={2}
            disabled={sameAsBilling}
            placeholder={isHindi ? 'वैकल्पिक शिपिंग पता' : 'Optional shipping address'}
            error={errors.shippingAddress?.message}
            {...register('shippingAddress', {
              maxLength: { value: 500, message: isHindi ? 'अधिकतम 500 अक्षर' : 'Max 500 characters' },
            })}
          />
        </div>

        <FormField
          label={isHindi ? 'नोट्स' : 'Notes'}
          as="textarea"
          rows={2}
          placeholder={isHindi ? 'वैकल्पिक नोट्स...' : 'Optional notes...'}
          error={errors.notes?.message}
          {...register('notes', {
            maxLength: { value: 2000, message: isHindi ? 'अधिकतम 2000 अक्षर' : 'Max 2000 characters' },
          })}
        />

        <div className="flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
          <button
            type="button"
            className="btn-secondary"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            {isHindi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button type="submit" className="btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? (isHindi ? 'सेव हो रहा है...' : 'Saving...') : (isHindi ? 'सेव करें' : 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
