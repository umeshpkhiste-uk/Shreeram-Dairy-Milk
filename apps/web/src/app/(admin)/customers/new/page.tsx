import { Card, PageHeader } from '@/components/ui';
import { listCustomerAreas } from '@/lib/data/customers';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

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
      <PageHeader back="/customers" title="Add customer" />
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
