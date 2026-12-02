import { createBrowserRouter, Navigate } from 'react-router'
import { AccountPage } from '@/features/account'
import {
  AUTH_PATHS,
  AuthLayout,
  ForgotPasswordPage,
  LoginPage,
  ResetPasswordPage,
  SignUpPage,
  VerifyEmailPage,
} from '@/features/auth'
import { CommunityPage, ListingPage } from '@/features/community'
import { DashboardPage } from '@/features/dashboard'
import { LivePage } from '@/features/live'
import { NewsPage } from '@/features/news'
import { EditorRoute } from './EditorRoute'
import { AppLayout } from './AppLayout'
import { NotFoundPage } from './NotFoundPage'
import { RequireAuth } from './RequireAuth'
import { RootLayout } from './RootLayout'

export const router = createBrowserRouter([
  {
    Component: RootLayout,
    children: [
      { path: '/', element: <Navigate to="/app" replace /> },
      {
        Component: AuthLayout,
        children: [
          { path: AUTH_PATHS.login, Component: LoginPage },
          { path: AUTH_PATHS.signUp, Component: SignUpPage },
          { path: AUTH_PATHS.forgot, Component: ForgotPasswordPage },
          { path: AUTH_PATHS.reset, Component: ResetPasswordPage },
          { path: AUTH_PATHS.verify, Component: VerifyEmailPage },
        ],
      },
      {
        path: '/app',
        Component: RequireAuth,
        children: [
          {
            Component: AppLayout,
            children: [
              { index: true, Component: DashboardPage },
              { path: 'novidades', Component: NewsPage },
              { path: 'ao-vivo', Component: LivePage },
              { path: 'conta/:secao?', Component: AccountPage },
              { path: 'comunidade', Component: CommunityPage },
              { path: 'comunidade/:listingId', Component: ListingPage },
            ],
          },
          { path: 'w/:id', Component: EditorRoute },
        ],
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
])
