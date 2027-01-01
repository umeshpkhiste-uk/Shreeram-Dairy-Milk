/**
 * Hand-written to match supabase/migrations/20261028082301_stage2_schema.sql.
 * Keep in sync with the migrations. Once the Supabase CLI/MCP is reliably
 * reachable in this environment, this can be replaced by
 * `supabase gen types typescript --linked`.
 *
 * `Relationships: []` on every table is required by @supabase/postgrest-js's
 * `GenericTable` constraint even though we don't use embedded-resource
 * selects (see src/lib/api/workers.ts for why) — omitting it silently
 * collapses every Insert/Update/Row generic to `never`.
 */

export type UserRole = 'admin' | 'worker';
export type CustomerStatus = 'active' | 'inactive';
export type DeliveryStatus = 'completed' | 'partial' | 'missed' | 'skipped';
export type DeliveryEventType = 'created' | 'corrected';
export type BillStatus = 'draft' | 'finalized' | 'partially_paid' | 'paid' | 'voided';
export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'other';
export type ProductUnit = 'litre' | 'kg';
/** A product besides the customer's first one — ml or grams, see milk_types.unit. */
export type ExtraProduct = { milk_type_id: string; quantity_ml: number };
/** An item due on `first_day` and every second day after it, until `last_day` (null: until stopped). */
export type AlternateDays = { milk_type_id: string; first_day: string; last_day: string | null };
export type OrderStatus = 'active' | 'cancelled';
export type OrderPaymentStatus = 'unpaid' | 'paid';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: UserRole;
          full_name: string;
          phone: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>; // rows are created only by the handle_new_user trigger
        Update: Partial<{
          full_name: string;
          phone: string | null;
          role: UserRole;
          is_active: boolean;
        }>;
        Relationships: [];
      };
      routes: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          is_active?: boolean;
        };
        Update: Partial<{
          name: string;
          description: string | null;
          is_active: boolean;
        }>;
        Relationships: [];
      };
      workers: {
        Row: {
          id: string;
          route_id: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          route_id?: string | null;
          notes?: string | null;
        };
        Update: Partial<{
          route_id: string | null;
          notes: string | null;
        }>;
        Relationships: [];
      };
      worker_syncs: {
        Row: { worker_id: string; synced_at: string; sync_request: string | null };
        Insert: Record<string, never>; // written only by report_worker_sync
        Update: Record<string, never>;
        Relationships: [];
      };
      milk_types: {
        Row: {
          id: string;
          name: string;
          name_mr: string | null;
          unit: ProductUnit;
          default_price_paise: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          name_mr?: string | null;
          unit?: ProductUnit;
          default_price_paise: number;
          is_active?: boolean;
        };
        Update: Partial<{
          name: string;
          name_mr?: string | null;
          default_price_paise: number;
          is_active: boolean;
        }>;
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          name: string;
          name_mr: string | null;
          unit: ProductUnit;
          price_paise: number;
          is_active: boolean;
          /** The daily product type this item also is; set by the products_link_milk_type trigger. */
          milk_type_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          name_mr?: string | null;
          unit: ProductUnit;
          price_paise: number;
          is_active?: boolean;
        };
        Update: Partial<{
          name: string;
          name_mr?: string | null;
          unit: ProductUnit;
          price_paise: number;
          is_active: boolean;
        }>;
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          customer_id: string | null;
          walk_in_customer_name: string | null;
          worker_id: string;
          order_date: string;
          status: OrderStatus;
          payment_status: OrderPaymentStatus;
          payment_method: PaymentMethod | null;
          paid_at: string | null;
          notes: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>; // written only by create_order
        Update: Partial<{
          status: OrderStatus;
          worker_id: string;
          order_date: string;
          payment_status: OrderPaymentStatus;
          payment_method: PaymentMethod | null;
          paid_at: string | null;
        }>;
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string;
          quantity: number;
          price_paise: number;
          amount_paise: number;
          created_at: string;
        };
        Insert: Record<string, never>; // written only by create_order
        Update: Record<string, never>;
        Relationships: [];
      };
      customers: {
        Row: {
          id: string;
          full_name: string;
          mobile_number: string;
          email: string | null;
          address: string;
          locality: string | null;
          landmark: string | null;
          assigned_worker_id: string | null;
          route_id: string | null;
          route_sequence: number | null;
          status: CustomerStatus;
          default_daily_quantity_ml: number;
          milk_type_id: string;
          extra_products: ExtraProduct[];
          preferred_delivery_window: string | null;
          delivery_start_date: string;
          notes: string | null;
          billing_contact_name: string | null;
          billing_contact_phone: string | null;
          account_reference: string | null;
          created_at: string;
          updated_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          full_name: string;
          mobile_number: string;
          email?: string | null;
          address: string;
          locality?: string | null;
          landmark?: string | null;
          assigned_worker_id?: string | null;
          route_id?: string | null;
          route_sequence?: number | null;
          status?: CustomerStatus;
          default_daily_quantity_ml: number;
          milk_type_id: string;
          extra_products?: ExtraProduct[];
          preferred_delivery_window?: string | null;
          delivery_start_date?: string;
          notes?: string | null;
          billing_contact_name?: string | null;
          billing_contact_phone?: string | null;
          account_reference?: string | null;
        };
        Update: Partial<{
          full_name: string;
          mobile_number: string;
          email: string | null;
          address: string;
          locality: string | null;
          landmark: string | null;
          assigned_worker_id: string | null;
          route_id: string | null;
          route_sequence: number | null;
          status: CustomerStatus;
          default_daily_quantity_ml: number;
          milk_type_id: string;
          extra_products?: ExtraProduct[];
          preferred_delivery_window: string | null;
          delivery_start_date: string;
          notes: string | null;
          billing_contact_name: string | null;
          billing_contact_phone: string | null;
          account_reference: string | null;
        }>;
        Relationships: [];
      };
      customer_milk_rates: {
        Row: {
          id: string;
          customer_id: string;
          milk_type_id: string;
          price_paise: number;
          effective_from: string;
          effective_to: string | null;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          customer_id: string;
          milk_type_id: string;
          price_paise: number;
          effective_from: string;
          effective_to?: string | null;
        };
        Update: Partial<{
          effective_to: string | null;
        }>;
        Relationships: [];
      };
      business_settings: {
        Row: {
          id: true;
          business_name: string;
          tagline: string | null;
          contact_phone: string | null;
          contact_email: string | null;
          address: string | null;
          currency_code: string;
          timezone: string;
          upi_id: string | null;
          worker_sync_requested_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>;
        Update: Partial<{
          business_name: string;
          tagline: string | null;
          contact_phone: string | null;
          contact_email: string | null;
          address: string | null;
          currency_code: string;
          timezone: string;
          upi_id: string | null;
        }>;
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          actor_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string;
          before_data: Record<string, unknown> | null;
          after_data: Record<string, unknown> | null;
          created_at: string;
        };
        Insert: Record<string, never>; // written only by audit triggers
        Update: Record<string, never>;
        Relationships: [];
      };
      deliveries: {
        Row: {
          id: string;
          customer_id: string;
          worker_id: string | null;
          milk_type_id: string;
          delivery_date: string;
          scheduled_quantity_ml: number;
          delivered_quantity_ml: number;
          status: DeliveryStatus;
          reason: string | null;
          price_paise_snapshot: number;
          device_recorded_at: string;
          server_created_at: string;
          version: number;
          has_conflict: boolean;
          created_by: string | null;
          updated_at: string;
        };
        // Written only by the submit_delivery_event RPC — never inserted/updated directly.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      delivery_events: {
        Row: {
          id: string;
          delivery_id: string;
          customer_id: string;
          worker_id: string;
          event_type: DeliveryEventType;
          payload: Record<string, unknown>;
          device_recorded_at: string;
          server_received_at: string;
          applied: boolean;
          conflict: boolean;
        };
        Insert: Record<string, never>; // written only by submit_delivery_event
        Update: Record<string, never>;
        Relationships: [];
      };
      delivery_sync_receipts: {
        Row: {
          event_id: string;
          delivery_id: string;
          outcome: string;
          processed_at: string;
        };
        Insert: Record<string, never>; // written only by submit_delivery_event
        Update: Record<string, never>;
        Relationships: [];
      };
      monthly_bills: {
        Row: {
          id: string;
          customer_id: string;
          billing_month: string;
          bill_number: string;
          status: BillStatus;
          previous_outstanding_balance_paise: number;
          subtotal_paise: number;
          adjustments_total_paise: number;
          total_payable_paise: number;
          flagged_for_review: boolean;
          flagged_reason: string | null;
          sent_at: string | null;
          finalized_at: string | null;
          finalized_by: string | null;
          voided_at: string | null;
          void_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        // Written only by the billing RPCs — never inserted/updated directly.
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      bill_items: {
        Row: {
          id: string;
          bill_id: string;
          /** Null for a fixed day nobody recorded. */
          delivery_id: string | null;
          delivery_date: string;
          milk_type_id: string;
          quantity_ml: number;
          price_paise: number;
          amount_paise: number;
          voided: boolean;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      bill_adjustments: {
        Row: {
          id: string;
          bill_id: string;
          amount_paise: number;
          reason: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: Record<string, never>; // written only by add_bill_adjustment
        Update: Record<string, never>;
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          bill_id: string;
          customer_id: string;
          amount_paise: number;
          method: PaymentMethod;
          method_detail: string | null;
          transaction_reference: string | null;
          payment_date: string;
          notes: string | null;
          recorded_by: string | null;
          voided_at: string | null;
          void_reason: string | null;
          created_at: string;
        };
        Insert: Record<string, never>; // written only by record_payment/void_payment
        Update: Record<string, never>;
        Relationships: [];
      };
      payment_claims: {
        Row: {
          id: string;
          bill_id: string;
          amount_paise: number;
          transaction_reference: string;
          status: 'pending' | 'confirmed' | 'dismissed';
          created_at: string;
          resolved_at: string | null;
          resolved_by: string | null;
        };
        Insert: Record<string, never>; // written only by submit_/resolve_payment_claim
        Update: Record<string, never>;
        Relationships: [];
      };
      customer_products_history: {
        Row: {
          customer_id: string;
          effective_from: string;
          milk_type_id: string;
          default_daily_quantity_ml: number;
          extra_products: ExtraProduct[];
          set_at: string;
        };
        Insert: Record<string, never>; // written only by set_customer_products and the customers trigger
        Update: Record<string, never>;
        Relationships: [];
      };
      alternate_days: {
        Row: AlternateDays & { id: string; customer_id: string };
        Insert: Record<string, never>; // written only by admin_set_/admin_stop_alternate_days
        Update: Record<string, never>;
        Relationships: [];
      };
      sync_failures: {
        Row: {
          event_id: string;
          worker_id: string;
          payload: Record<string, unknown>;
          error: string;
          reported_at: string;
          dismissed_at: string | null;
        };
        Insert: Record<string, never>; // written only by report_/dismiss_sync_failure
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: {
      payment_list: {
        Row: {
          id: string;
          bill_id: string;
          customer_id: string;
          full_name: string;
          bill_number: string;
          amount_paise: number;
          method: PaymentMethod;
          transaction_reference: string | null;
          payment_date: string;
          created_at: string;
          undone: boolean;
        };
        Relationships: [];
      };
      customer_list: {
        Row: {
          id: string;
          full_name: string;
          mobile_number: string;
          locality: string | null;
          status: CustomerStatus;
          assigned_worker_id: string | null;
          milk_type_id: string;
          default_daily_quantity_ml: number;
          extra_products: ExtraProduct[];
          product_ids: string[];
          /** Unpaid on generated bills; below zero when paid in advance. */
          due_paise: number;
        };
        Relationships: [];
      };
      customer_areas: {
        Row: { locality: string };
        Relationships: [];
      };
    };
    Functions: {
      submit_delivery_event: {
        Args: {
          p_event_id: string;
          p_delivery_id: string;
          p_customer_id: string;
          p_milk_type_id: string;
          p_delivery_date: string;
          p_event_type: DeliveryEventType;
          p_status: DeliveryStatus;
          p_delivered_quantity_ml: number;
          p_reason: string | null;
          p_expected_version: number | null;
          p_device_recorded_at: string;
        };
        Returns: {
          applied: boolean;
          duplicate: boolean;
          conflict: boolean;
          outcome: string;
          delivery: Database['public']['Tables']['deliveries']['Row'] | null;
        };
      };
      admin_mark_delivery_skipped: {
        Args: { p_customer_id: string; p_delivery_date: string; p_reason: string };
        Returns: Database['public']['Tables']['deliveries']['Row'];
      };
      admin_unmark_delivery_skipped: {
        Args: { p_customer_id: string; p_from: string; p_to: string };
        Returns: number;
      };
      admin_set_alternate_days: {
        Args: { p_customer_id: string; p_milk_type_ids: string[]; p_from: string; p_to?: string };
        Returns: undefined;
      };
      admin_stop_alternate_days: {
        Args: { p_customer_id: string; p_milk_type_id: string; p_from: string };
        Returns: undefined;
      };
      delivered_products: {
        Args: { p_from: string; p_to: string; p_customer_id?: string };
        Returns: {
          customer_id: string;
          delivery_date: string;
          milk_type_id: string;
          quantity_ml: number;
          amount_paise: number;
          delivery_id: string | null;
        }[];
      };
      report_worker_sync: {
        Args: { p_request: string | null };
        Returns: undefined;
      };
      admin_sync_now: {
        Args: Record<string, never>;
        Returns: number;
      };
      worker_order_customers: {
        Args: Record<string, never>;
        Returns: { id: string; full_name: string; address: string }[];
      };
      worker_counted_days: {
        Args: { p_from: string; p_to: string; p_customer_id?: string };
        Returns: { customer_id: string; milk_type_id: string; quantity_ml: number; days: string[] }[];
      };
      admin_resolve_delivery_conflict: {
        Args: { p_delivery_id: string; p_event_id: string | null };
        Returns: Database['public']['Tables']['deliveries']['Row'];
      };
      create_draft_bill: {
        Args: { p_customer_id: string; p_billing_month: string };
        Returns: Database['public']['Tables']['monthly_bills']['Row'];
      };
      add_bill_adjustment: {
        Args: { p_bill_id: string; p_amount_paise: number; p_reason: string };
        Returns: Database['public']['Tables']['monthly_bills']['Row'];
      };
      void_bill: {
        Args: { p_bill_id: string; p_reason: string };
        Returns: Database['public']['Tables']['monthly_bills']['Row'];
      };
      cancel_draft_bill: {
        Args: { p_bill_id: string };
        Returns: undefined;
      };
      billing_list: {
        Args: { p_month: string };
        Returns: {
          customer_id: string;
          full_name: string;
          mobile_number: string;
          customer_status: CustomerStatus;
          bill_id: string | null;
          bill_number: string | null;
          /** 'none' when the customer has no bill for the month. */
          bill_status: BillStatus | 'none';
          flagged: boolean;
          charges_paise: number | null;
          total_paise: number | null;
          paid_paise: number | null;
          due_paise: number | null;
        }[];
      };
      billing_month_totals: {
        Args: { p_month: string };
        Returns: {
          customers: number;
          billed_customers: number;
          charges_paise: number;
          paid_paise: number;
          due_paise: number;
          charged_customers: number;
          paid_customers: number;
          due_customers: number;
        }[];
      };
      generate_all_drafts: {
        Args: { p_month: string; p_leave_out?: string[]; p_limit?: number };
        Returns: number;
      };
      confirm_bill_checked: {
        Args: { p_bill_id: string; p_difference_paise: number };
        Returns: undefined;
      };
      bills_to_check: {
        Args: { p_month: string };
        Returns: {
          bill_id: string;
          customer_id: string;
          full_name: string;
          normal_paise: number;
          charges_paise: number;
          started_on: string | null;
          not_delivered_days: number;
          extra_days: number;
          less_days: number;
          inactive: boolean;
        }[];
      };
      create_missing_bills: {
        Args: { p_month: string };
        Returns: number;
      };
      payment_totals: {
        /** Every month when null. */
        Args: { p_month: string | null };
        Returns: { method: PaymentMethod; payments: number; amount_paise: number; customer_ids: string[] }[];
      };
      delete_bill: {
        Args: { p_bill_id: string };
        Returns: undefined;
      };
      acknowledge_bill_flag: {
        Args: { p_bill_id: string };
        Returns: Database['public']['Tables']['monthly_bills']['Row'];
      };
      generate_bill: {
        Args: { p_bill_id: string };
        Returns: Database['public']['Tables']['monthly_bills']['Row'];
      };
      get_bill_document: {
        Args: { p_bill_id: string };
        /** BillPdfData (lib/pdf/bill-template), or null when there is no such bill to see. */
        Returns: Record<string, unknown> | null;
      };
      submit_payment_claim: {
        Args: { p_bill_id: string; p_amount_paise: number; p_transaction_reference: string };
        Returns: undefined;
      };
      set_customer_products: {
        Args: {
          p_customer_id: string;
          p_effective_from: string;
          p_milk_type_id: string;
          p_quantity_ml: number;
          p_extra_products: ExtraProduct[];
        };
        Returns: undefined;
      };
      apply_due_product_changes: { Args: Record<string, never>; Returns: undefined };
      report_sync_failure: {
        Args: { p_event_id: string; p_payload: Record<string, unknown>; p_error: string };
        Returns: undefined;
      };
      dismiss_sync_failure: { Args: { p_event_id: string }; Returns: undefined };
      set_customer_rate: {
        Args: {
          p_customer_id: string;
          p_milk_type_id: string;
          p_price_paise: number;
          p_effective_from: string;
        };
        Returns: undefined;
      };
      list_unbilled_months: {
        Args: { p_from: string; p_customer_id?: string };
        Returns: { customer_id: string; billing_month: string; amount_paise: number }[];
      };
      renew_payment_link: {
        Args: { p_bill_id: string };
        Returns: undefined;
      };
      resolve_payment_claim: {
        Args: { p_claim_id: string; p_received: boolean };
        Returns: undefined;
      };
      record_payment: {
        Args: {
          p_payment_id: string;
          p_bill_id: string;
          p_amount_paise: number;
          p_method: PaymentMethod;
          p_method_detail: string | null;
          p_transaction_reference: string | null;
          p_payment_date: string;
          p_notes: string | null;
        };
        Returns: {
          duplicate: boolean;
          bill: Database['public']['Tables']['monthly_bills']['Row'];
        };
      };
      void_payment: {
        Args: { p_payment_id: string; p_reason: string };
        Returns: Database['public']['Tables']['monthly_bills']['Row'];
      };
      create_order: {
        Args: {
          p_customer_id: string | null;
          p_worker_id: string;
          p_order_date: string;
          p_notes: string | null;
          p_items: { productId: string; quantity: number }[];
          p_walk_in_customer_name?: string | null;
        };
        Returns: Database['public']['Tables']['orders']['Row'];
      };
      update_order_items: {
        Args: {
          p_order_id: string;
          p_items: { productId: string; quantity: number }[];
        };
        Returns: Database['public']['Tables']['orders']['Row'];
      };
    };
    Enums: {
      user_role: UserRole;
      customer_status: CustomerStatus;
      delivery_status: DeliveryStatus;
      delivery_event_type: DeliveryEventType;
      bill_status: BillStatus;
      payment_method: PaymentMethod;
      product_unit: ProductUnit;
      order_status: OrderStatus;
      order_payment_status: OrderPaymentStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
