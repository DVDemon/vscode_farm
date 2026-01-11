'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Container,
  AppBar,
  Toolbar,
  Typography,
  Button,
  Box,
  Card,
  CardContent,
  TextField,
  Alert,
  CircularProgress,
  IconButton,
  FormControlLabel,
  Checkbox,
  Chip,
} from '@mui/material'
import {
  Code,
  ArrowBack,
  VpnKey,
  CheckCircle,
  Cancel,
} from '@mui/icons-material'
import { getCurrentUser } from '../../lib/api'
import { ThemeToggle } from '../../components/ThemeToggle'

interface SSHKeyInfo {
  has_ssh_key: boolean
  ssh_key_updated_at: string | null
  key_type?: string
  key_preview?: string
}

export default function SettingsPage() {
  const router = useRouter()
  const [sshKey, setSshKey] = useState('')
  const [providers, setProviders] = useState<string[]>([])
  const [sshKeyInfo, setSshKeyInfo] = useState<SSHKeyInfo | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<string | null>(null)

  useEffect(() => {
    checkAuthAndLoadSSHKey()
  }, [])

  const checkAuthAndLoadSSHKey = async () => {
    const user = await getCurrentUser()
    if (!user) {
      router.push('/login')
      return
    }
    loadSSHKeyInfo()
  }

  const loadSSHKeyInfo = async () => {
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/profile/ssh-key`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (response.ok) {
        const data = await response.json()
        setSshKeyInfo(data)
        if (data.key_preview) {
          setSshKey(data.key_preview)
        }
      }
    } catch (err) {
      console.error('Ошибка загрузки SSH ключа:', err)
    }
  }

  const validateSSHKey = (key: string): boolean => {
    const sshKeyPatterns = [
      /^ssh-rsa /,
      /^ssh-ed25519 /,
      /^ssh-dss /,
      /^ecdsa-sha2-nistp256 /,
      /^ecdsa-sha2-nistp384 /,
      /^ecdsa-sha2-nistp521 /,
    ]
    return sshKeyPatterns.some(pattern => pattern.test(key.trim()))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!validateSSHKey(sshKey)) {
      setError('Неверный формат SSH ключа. Убедитесь, что вы используете публичный ключ (начинается с ssh-rsa, ssh-ed25519 и т.д.)')
      return
    }

    if (providers.length === 0) {
      setError('Выберите хотя бы одного провайдера (GitHub или GitLab)')
      return
    }

    setLoading(true)

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/profile/ssh-key`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          ssh_public_key: sshKey.trim(),
          providers: providers,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Ошибка сохранения SSH ключа')
      }

      setSuccess('SSH ключ успешно сохранен')
      loadSSHKeyInfo()
    } catch (err: any) {
      setError(err.message || 'Ошибка сохранения SSH ключа')
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (provider: string) => {
    setVerifying(true)
    setVerifyResult(null)

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/profile/ssh-key/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({ provider }),
      })

      const data = await response.json()
      setVerifyResult(data.message || (data.status === 'success' ? 'Ключ работает корректно' : 'Ошибка проверки'))
    } catch (err: any) {
      setVerifyResult('Ошибка проверки ключа')
    } finally {
      setVerifying(false)
    }
  }

  return (
    <>
      <AppBar position="static" elevation={0}>
        <Toolbar>
          <IconButton
            edge="start"
            color="inherit"
            onClick={() => router.push('/')}
            sx={{ mr: 2 }}
          >
            <ArrowBack />
          </IconButton>
          <Code sx={{ mr: 2 }} />
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            Настройки
          </Typography>
          <ThemeToggle />
        </Toolbar>
      </AppBar>

      <Container maxWidth="md" sx={{ mt: 4, mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Настройки
        </Typography>

        <Card sx={{ mt: 3 }}>
          <CardContent>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
              <VpnKey sx={{ mr: 2, fontSize: 32 }} color="primary" />
              <Typography variant="h5" component="h2">
                SSH ключи для доступа к репозиториям
              </Typography>
            </Box>

            {sshKeyInfo && (
              <Box sx={{ mb: 3, p: 2, bgcolor: 'background.default', borderRadius: 1 }}>
                <Typography variant="body2" gutterBottom>
                  <strong>Статус:</strong>{' '}
                  {sshKeyInfo.has_ssh_key ? (
                    <Chip
                      icon={<CheckCircle />}
                      label="Ключ настроен"
                      color="success"
                      size="small"
                    />
                  ) : (
                    <Chip
                      icon={<Cancel />}
                      label="Ключ не настроен"
                      color="warning"
                      size="small"
                    />
                  )}
                </Typography>
                {sshKeyInfo.ssh_key_updated_at && (
                  <Typography variant="body2" color="text.secondary">
                    <strong>Обновлен:</strong>{' '}
                    {new Date(sshKeyInfo.ssh_key_updated_at).toLocaleString('ru-RU')}
                  </Typography>
                )}
              </Box>
            )}

            {error && (
              <Alert severity="error" sx={{ mb: 3 }}>
                {error}
              </Alert>
            )}
            {success && (
              <Alert severity="success" sx={{ mb: 3 }}>
                {success}
              </Alert>
            )}
            {verifyResult && (
              <Alert
                severity={verifyResult.includes('корректно') ? 'success' : 'error'}
                sx={{ mb: 3 }}
              >
                {verifyResult}
              </Alert>
            )}

            <Box component="form" onSubmit={handleSubmit}>
              <TextField
                fullWidth
                label="Публичный SSH ключ"
                multiline
                rows={6}
                value={sshKey}
                onChange={(e) => setSshKey(e.target.value)}
                placeholder="ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAB..."
                required
                disabled={loading}
                margin="normal"
                helperText="Поддерживаемые форматы: RSA, ED25519, DSA, ECDSA. Обычно находится в файле ~/.ssh/id_rsa.pub или ~/.ssh/id_ed25519.pub"
              />

              <Box sx={{ mt: 2, mb: 3 }}>
                <Typography variant="body2" gutterBottom>
                  Провайдеры
                </Typography>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={providers.includes('github')}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setProviders([...providers, 'github'])
                        } else {
                          setProviders(providers.filter(p => p !== 'github'))
                        }
                      }}
                    />
                  }
                  label="GitHub"
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={providers.includes('gitlab')}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setProviders([...providers, 'gitlab'])
                        } else {
                          setProviders(providers.filter(p => p !== 'gitlab'))
                        }
                      }}
                    />
                  }
                  label="GitLab"
                />
              </Box>

              <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={loading}
                  startIcon={loading ? <CircularProgress size={20} /> : <VpnKey />}
                >
                  {loading ? 'Сохранение...' : 'Сохранить SSH ключ'}
                </Button>
                {sshKeyInfo?.has_ssh_key && (
                  <>
                    <Button
                      variant="outlined"
                      onClick={() => handleVerify('github')}
                      disabled={verifying}
                    >
                      Проверить GitHub
                    </Button>
                    <Button
                      variant="outlined"
                      onClick={() => handleVerify('gitlab')}
                      disabled={verifying}
                    >
                      Проверить GitLab
                    </Button>
                  </>
                )}
              </Box>
            </Box>
          </CardContent>
        </Card>
      </Container>
    </>
  )
}
