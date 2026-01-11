'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  Container,
  Box,
  Card,
  CardContent,
  TextField,
  Button,
  Typography,
  Alert,
  CircularProgress,
  AppBar,
  Toolbar,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
} from '@mui/material'
import {
  Code,
  CheckCircle,
  Cancel,
} from '@mui/icons-material'
import { ThemeToggle } from '../../components/ThemeToggle'

export default function ChangePasswordPage() {
  const router = useRouter()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [passwordRequirements, setPasswordRequirements] = useState({
    minLength: false,
    hasUpper: false,
    hasLower: false,
    hasNumber: false,
    hasSpecial: false,
  })

  useEffect(() => {
    setPasswordRequirements({
      minLength: newPassword.length >= 8,
      hasUpper: /[A-Z]/.test(newPassword),
      hasLower: /[a-z]/.test(newPassword),
      hasNumber: /\d/.test(newPassword),
      hasSpecial: /[!@#$%^&*(),.?":{}|<>]/.test(newPassword),
    })
  }, [newPassword])

  const validatePassword = () => {
    if (newPassword.length < 8) {
      return 'Пароль должен содержать минимум 8 символов'
    }
    if (!/[A-Z]/.test(newPassword)) {
      return 'Пароль должен содержать хотя бы одну заглавную букву'
    }
    if (!/[a-z]/.test(newPassword)) {
      return 'Пароль должен содержать хотя бы одну строчную букву'
    }
    if (!/\d/.test(newPassword)) {
      return 'Пароль должен содержать хотя бы одну цифру'
    }
    if (newPassword === currentPassword) {
      return 'Новый пароль должен отличаться от текущего'
    }
    if (newPassword !== confirmPassword) {
      return 'Пароли не совпадают'
    }
    return null
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    const validationError = validatePassword()
    if (validationError) {
      setError(validationError)
      return
    }

    setLoading(true)

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/auth/change-password`, {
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
        setError(data.message || 'Ошибка при смене пароля')
        setLoading(false)
        return
      }

      if (data.access_token) {
        localStorage.setItem('access_token', data.access_token)
      }

      router.push('/')
    } catch (err) {
      setError('Ошибка подключения к серверу')
      setLoading(false)
    }
  }

  const allRequirementsMet = Object.values(passwordRequirements).every(Boolean)
  const passwordsMatch = newPassword === confirmPassword || confirmPassword === ''

  return (
    <>
      <AppBar position="static" elevation={0}>
        <Toolbar>
          <Code sx={{ mr: 2 }} />
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            VSCode Farm
          </Typography>
          <ThemeToggle />
        </Toolbar>
      </AppBar>

      <Container maxWidth="sm">
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 'calc(100vh - 64px)',
            py: 4,
          }}
        >
          <Card sx={{ width: '100%', maxWidth: 500 }}>
            <CardContent sx={{ p: 4 }}>
              <Box sx={{ textAlign: 'center', mb: 3 }}>
                <Typography variant="h4" component="h1" gutterBottom>
                  Смена пароля
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Это ваш первый вход. Пожалуйста, измените временный пароль на постоянный.
                </Typography>
              </Box>

              {error && (
                <Alert severity="error" sx={{ mb: 3 }}>
                  {error}
                </Alert>
              )}

              <Box component="form" onSubmit={handleSubmit}>
                <TextField
                  fullWidth
                  label="Текущий пароль"
                  type="password"
                  id="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  disabled={loading}
                  margin="normal"
                  autoFocus
                />

                <TextField
                  fullWidth
                  label="Новый пароль"
                  type="password"
                  id="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                  disabled={loading}
                  margin="normal"
                />

                {newPassword && (
                  <Box sx={{ mt: 2, mb: 2 }}>
                    <List dense>
                      <ListItem>
                        <ListItemIcon>
                          {passwordRequirements.minLength ? (
                            <CheckCircle color="success" fontSize="small" />
                          ) : (
                            <Cancel color="error" fontSize="small" />
                          )}
                        </ListItemIcon>
                        <ListItemText primary="Минимум 8 символов" />
                      </ListItem>
                      <ListItem>
                        <ListItemIcon>
                          {passwordRequirements.hasUpper ? (
                            <CheckCircle color="success" fontSize="small" />
                          ) : (
                            <Cancel color="error" fontSize="small" />
                          )}
                        </ListItemIcon>
                        <ListItemText primary="Заглавная буква" />
                      </ListItem>
                      <ListItem>
                        <ListItemIcon>
                          {passwordRequirements.hasLower ? (
                            <CheckCircle color="success" fontSize="small" />
                          ) : (
                            <Cancel color="error" fontSize="small" />
                          )}
                        </ListItemIcon>
                        <ListItemText primary="Строчная буква" />
                      </ListItem>
                      <ListItem>
                        <ListItemIcon>
                          {passwordRequirements.hasNumber ? (
                            <CheckCircle color="success" fontSize="small" />
                          ) : (
                            <Cancel color="error" fontSize="small" />
                          )}
                        </ListItemIcon>
                        <ListItemText primary="Цифра" />
                      </ListItem>
                      <ListItem>
                        <ListItemIcon>
                          {passwordRequirements.hasSpecial ? (
                            <CheckCircle color="success" fontSize="small" />
                          ) : (
                            <Cancel color="error" fontSize="small" />
                          )}
                        </ListItemIcon>
                        <ListItemText primary="Специальный символ" />
                      </ListItem>
                    </List>
                  </Box>
                )}

                <TextField
                  fullWidth
                  label="Подтверждение пароля"
                  type="password"
                  id="confirm-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                  disabled={loading}
                  margin="normal"
                  error={confirmPassword !== '' && newPassword !== confirmPassword}
                  helperText={
                    confirmPassword !== '' && newPassword !== confirmPassword
                      ? 'Пароли не совпадают'
                      : ''
                  }
                />

                <Button
                  type="submit"
                  fullWidth
                  variant="contained"
                  size="large"
                  disabled={loading || !allRequirementsMet || !passwordsMatch}
                  sx={{ mt: 3 }}
                >
                  {loading ? <CircularProgress size={24} /> : 'Изменить пароль'}
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Box>
      </Container>
    </>
  )
}
