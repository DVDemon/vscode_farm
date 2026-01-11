'use client'

export const dynamic = 'force-dynamic'

import { useState } from 'react'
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
} from '@mui/material'
import {
  Code,
  ArrowBack,
} from '@mui/icons-material'
import { getCurrentUser } from '../../../lib/api'
import { ThemeToggle } from '../../../components/ThemeToggle'

export default function CreateSessionPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [gitRepositoryUrl, setGitRepositoryUrl] = useState('')
  const [gitBranch, setGitBranch] = useState('main')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          name: name || undefined,
          git_repository_url: gitRepositoryUrl || undefined,
          git_branch: gitBranch,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Ошибка создания сессии')
      }

      router.push('/sessions')
    } catch (err: any) {
      setError(err.message || 'Ошибка создания сессии')
    } finally {
      setLoading(false)
    }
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
            Создать новое рабочее место
          </Typography>
          <ThemeToggle />
        </Toolbar>
      </AppBar>

      <Container maxWidth="md" sx={{ mt: 4, mb: 4 }}>
        <Card>
          <CardContent>
            <Typography variant="h5" component="h1" gutterBottom>
              Создать новое рабочее место
            </Typography>

            {error && (
              <Alert severity="error" sx={{ mb: 3 }}>
                {error}
              </Alert>
            )}

            <Box component="form" onSubmit={handleSubmit}>
              <TextField
                fullWidth
                label="Название рабочего места (опционально)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Мое рабочее место"
                disabled={loading}
                margin="normal"
              />

              <TextField
                fullWidth
                label="URL репозитория GitLab/GitHub (опционально)"
                type="url"
                value={gitRepositoryUrl}
                onChange={(e) => setGitRepositoryUrl(e.target.value)}
                placeholder="https://gitlab.com/user/repo.git или git@gitlab.com:user/repo.git"
                disabled={loading}
                margin="normal"
                helperText="Репозиторий будет автоматически клонирован в контейнер"
              />

              <TextField
                fullWidth
                label="Ветка для клонирования"
                value={gitBranch}
                onChange={(e) => setGitBranch(e.target.value)}
                placeholder="main"
                disabled={loading}
                margin="normal"
              />

              <Box sx={{ display: 'flex', gap: 2, mt: 3 }}>
                <Button
                  variant="outlined"
                  onClick={() => router.back()}
                  disabled={loading}
                >
                  Отмена
                </Button>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={loading}
                >
                  {loading ? <CircularProgress size={24} /> : 'Создать'}
                </Button>
              </Box>
            </Box>
          </CardContent>
        </Card>
      </Container>
    </>
  )
}
