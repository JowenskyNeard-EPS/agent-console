import { HealthResponseSchema, type HealthResponse } from '@console/shared';

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch('/api/health');
  if (!response.ok) {
    throw new Error(`Health request failed with status ${response.status}`);
  }

  const payload: unknown = await response.json();
  return HealthResponseSchema.parse(payload);
}
