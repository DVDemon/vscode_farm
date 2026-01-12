'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState, useRef } from 'react'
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
  CardActions,
  Chip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  CircularProgress,
  IconButton,
  Grid,
  LinearProgress,
} from '@mui/material'
import {
  Code,
  Add,
  PlayArrow,
  Stop,
  Info,
  ArrowBack,
  OpenInNew,
  Delete,
} from '@mui/icons-material'
import { getCurrentUser } from '../../lib/api'
import { ThemeToggle } from '../../components/ThemeToggle'

interface Session {
  id: string
  name: string
  status: 'creating' | 'running' | 'stopped' | 'error' | 'removed'
  created_at: string
  last_activity_at: string | null
  total_uptime_seconds: number
  code_server_url: string | null
  resource_usage?: {
    cpu_percent: number
    memory_mb: number
    disk_mb: number
  }
}

export default function SessionsPage() {
  const router = useRouter()
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [sortBy, setSortBy] = useState<string>('created_at')
  const [containerReady, setContainerReady] = useState<Record<string, boolean>>({})
  const checkingContainersRef = useRef<Record<string, boolean>>({})
  const containerReadyRef = useRef<Record<string, boolean>>({})

  useEffect(() => {
    checkAuthAndLoadSessions()
  }, [])

  // Sync ref with state
  useEffect(() => {
    containerReadyRef.current = { ...containerReady }
  }, [containerReady])

  // Check container health for running/creating sessions
  useEffect(() => {
    let intervalId: NodeJS.Timeout | null = null
    
    const checkContainerHealth = async (sessionId: string): Promise<boolean> => {
      if (checkingContainersRef.current[sessionId]) return containerReadyRef.current[sessionId] || false
      if (containerReadyRef.current[sessionId]) return true
      
      checkingContainersRef.current[sessionId] = true
      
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
          if (data.ready) {
            containerReadyRef.current[sessionId] = true
            setContainerReady(prev => ({ ...prev, [sessionId]: true }))
            return true
          }
        }
      } catch (err) {
        // Ignore errors, will retry on next interval
      } finally {
        delete checkingContainersRef.current[sessionId]
      }
      
      return false
    }

    const checkAllSessions = async () => {
      // Filter sessions that need checking
      const sessionsToCheck = sessions.filter(
        s => (s.status === 'running' || s.status === 'creating') && 
             s.code_server_url && 
             !containerReadyRef.current[s.id] &&
             !checkingContainersRef.current[s.id]
      )

      if (sessionsToCheck.length === 0) {
        // All sessions are ready or being checked, stop polling
        if (intervalId) {
          clearInterval(intervalId)
          intervalId = null
        }
        return
      }

      // Check all sessions in parallel
      await Promise.all(sessionsToCheck.map(session => checkContainerHealth(session.id)))
    }

    // Initial check
    checkAllSessions()

    // Set up polling interval
    intervalId = setInterval(() => {
      checkAllSessions()
    }, 2000) // Check every 2 seconds

    return () => {
      if (intervalId) {
        clearInterval(intervalId)
      }
    }
  }, [sessions])

  const checkAuthAndLoadSessions = async () => {
    const user = await getCurrentUser()
    if (!user) {
      router.push('/login')
      return
    }
    loadSessions()
  }

  const loadSessions = async () => {
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/sessions`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        throw new Error('Ошибка загрузки сессий')
      }

      const data = await response.json()
      setSessions(data.sessions || [])
      
      // Reset container ready status when sessions are reloaded
      setContainerReady({})
      containerReadyRef.current = {}
    } catch (err: any) {
      setError(err.message || 'Ошибка загрузки сессий')
    } finally {
      setLoading(false)
    }
  }

  const handleOpenSession = (sessionId: string, codeServerUrl: string | null) => {
    if (!codeServerUrl) {
      alert('Сессия не запущена')
      return
    }
    window.open(codeServerUrl, '_blank')
  }

  const handleStopSession = async (sessionId: string) => {
    if (!confirm('Вы уверены, что хотите остановить эту сессию? Данные будут сохранены.')) {
      return
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/sessions/${sessionId}/stop`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        throw new Error('Ошибка остановки сессии')
      }

      loadSessions()
    } catch (err: any) {
      alert(err.message || 'Ошибка остановки сессии')
    }
  }

  const handleRestoreSession = async (sessionId: string) => {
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

      loadSessions()
    } catch (err: any) {
      alert(err.message || 'Ошибка восстановления сессии')
    }
  }

  const handleDeleteSession = async (sessionId: string, sessionName: string) => {
    if (!confirm(`Вы уверены, что хотите удалить сессию "${sessionName || sessionId}"? Это действие нельзя отменить.`)) {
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

      loadSessions()
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления сессии')
    }
  }

  const formatUptime = (seconds: number) => {
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    return `${hours}ч ${minutes}м`
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('ru-RU')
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

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      creating: 'Создание',
      running: 'Запущена',
      stopped: 'Остановлена',
      error: 'Ошибка',
      removed: 'Удалена',
    }
    return labels[status] || status
  }

  const filteredSessions = sessions.filter(session => {
    if (filterStatus === 'all') return true
    return session.status === filterStatus
  })

  const sortedSessions = [...filteredSessions].sort((a, b) => {
    switch (sortBy) {
      case 'created_at':
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      case 'status':
        return a.status.localeCompare(b.status)
      case 'uptime':
        return b.total_uptime_seconds - a.total_uptime_seconds
      default:
        return 0
    }
  })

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
            Мои рабочие места
          </Typography>
          <ThemeToggle />
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4" component="h1">
            Рабочие места
          </Typography>
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={() => router.push('/sessions/create')}
          >
            Создать новое
          </Button>
        </Box>

        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel>Статус</InputLabel>
            <Select
              value={filterStatus}
              label="Статус"
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <MenuItem value="all">Все статусы</MenuItem>
              <MenuItem value="running">Запущенные</MenuItem>
              <MenuItem value="stopped">Остановленные</MenuItem>
              <MenuItem value="error">Ошибки</MenuItem>
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel>Сортировка</InputLabel>
            <Select
              value={sortBy}
              label="Сортировка"
              onChange={(e) => setSortBy(e.target.value)}
            >
              <MenuItem value="created_at">По дате создания</MenuItem>
              <MenuItem value="status">По статусу</MenuItem>
              <MenuItem value="uptime">По времени работы</MenuItem>
            </Select>
          </FormControl>
        </Box>

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        ) : sortedSessions.length === 0 ? (
          <Card>
            <CardContent sx={{ textAlign: 'center', py: 6 }}>
              <Typography variant="h6" color="text.secondary" gutterBottom>
                У вас нет активных сессий
              </Typography>
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={() => router.push('/sessions/create')}
                sx={{ mt: 2 }}
              >
                Создать новое рабочее место
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Grid container spacing={3}>
            {sortedSessions.map((session) => (
              <Grid item xs={12} md={6} key={session.id}>
                <Card>
                  <CardContent>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                      <Typography variant="h6" component="h3">
                        {session.name || session.id.substring(0, 8)}
                      </Typography>
                      <Chip
                        label={getStatusLabel(session.status)}
                        color={getStatusColor(session.status)}
                        size="small"
                      />
                    </Box>

                    <Box sx={{ mb: 2 }}>
                      <Typography variant="body2" color="text.secondary" gutterBottom>
                        <strong>Создана:</strong> {formatDate(session.created_at)}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" gutterBottom>
                        <strong>Время работы:</strong> {formatUptime(session.total_uptime_seconds)}
                      </Typography>
                      {session.resource_usage && (
                        <>
                          <Typography variant="body2" color="text.secondary" gutterBottom>
                            <strong>CPU:</strong> {session.resource_usage.cpu_percent.toFixed(1)}%
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            <strong>Память:</strong> {session.resource_usage.memory_mb}MB
                          </Typography>
                        </>
                      )}
                    </Box>
                    {(session.status === 'running' || session.status === 'creating') && session.code_server_url && (
                      <Box sx={{ width: '100%', mb: 1 }}>
                        {!containerReady[session.id] ? (
                          <>
                            <LinearProgress sx={{ mb: 1 }} />
                            <Typography variant="caption" color="text.secondary">
                              Запуск контейнера...
                            </Typography>
                          </>
                        ) : null}
                      </Box>
                    )}
                  </CardContent>
                  <CardActions>
                    {(session.status === 'running' || session.status === 'creating') && session.code_server_url && (
                      <Button
                        size="small"
                        variant="contained"
                        color="success"
                        startIcon={<OpenInNew />}
                        onClick={() => handleOpenSession(session.id, session.code_server_url)}
                        disabled={!containerReady[session.id]}
                      >
                        Открыть в VS Code
                      </Button>
                    )}
                    {session.status === 'running' && (
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        startIcon={<Stop />}
                        onClick={() => handleStopSession(session.id)}
                      >
                        Остановить
                      </Button>
                    )}
                    {session.status === 'stopped' && (
                      <Button
                        size="small"
                        variant="contained"
                        color="success"
                        startIcon={<PlayArrow />}
                        onClick={() => handleRestoreSession(session.id)}
                      >
                        Восстановить
                      </Button>
                    )}
                    {(session.status === 'stopped' || session.status === 'error') && (
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        startIcon={<Delete />}
                        onClick={() => handleDeleteSession(session.id, session.name || session.id)}
                      >
                        Удалить
                      </Button>
                    )}
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<Info />}
                      onClick={() => router.push(`/sessions/${session.id}`)}
                    >
                      Детали
                    </Button>
                  </CardActions>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </Container>
    </>
  )
}
