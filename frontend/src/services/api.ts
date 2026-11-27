let csrf = ''
export function setCsrf(value: string) {
  csrf = value
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code)
  }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf,
        ...options.headers,
      },
    })
  } catch {
    throw new ApiError(0, 'network_error')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    if (response.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('pulse-session-expired'))
    throw new ApiError(
      response.status,
      typeof body.detail === 'string' ? body.detail : 'validation_error',
    )
  }
  return response.status === 204 ? (undefined as T) : response.json()
}
export const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
