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
  Alert,
  CircularProgress,
  IconButton,
  Tabs,
  Tab,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Switch,
  FormControlLabel,
} from '@mui/material'
import {
  Code,
  ArrowBack,
  AdminPanelSettings,
  Stop,
  Backup,
  Add,
  Edit,
  Delete,
  Person,
} from '@mui/icons-material'
import { getCurrentUser } from '../../lib/api'
import { ThemeToggle } from '../../components/ThemeToggle'

interface AdminSession {
  id: string
  name: string
  status: string
  user: {
    id: number
    username: string
  }
  created_at: string
  last_activity_at: string | null
  resource_usage?: {
    cpu_percent: number
    memory_mb: number
    disk_mb: number
  }
}

interface AdminUser {
  id: number
  username: string
  role: string
  email: string | null
  is_active: boolean
  created_at: string | null
  last_login_at: string | null
  must_change_password?: boolean
}

export default function AdminPage() {
  const router = useRouter()
  const [sessions, setSessions] = useState<AdminSession[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filterUser, setFilterUser] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [activeTab, setActiveTab] = useState<'sessions' | 'users' | 'config'>('sessions')
  
  // User management state
  const [userFilterRole, setUserFilterRole] = useState('all')
  const [userFilterActive, setUserFilterActive] = useState('all')
  const [userSearch, setUserSearch] = useState('')
  const [showUserDialog, setShowUserDialog] = useState(false)
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null)
  const [userFormData, setUserFormData] = useState({
    username: '',
    password: '',
    email: '',
    role: 'user',
    is_active: true,
    must_change_password: true,
  })
  const [userLoading, setUserLoading] = useState(false)

  useEffect(() => {
    checkAuthAndLoadData()
  }, [activeTab])

  const checkAuthAndLoadData = async () => {
    const user = await getCurrentUser()
    if (!user) {
      router.push('/login')
      return
    }
    if (user.role !== 'admin') {
      router.push('/')
      return
    }
    if (activeTab === 'sessions') {
      loadSessions()
    } else if (activeTab === 'users') {
      loadUsers()
    }
  }

  const loadSessions = async () => {
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/admin/sessions`, {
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
    } catch (err: any) {
      setError(err.message || 'Ошибка загрузки сессий')
    } finally {
      setLoading(false)
    }
  }

  const handleForceStop = async (sessionId: string, createBackup: boolean = false) => {
    if (!confirm('Вы уверены, что хотите принудительно остановить эту сессию?')) {
      return
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/admin/sessions/${sessionId}/force-stop`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({ create_backup: createBackup }),
      })

      if (!response.ok) {
        throw new Error('Ошибка остановки сессии')
      }

      loadSessions()
    } catch (err: any) {
      alert(err.message || 'Ошибка остановки сессии')
    }
  }

  const filteredSessions = sessions.filter(session => {
    if (filterStatus !== 'all' && session.status !== filterStatus) return false
    if (filterUser && !session.user.username.toLowerCase().includes(filterUser.toLowerCase())) return false
    return true
  })

  const loadUsers = async () => {
    setLoading(true)
    setError('')
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/admin/users`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        throw new Error('Ошибка загрузки пользователей')
      }

      const data = await response.json()
      setUsers(data.users || [])
    } catch (err: any) {
      setError(err.message || 'Ошибка загрузки пользователей')
    } finally {
      setLoading(false)
    }
  }

  const handleCreateUser = () => {
    setEditingUser(null)
    setUserFormData({
      username: '',
      password: '',
      email: '',
      role: 'user',
      is_active: true,
      must_change_password: true,
    })
    setShowUserDialog(true)
  }

  const handleEditUser = (user: AdminUser) => {
    setEditingUser(user)
    setUserFormData({
      username: user.username,
      password: '', // Don't pre-fill password
      email: user.email || '',
      role: user.role,
      is_active: user.is_active,
      must_change_password: user.must_change_password || false,
    })
    setShowUserDialog(true)
  }

  const handleSaveUser = async () => {
    setUserLoading(true)
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const url = editingUser
        ? `${apiUrl}/api/v1/admin/users/${editingUser.id}`
        : `${apiUrl}/api/v1/admin/users`
      
      const method = editingUser ? 'PUT' : 'POST'
      
      const body: any = {
        username: userFormData.username,
        email: userFormData.email || null,
        role: userFormData.role,
        is_active: userFormData.is_active,
        must_change_password: userFormData.must_change_password,
      }
      
      // Only include password if it's provided (for create) or if updating
      if (!editingUser || userFormData.password) {
        if (!userFormData.password && !editingUser) {
          throw new Error('Пароль обязателен при создании пользователя')
        }
        if (userFormData.password) {
          body.password = userFormData.password
        }
      }
      
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify(body),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Ошибка сохранения пользователя')
      }

      setShowUserDialog(false)
      loadUsers()
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения пользователя')
    } finally {
      setUserLoading(false)
    }
  }

  const handleDeleteUser = async (userId: number, username: string) => {
    if (!confirm(`Вы уверены, что хотите удалить пользователя "${username}"? Это действие нельзя отменить.`)) {
      return
    }

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
      const token = localStorage.getItem('access_token')
      
      const response = await fetch(`${apiUrl}/api/v1/admin/users/${userId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        credentials: 'include',
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Ошибка удаления пользователя')
      }

      loadUsers()
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления пользователя')
    }
  }

  const filteredUsers = users.filter(user => {
    if (userFilterRole !== 'all' && user.role !== userFilterRole) return false
    if (userFilterActive !== 'all') {
      const isActive = userFilterActive === 'active'
      if (user.is_active !== isActive) return false
    }
    if (userSearch && !user.username.toLowerCase().includes(userSearch.toLowerCase())) return false
    return true
  })

  const getStatusColor = (status: string): "default" | "primary" | "secondary" | "error" | "info" | "success" | "warning" => {
    switch (status) {
      case 'running':
        return 'success'
      case 'stopped':
        return 'default'
      case 'error':
        return 'error'
      default:
        return 'default'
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
          <AdminPanelSettings sx={{ mr: 2 }} />
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            Административная панель
          </Typography>
          <ThemeToggle />
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
        <Tabs value={activeTab} onChange={(_, newValue) => setActiveTab(newValue)} sx={{ mb: 3 }}>
          <Tab label="Управление сессиями" value="sessions" />
          <Tab label="Управление пользователями" value="users" />
          <Tab label="Настройки системы" value="config" />
        </Tabs>

        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        {activeTab === 'sessions' && (
          <Box>
            <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
              <TextField
                size="small"
                label="Поиск по пользователю"
                value={filterUser}
                onChange={(e) => setFilterUser(e.target.value)}
                sx={{ minWidth: 250 }}
              />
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
            </Box>

            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                <CircularProgress />
              </Box>
            ) : (
              <TableContainer component={Paper}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>ID</TableCell>
                      <TableCell>Пользователь</TableCell>
                      <TableCell>Статус</TableCell>
                      <TableCell>Создана</TableCell>
                      <TableCell>Ресурсы</TableCell>
                      <TableCell>Действия</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredSessions.map((session) => (
                      <TableRow key={session.id}>
                        <TableCell>{session.id.substring(0, 8)}...</TableCell>
                        <TableCell>{session.user.username}</TableCell>
                        <TableCell>
                          <Chip
                            label={session.status}
                            color={getStatusColor(session.status)}
                            size="small"
                          />
                        </TableCell>
                        <TableCell>
                          {new Date(session.created_at).toLocaleString('ru-RU')}
                        </TableCell>
                        <TableCell>
                          {session.resource_usage ? (
                            <>
                              CPU: {session.resource_usage.cpu_percent.toFixed(1)}%<br />
                              RAM: {session.resource_usage.memory_mb}MB
                            </>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                        <TableCell>
                          {session.status === 'running' && (
                            <Box sx={{ display: 'flex', gap: 1 }}>
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                startIcon={<Stop />}
                                onClick={() => handleForceStop(session.id, false)}
                              >
                                Остановить
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="warning"
                                startIcon={<Backup />}
                                onClick={() => handleForceStop(session.id, true)}
                              >
                                Остановить + Backup
                              </Button>
                            </Box>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}

        {activeTab === 'users' && (
          <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
              <Typography variant="h5">Управление пользователями</Typography>
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={handleCreateUser}
              >
                Создать пользователя
              </Button>
            </Box>

            <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
              <TextField
                size="small"
                label="Поиск по имени"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                sx={{ minWidth: 250 }}
              />
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Роль</InputLabel>
                <Select
                  value={userFilterRole}
                  label="Роль"
                  onChange={(e) => setUserFilterRole(e.target.value)}
                >
                  <MenuItem value="all">Все роли</MenuItem>
                  <MenuItem value="user">Пользователь</MenuItem>
                  <MenuItem value="admin">Администратор</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Статус</InputLabel>
                <Select
                  value={userFilterActive}
                  label="Статус"
                  onChange={(e) => setUserFilterActive(e.target.value)}
                >
                  <MenuItem value="all">Все</MenuItem>
                  <MenuItem value="active">Активные</MenuItem>
                  <MenuItem value="inactive">Неактивные</MenuItem>
                </Select>
              </FormControl>
            </Box>

            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                <CircularProgress />
              </Box>
            ) : (
              <TableContainer component={Paper}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>ID</TableCell>
                      <TableCell>Имя пользователя</TableCell>
                      <TableCell>Email</TableCell>
                      <TableCell>Роль</TableCell>
                      <TableCell>Статус</TableCell>
                      <TableCell>Создан</TableCell>
                      <TableCell>Последний вход</TableCell>
                      <TableCell>Действия</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredUsers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} align="center">
                          <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                            Пользователи не найдены
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredUsers.map((user) => (
                        <TableRow key={user.id}>
                          <TableCell>{user.id}</TableCell>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Person fontSize="small" />
                              {user.username}
                              {user.must_change_password && (
                                <Chip
                                  label="Смена пароля"
                                  color="warning"
                                  size="small"
                                  sx={{ height: 20, fontSize: '0.7rem' }}
                                />
                              )}
                            </Box>
                          </TableCell>
                          <TableCell>{user.email || '—'}</TableCell>
                          <TableCell>
                            <Chip
                              label={user.role === 'admin' ? 'Администратор' : 'Пользователь'}
                              color={user.role === 'admin' ? 'secondary' : 'default'}
                              size="small"
                            />
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={user.is_active ? 'Активен' : 'Неактивен'}
                              color={user.is_active ? 'success' : 'default'}
                              size="small"
                            />
                          </TableCell>
                          <TableCell>
                            {user.created_at
                              ? new Date(user.created_at).toLocaleString('ru-RU')
                              : '—'}
                          </TableCell>
                          <TableCell>
                            {user.last_login_at
                              ? new Date(user.last_login_at).toLocaleString('ru-RU')
                              : 'Никогда'}
                          </TableCell>
                          <TableCell>
                            <Box sx={{ display: 'flex', gap: 1 }}>
                              <Button
                                size="small"
                                variant="outlined"
                                startIcon={<Edit />}
                                onClick={() => handleEditUser(user)}
                              >
                                Редактировать
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                startIcon={<Delete />}
                                onClick={() => handleDeleteUser(user.id, user.username)}
                              >
                                Удалить
                              </Button>
                            </Box>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            <Dialog open={showUserDialog} onClose={() => setShowUserDialog(false)} maxWidth="sm" fullWidth>
              <DialogTitle>
                {editingUser ? 'Редактировать пользователя' : 'Создать пользователя'}
              </DialogTitle>
              <DialogContent>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
                  <TextField
                    fullWidth
                    label="Имя пользователя"
                    value={userFormData.username}
                    onChange={(e) => setUserFormData({ ...userFormData, username: e.target.value })}
                    required
                    disabled={!!editingUser}
                  />
                  <TextField
                    fullWidth
                    label="Пароль"
                    type="password"
                    value={userFormData.password}
                    onChange={(e) => setUserFormData({ ...userFormData, password: e.target.value })}
                    required={!editingUser}
                    helperText={editingUser ? 'Оставьте пустым, чтобы не менять пароль' : 'Пароль обязателен'}
                  />
                  <TextField
                    fullWidth
                    label="Email"
                    type="email"
                    value={userFormData.email}
                    onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
                  />
                  <FormControl fullWidth>
                    <InputLabel>Роль</InputLabel>
                    <Select
                      value={userFormData.role}
                      label="Роль"
                      onChange={(e) => setUserFormData({ ...userFormData, role: e.target.value })}
                    >
                      <MenuItem value="user">Пользователь</MenuItem>
                      <MenuItem value="admin">Администратор</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={userFormData.is_active}
                        onChange={(e) => setUserFormData({ ...userFormData, is_active: e.target.checked })}
                      />
                    }
                    label="Активен"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        checked={userFormData.must_change_password}
                        onChange={(e) => setUserFormData({ ...userFormData, must_change_password: e.target.checked })}
                      />
                    }
                    label="Требуется смена пароля при входе"
                  />
                </Box>
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setShowUserDialog(false)} disabled={userLoading}>
                  Отмена
                </Button>
                <Button
                  onClick={handleSaveUser}
                  variant="contained"
                  disabled={userLoading || !userFormData.username || (!editingUser && !userFormData.password)}
                >
                  {userLoading ? <CircularProgress size={20} /> : editingUser ? 'Сохранить' : 'Создать'}
                </Button>
              </DialogActions>
            </Dialog>
          </Box>
        )}

        {activeTab === 'config' && (
          <Card>
            <CardContent>
              <Typography variant="h6" color="text.secondary">
                Настройки системы - в разработке
              </Typography>
            </CardContent>
          </Card>
        )}
      </Container>
    </>
  )
}
