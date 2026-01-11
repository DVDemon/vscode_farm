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
  Grid,
  Avatar,
  IconButton,
  Menu,
  MenuItem,
  Chip,
} from '@mui/material'
import {
  Code,
  Add,
  History,
  Settings,
  AdminPanelSettings,
  Logout,
  Person,
} from '@mui/icons-material'
import { getCurrentUser, logout } from '../lib/api'
import { ThemeToggle } from '../components/ThemeToggle'

export default function Home() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null)

  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem('access_token')
      if (!token) {
        router.push('/login')
        return
      }

      try {
        const userData = await getCurrentUser()
        if (!userData) {
          router.push('/login')
          return
        }
        setUser(userData)
      } catch {
        router.push('/login')
      } finally {
        setLoading(false)
      }
    }

    checkAuth()
  }, [router])

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget)
  }

  const handleMenuClose = () => {
    setAnchorEl(null)
  }

  const handleLogout = () => {
    logout()
    handleMenuClose()
    router.push('/login')
  }

  if (loading) {
    return (
      <Box
        display="flex"
        justifyContent="center"
        alignItems="center"
        minHeight="100vh"
      >
        <Typography>Загрузка...</Typography>
      </Box>
    )
  }

  if (!user) {
    return null
  }

  return (
    <>
      <AppBar position="static" elevation={0}>
        <Toolbar>
          <Code sx={{ mr: 2 }} />
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            VSCode Farm
          </Typography>
          <ThemeToggle />
          <IconButton
            size="large"
            edge="end"
            color="inherit"
            onClick={handleMenuOpen}
            sx={{ ml: 2 }}
          >
            <Avatar sx={{ width: 32, height: 32, bgcolor: 'secondary.main' }}>
              {user.username.charAt(0).toUpperCase()}
            </Avatar>
          </IconButton>
          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleMenuClose}
          >
            <MenuItem disabled>
              <Person sx={{ mr: 1 }} />
              {user.username}
            </MenuItem>
            {user.role === 'admin' && (
              <MenuItem onClick={() => { router.push('/admin'); handleMenuClose(); }}>
                <AdminPanelSettings sx={{ mr: 1 }} />
                Админ-панель
              </MenuItem>
            )}
            <MenuItem onClick={() => { router.push('/settings'); handleMenuClose(); }}>
              <Settings sx={{ mr: 1 }} />
              Настройки
            </MenuItem>
            <MenuItem onClick={handleLogout}>
              <Logout sx={{ mr: 1 }} />
              Выход
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
        <Box sx={{ mb: 4 }}>
          <Typography variant="h4" component="h1" gutterBottom>
            Добро пожаловать, {user.username}!
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Управляйте своими рабочими местами и контейнерами
          </Typography>
        </Box>

        <Grid container spacing={3}>
          <Grid item xs={12} md={8}>
            <Card>
              <CardContent>
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
                  <Typography variant="h5" component="h2">
                    Мои рабочие места
                  </Typography>
                  <Chip
                    label={user.role === 'admin' ? 'Администратор' : 'Пользователь'}
                    color={user.role === 'admin' ? 'secondary' : 'default'}
                    size="small"
                  />
                </Box>
                <Typography variant="body2" color="text.secondary" paragraph>
                  Создавайте и управляйте контейнерами VS Code для ваших проектов
                </Typography>
                <Box sx={{ mt: 3, display: 'flex', gap: 2 }}>
                  <Button
                    variant="contained"
                    startIcon={<Code />}
                    onClick={() => router.push('/sessions')}
                  >
                    Перейти к рабочим местам
                  </Button>
                  <Button
                    variant="outlined"
                    startIcon={<Add />}
                    onClick={() => router.push('/sessions/create')}
                  >
                    Создать новое
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" component="h3" gutterBottom>
                  Быстрые действия
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 2 }}>
                  <Button
                    variant="outlined"
                    fullWidth
                    startIcon={<History />}
                    onClick={() => router.push('/sessions/history')}
                  >
                    История сессий
                  </Button>
                  <Button
                    variant="outlined"
                    fullWidth
                    startIcon={<Settings />}
                    onClick={() => router.push('/settings')}
                  >
                    Настройки
                  </Button>
                  {user.role === 'admin' && (
                    <Button
                      variant="outlined"
                      fullWidth
                      color="secondary"
                      startIcon={<AdminPanelSettings />}
                      onClick={() => router.push('/admin')}
                    >
                      Админ-панель
                    </Button>
                  )}
                </Box>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Container>
    </>
  )
}
