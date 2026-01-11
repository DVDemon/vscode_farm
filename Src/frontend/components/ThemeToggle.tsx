'use client'

import { IconButton, Tooltip } from '@mui/material'
import { Brightness4, Brightness7 } from '@mui/icons-material'
import { useThemeMode } from '../lib/theme'

export function ThemeToggle() {
  try {
    const { mode, toggleTheme } = useThemeMode()

    return (
      <Tooltip title={mode === 'light' ? 'Переключить на темную тему' : 'Переключить на светлую тему'}>
        <IconButton onClick={toggleTheme} color="inherit" aria-label="переключить тему">
          {mode === 'light' ? <Brightness4 /> : <Brightness7 />}
        </IconButton>
      </Tooltip>
    )
  } catch {
    // Fallback для SSR/pre-rendering
    return (
      <IconButton color="inherit" aria-label="переключить тему" disabled>
        <Brightness4 />
      </IconButton>
    )
  }
}
