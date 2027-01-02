import { createReducer } from '@/core/storage';
import type { TestHarness } from '@/core/testing';
import type { AddressesState } from '@/plugins/addresses';

export const REST_API_URL = 'http://192.0.2.7:5040/api/v1';

/** A stand-in `addresses` slice for a test of a plugin that reads where the REST API listens: by default the entry `rest-api:api` at `REST_API_URL`. */
export function registerAddresses(
  harness: TestHarness,
  addresses: Record<string, { url: string }> = { 'rest-api:api': { url: REST_API_URL } },
): void {
  harness.store.register<AddressesState>({
    name: 'addresses',
    initialState: addresses as unknown as AddressesState,
    persistent: false,
    reducer: createReducer<AddressesState>({}),
  });
}
