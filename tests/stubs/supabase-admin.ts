/**
 * Test double for the service-role client, used ONLY by the route tests
 * (tests/tsconfig.stubs.json swaps it in for "@/lib/supabase/admin").
 * In-memory billing_customers plus a recorder for rpc() calls.
 */
export interface AdminState {
  /** user id -> Dodo customer id */
  customers: Map<string, string>;
  rpcCalls: { fn: string; args: Record<string, unknown> }[];
  /** What apply_subscription_event "returns", or an Error to make it fail. */
  rpcResult: { outcome: string; granted: number } | Error;
}

const g = globalThis as unknown as { __ADMIN?: AdminState };

export function adminState(): AdminState {
  g.__ADMIN ??= {
    customers: new Map(),
    rpcCalls: [],
    rpcResult: { outcome: "applied", granted: 30 },
  };
  return g.__ADMIN;
}

export function resetAdminState() {
  const s = adminState();
  s.customers.clear();
  s.rpcCalls.length = 0;
  s.rpcResult = { outcome: "applied", granted: 30 };
}

export function createAdminClient() {
  const state = adminState();
  return {
    from: (table: string) => {
      if (table !== "billing_customers") throw new Error(`unexpected table ${table}`);
      return {
        select: () => ({
          eq: (_col: string, userId: string) => ({
            maybeSingle: async () => {
              const id = state.customers.get(userId);
              return { data: id ? { dodo_customer_id: id } : null, error: null };
            },
          }),
        }),
        upsert: async (row: { user_id: string; dodo_customer_id: string }) => {
          if (!state.customers.has(row.user_id)) {
            state.customers.set(row.user_id, row.dodo_customer_id);
          }
          return { error: null };
        },
      };
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      if (state.rpcResult instanceof Error) {
        return { data: null, error: state.rpcResult };
      }
      return { data: [state.rpcResult], error: null };
    },
  };
}
