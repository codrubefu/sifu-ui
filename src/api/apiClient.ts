import { ApiClientError, apiHeaders, clearApiToken, endpoint, extractResponseErrorMessage, parseJsonResponse, unwrapApiPayload, type ApiEnvelope } from './apiCore';
export { ApiClientError } from './apiCore';

async function requestJson(path: string, options: RequestInit): Promise<unknown> {
  const headers = apiHeaders(options);

  let response: Response;
  try {
    response = await fetch(endpoint(path), { ...options, headers });
  } catch {
    throw new ApiClientError('Nu se poate conecta la API. Verifica daca serverul Laravel ruleaza.', 0);
  }

  const payload = await parseJsonResponse(response);

  if (!response.ok) {
    if (response.status === 401) clearApiToken();
    const envelope = payload as ApiEnvelope<unknown> | null;
    throw new ApiClientError(extractResponseErrorMessage(response, payload, `Cererea a esuat (${response.status}).`), response.status, envelope?.errors);
  }

  return payload;
}

export async function apiClient<T>(path: string, options: RequestInit = {}) {
  return unwrapApiPayload<T>(await requestJson(path, options) as T | ApiEnvelope<T>);
}

/**
 * Same transport as `apiClient`, but returns the response body without unwrapping `data`,
 * so paginated lists keep their `meta` / `links`.
 */
export async function apiClientRaw<T>(path: string, options: RequestInit = {}) {
  return await requestJson(path, options) as T;
}
