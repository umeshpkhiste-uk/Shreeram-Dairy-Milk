'use server';

import {
  customerFormSchema,
  customerProducts,
  errorMessage,
  type CustomerFormValues,
} from '@shreeram/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import {
  createCustomer,
  findActiveCustomersByMobileNumber,
  getCustomer,
  setCustomerProducts,
  setCustomerStatus,
  updateCustomer,
} from '@/lib/data/customers';
import { createClient } from '@/lib/supabase/server';

export type CustomerActionState = { error: string | null };

function parseFormValues(formData: FormData): unknown {
  const routeSequenceRaw = formData.get('routeSequence');
  const quantities = formData.getAll('dailyQuantity');
  const [first, ...extraProducts] = formData.getAll('milkTypeId').map((id, i) => ({
    milkTypeId: String(id),
    quantityMl: quantities[i] ? Number(quantities[i]) : undefined,
  }));
  return {
    fullName: String(formData.get('fullName') ?? ''),
    mobileNumber: String(formData.get('mobileNumber') ?? ''),
    email: String(formData.get('email') ?? ''),
    address: String(formData.get('address') ?? ''),
    locality: String(formData.get('locality') ?? ''),
    landmark: String(formData.get('landmark') ?? ''),
    assignedWorkerId: formData.get('assignedWorkerId') || null,
    routeId: formData.get('routeId') || null,
    routeSequence: routeSequenceRaw ? Number(routeSequenceRaw) : null,
    defaultDailyQuantityMl: first?.quantityMl,
    milkTypeId: first?.milkTypeId ?? '',
    extraProducts,
    preferredDeliveryWindow: String(formData.get('preferredDeliveryWindow') ?? ''),
    deliveryStartDate: String(formData.get('deliveryStartDate') ?? ''),
    notes: String(formData.get('notes') ?? ''),
    billingContactName: String(formData.get('billingContactName') ?? ''),
    billingContactPhone: String(formData.get('billingContactPhone') ?? ''),
    accountReference: String(formData.get('accountReference') ?? ''),
  };
}

function firstIssueMessage(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? 'Check the form for errors.';
}

export async function createCustomerAction(
  _prevState: CustomerActionState,
  formData: FormData,
): Promise<CustomerActionState> {
  const parsed = customerFormSchema.safeParse(parseFormValues(formData));
  if (!parsed.success) {
    return { error: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  let newCustomerId: string;
  try {
    const values = parsed.data as CustomerFormValues;
    const sameName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
    const sameMobile = await findActiveCustomersByMobileNumber(supabase, values.mobileNumber);
    if (sameMobile.some((c) => sameName(c.full_name) === sameName(values.fullName))) {
      return {
        error: `${values.fullName} with this mobile number is already a customer. Saving again would bill them twice.`,
      };
    }
    const customer = await createCustomer(supabase, values);
    newCustomerId = customer.id;
  } catch (err) {
    return { error: errorMessage(err, 'Failed to create customer.') };
  }

  // Outside the try/catch: redirect() throws internally, which must not be
  // caught and reported as a form error.
  revalidatePath('/customers');
  redirect(`/customers/${newCustomerId}`);
}

export async function updateCustomerAction(
  customerId: string,
  _prevState: CustomerActionState,
  formData: FormData,
): Promise<CustomerActionState> {
  const parsed = customerFormSchema.safeParse(parseFormValues(formData));
  if (!parsed.success) {
    return { error: firstIssueMessage(parsed.error) };
  }

  const supabase = await createClient();
  try {
    const values = parsed.data as CustomerFormValues;
    const current = await getCustomer(supabase, customerId);
    if (!current) return { error: 'Customer not found.' };
    const wanted = [
      { milkTypeId: values.milkTypeId, quantity: values.defaultDailyQuantityMl },
      ...values.extraProducts.map((p) => ({ milkTypeId: p.milkTypeId, quantity: p.quantityMl })),
    ];
    if (JSON.stringify(wanted) !== JSON.stringify(customerProducts(current))) {
      const from = String(formData.get('productsFrom') ?? '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        return { error: 'Choose the date the product or quantity change starts on.' };
      }
      await setCustomerProducts(supabase, customerId, values, from);
    }
    await updateCustomer(supabase, customerId, values);
    revalidatePath('/customers');
    revalidatePath(`/customers/${customerId}`);
  } catch (err) {
    return { error: errorMessage(err, 'Failed to update customer.') };
  }
  return { error: null };
}

export async function setCustomerStatusAction(
  customerId: string,
  status: 'active' | 'inactive',
): Promise<CustomerActionState> {
  const supabase = await createClient();
  try {
    await setCustomerStatus(supabase, customerId, status);
  } catch (err) {
    return { error: errorMessage(err, "Failed to change the customer's status.") };
  }
  revalidatePath('/customers');
  revalidatePath(`/customers/${customerId}`);
  return { error: null };
}
