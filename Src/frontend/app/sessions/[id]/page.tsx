'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState, useRef } from 'react'
import { useRouter, useParams } from 'next/navigation'
import {
  Container,
  AppBar,
  Toolbar,
  Typography,
  Button,
  Box,
  Card,
  CardContent,
  Alert,
  CircularProgress,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Chip,
  Grid,
  LinearProgress,
} from '@mui/material'
import {
  Code,
  ArrowBack,
  OpenInNew,
  Download,
  Delete,
  PlayArrow,
} from '@mui/icons-material'
import { getCurrentUser } from '../../../lib/api'
import { ThemeToggle } from '../../../components/ThemeToggle'

interface Session {
  id: string
  name: string
  status: string
  created_at: string
  code_server_url: string | null
  git_repository_url: string | null
  resource_usage?: {
    cpu_percent: number
    memory_mb: number
    disk_mb: number
  }
}

export default function SessionDetailPage() {
  const router = useRouter()
  const params = useParams()
  const sessionId = params.id as string
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [showDownloadDialog, setShowDownloadDialog] = useState(false)
  const [downloadPath, setDownloadPath] = useState('')
  const [containerReady, setContainerReady] = useState(false)
  const checkingContainerRef = useRef(false)

  useEffect(() => {
    checkAuthAndLoadSession()
  }, [sessionId])

  // Check container health for running/creating sessions
  useEffect(() => {
    if (!session || !session.code_server_url) return
    if (session.status !== 'running' && session.status !== 'creating') return
    if (containerReady) return

    let intervalId: NodeJS.Timeout | null = null

    const checkContainerHealth = async () => {
      if (checkingContainerRef.current) return false
      checkingContainerRef.current = true
      let isReady = false
      
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
        const token = localStorage.getItem('access_token')
        
        const response = await fetch(`${apiUrl}/api/v1/sessions/${sessionId}/health`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
          credentials: 'include',
        })

        if (response.ok) {
          const data = await response.json()
          isReady = data.ready
          if (isReady) {
            setContainerReady(true)
          }
        }
      } catch (err) {
        // Ignore errors, will retry on next interval
        isReady = false
      } finally {
        checkingContainerRef.current = false
      }
      
      return isReady
    }

    // Initial check
    checkContainerHealth().then(isReady => {
      if (isReady) return // Container is ready, no need for interval
      
      // Set up polling interval if container is not ready yet
      intervalId = setInterval(async () => {
        const isReady = await checkContainerHealth()
        if (isReady && intervalId) {
          clearInterval(intervalId)
          intervalId = null
        }
      }, 2000) // Check every 2 seconds
    })

    return () => {
      if (intervalId) {
        clearInterval(intervalId)
      }
    }
  }, [session?.id, session?.status, session?.code_server_url, sessionId])

  const checkAuthAndLoadSession = async () => {
    const user = await getCurrentUser()
    if (!user) {
      router.push('/login')
      return
    }
    loadSession()
  }

  const loadSession = async () => {
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/sessions/${sessionId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        throw new Error('Ошибка загрузки сессии')
      }

      const data = await response.json()
      setSession(data)
      // Reset container ready status when session is reloaded
      setContainerReady(false)
    } catch (err: any) {
      setError(err.message || 'Ошибка загрузки сессии')
    } finally {
      setLoading(false)
    }
  }

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const url = downloadPath 
        ? `${apiUrl}/api/v1/sessions/${sessionId}/download?path=${encodeURIComponent(downloadPath)}`
        : `${apiUrl}/api/v1/sessions/${sessionId}/download`
      
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        throw new Error('Ошибка создания архива')
      }

      const data = await response.json()
      
      if (data.download_url) {
        window.location.href = data.download_url
      }
      
      setShowDownloadDialog(false)
    } catch (err: any) {
      alert(err.message || 'Ошибка скачивания')
    } finally {
      setDownloading(false)
    }
  }

  const handleRestore = async () => {
    if (!session) return

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/sessions/${sessionId}/restore`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Ошибка восстановления сессии')
      }

      // Reload session data and reset container ready status
      setContainerReady(false)
      loadSession()
    } catch (err: any) {
      alert(err.message || 'Ошибка восстановления сессии')
    }
  }

  const handleDelete = async () => {
    if (!session) return
    
    if (!confirm(`Вы уверены, что хотите удалить сессию "${session.name || session.id}"? Это действие нельзя отменить.`)) {
      return
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/sessions/${sessionId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Ошибка удаления сессии')
      }

      router.push('/sessions')
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления сессии')
    }
  }

  const getStatusColor = (status: string): "default" | "primary" | "secondary" | "error" | "info" | "success" | "warning" => {
    switch (status) {
      case 'running':
        return 'success'
      case 'stopped':
        return 'default'
      case 'error':
        return 'error'
      case 'creating':
        return 'info'
      default:
        return 'default'
    }
  }

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress />
      </Box>
    )
  }

  if (error || !session) {
    return (
      <>
        <AppBar position="static" elevation={0}>
          <Toolbar>
            <IconButton
              edge="start"
              color="inherit"
              onClick={() => router.push('/sessions')}
              sx={{ mr: 2 }}
            >
              <ArrowBack />
            </IconButton>
            <Code sx={{ mr: 2 }} />
            <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
              Детали сессии
            </Typography>
            <ThemeToggle />
          </Toolbar>
        </AppBar>
        <Container maxWidth="md" sx={{ mt: 4 }}>
          <Alert severity="error">{error || 'Сессия не найдена'}</Alert>
          <Button
            variant="outlined"
            onClick={() => router.push('/sessions')}
            sx={{ mt: 2 }}
          >
            Вернуться к списку
          </Button>
        </Container>
      </>
    )
  }

  return (
    <>
      <AppBar position="static" elevation={0}>
        <Toolbar>
          <IconButton
            edge="start"
            color="inherit"
            onClick={() => router.push('/sessions')}
            sx={{ mr: 2 }}
          >
            <ArrowBack />
          </IconButton>
          <Code sx={{ mr: 2 }} />
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            {session.name || session.id}
          </Typography>
          <ThemeToggle />
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
        <Grid container spacing={3}>
          <Grid item xs={12} md={8}>
            <Card>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                  <Typography variant="h5" component="h2">
                    Информация о сессии
                  </Typography>
                  <Chip
                    label={session.status}
                    color={getStatusColor(session.status)}
                  />
                </Box>

                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Box>
                    <Typography variant="body2" color="text.secondary">
                      ID
                    </Typography>
                    <Typography variant="body1">{session.id}</Typography>
                  </Box>
                  <Box>
                    <Typography variant="body2" color="text.secondary">
                      Создана
                    </Typography>
                    <Typography variant="body1">
                      {new Date(session.created_at).toLocaleString('ru-RU')}
                    </Typography>
                  </Box>
                  {session.git_repository_url && (
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Репозиторий
                      </Typography>
                      <Typography variant="body1">{session.git_repository_url}</Typography>
                    </Box>
                  )}
                </Box>
              </CardContent>
            </Card>

            {session.resource_usage && (
              <Card sx={{ mt: 3 }}>
                <CardContent>
                  <Typography variant="h6" component="h3" gutterBottom>
                    Использование ресурсов
                  </Typography>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <Box>
                      <Typography variant="body2" color="text.secondary" gutterBottom>
                        CPU: {session.resource_usage.cpu_percent.toFixed(1)}%
                      </Typography>
                      <LinearProgress
                        variant="determinate"
                        value={session.resource_usage.cpu_percent}
                        sx={{ mt: 1 }}
                      />
                    </Box>
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Память: {session.resource_usage.memory_mb} MB
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Диск: {session.resource_usage.disk_mb} MB
                      </Typography>
                    </Box>
                  </Box>
                </CardContent>
              </Card>
            )}
          </Grid>

          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" component="h3" gutterBottom>
                  Действия
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {(session.status === 'running' || session.status === 'creating') && session.code_server_url && (
                    <>
                      {!containerReady && (
                        <Box sx={{ width: '100%', mb: 1 }}>
                          <LinearProgress sx={{ mb: 1 }} />
                          <Typography variant="caption" color="text.secondary">
                            Запуск контейнера...
                          </Typography>
                        </Box>
                      )}
                      <Button
                        variant="contained"
                        color="success"
                        fullWidth
                        startIcon={<OpenInNew />}
                        onClick={() => window.open(session.code_server_url!, '_blank')}
                        disabled={!containerReady}
                      >
                        Открыть в VS Code
                      </Button>
                    </>
                  )}
                  <Button
                    variant="contained"
                    fullWidth
                    startIcon={<Download />}
                    onClick={() => setShowDownloadDialog(true)}
                  >
                    Скачать проект
                  </Button>
                  {session.status === 'stopped' && (
                    <Button
                      variant="contained"
                      color="success"
                      fullWidth
                      startIcon={<PlayArrow />}
                      onClick={handleRestore}
                    >
                      Восстановить сессию
                    </Button>
                  )}
                  {(session.status === 'stopped' || session.status === 'error') && (
                    <Button
                      variant="outlined"
                      color="error"
                      fullWidth
                      startIcon={<Delete />}
                      onClick={handleDelete}
                    >
                      Удалить сессию
                    </Button>
                  )}
                </Box>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Container>

      <Dialog open={showDownloadDialog} onClose={() => setShowDownloadDialog(false)}>
        <DialogTitle>Скачать проект</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            label="Путь к файлу/директории"
            value={downloadPath}
            onChange={(e) => setDownloadPath(e.target.value)}
            placeholder="/app/workspace"
            margin="normal"
            helperText="Оставьте пустым для скачивания всего проекта. Укажите путь относительно /app/workspace"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowDownloadDialog(false)} disabled={downloading}>
            Отмена
          </Button>
          <Button
            onClick={handleDownload}
            variant="contained"
            disabled={downloading}
            startIcon={downloading ? <CircularProgress size={20} /> : <Download />}
          >
            {downloading ? 'Создание архива...' : 'Скачать'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
