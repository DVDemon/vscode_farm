import type { Metadata } from 'next'
import './globals.css'
import { ThemeProvider } from '../lib/theme'

export const metadata: Metadata = {
  title: 'VSCode Farm',
  description: 'VSCode Farm - Cloud Development Environment',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ru">
      <body>
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
