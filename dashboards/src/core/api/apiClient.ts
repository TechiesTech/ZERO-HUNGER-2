const isLocalHost =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

export const API_URL = isLocalHost
  ? `http://${window.location.hostname}:5000`
  : import.meta.env.VITE_API_URL || 'https://zero-hunger-2-kwfn.onrender.com';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function readResponse<T>(response: Response, failureLabel: string): Promise<T> {
  const responseText = await response.text();
  let payload: { message?: string } | undefined;
  if (responseText) {
    try {
      payload = JSON.parse(responseText) as { message?: string };
    } catch {
      payload = undefined;
    }
  }

  if (response.status === 401) {
    window.dispatchEvent(new Event('auth:unauthorized'));
  }
  if (!response.ok) {
    throw new ApiError(
      payload?.message || `${failureLabel} (${response.status})`,
      response.status
    );
  }

  return payload as T;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'include',
  });
  return readResponse<T>(response, 'Request failed');
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
  upload: async <T>(path: string, formData: FormData): Promise<T> => {
    const response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      body: formData,
      credentials: 'include',
    });
    return readResponse<T>(response, 'Upload failed');
  },
};
