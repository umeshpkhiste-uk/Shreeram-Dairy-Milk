import { Card, PageHeader } from '@/components/ui';
import { listCustomerAreas } from '@/lib/data/customers';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { BackButton } from '../../billing/[id]/back-button';
import { createCustomerAction } from '../actions';
import { CustomerForm } from '../customer-form';

export default async function NewCustomerPage() {
  const supabase = await createClient();
  const [milkTypes, workers, areas] = await Promise.all([
    listAllMilkTypes(supabase),
    listWorkers(supabase),
    listCustomerAreas(supabase),
  ]);

  return (
    <div>
      <div className="flex items-start gap-4">
        <BackButton fallbackHref="/customers" />
        <PageHeader title="Add customer" />
      </div>
      <Card>
        <CustomerForm
          milkTypes={milkTypes}
          workers={workers}
          areas={areas}
          action={createCustomerAction}
          submitLabel="Create customer"
        />
      </Card>
    </div>
  );
}
