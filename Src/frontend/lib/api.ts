const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

export interface LoginResponse {
  access_token: string
  token_type: string
  must_change_password: boolean
  user: {
    id: number
    username: string
    role: string
  }
}

export interface ApiError {
  error: string
  message: string
  details?: Record<string, string[]>
}

export async function login(username: string, password: string): Promise<LoginResponse> {
  const response = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify({ username, password }),
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.message || 'Ошибка входа')
  }

  return data
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): Promise<{ message: string; access_token?: string }> {
  const token = localStorage.getItem('access_token')
  
  const response = await fetch(`${API_URL}/api/v1/auth/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    credentials: 'include',
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    }),
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.message || 'Ошибка при смене пароля')
  }

  return data
}

export async function getCurrentUser() {
  const token = localStorage.getItem('access_token')
  
  if (!token) {
    return null
  }

  try {
    const response = await fetch(`${API_URL}/api/v1/auth/me`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      credentials: 'include',
    })

    if (!response.ok) {
      // If unauthorized, clear token
      if (response.status === 401) {
        localStorage.removeItem('access_token')
      }
      return null
    }

    return await response.json()
  } catch {
    return null
  }
}

export function logout() {
  localStorage.removeItem('access_token')
  window.location.href = '/login'
}

export async function restoreSession(sessionId: string): Promise<{
  id: string
  status: string
  code_server_url: string | null
  message: string
}> {
  const token = localStorage.getItem('access_token')
  
  const response = await fetch(`${API_URL}/api/v1/sessions/${sessionId}/restore`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    credentials: 'include',
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.detail || data.message || 'Ошибка при восстановлении сессии')
  }

  return data
}
