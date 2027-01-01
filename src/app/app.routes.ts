import { Routes } from '@angular/router';
import { authGuard, guestGuard, mockOnlyGuard, profileGuard } from './core/guards/auth.guard';
import { HomeComponent } from './pages/home/home.component';

const member = [authGuard, profileGuard];

export const routes: Routes = [
  { path: '', component: HomeComponent },

  // acceso
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent),
    data: { backTo: '/' },
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/register/register.component').then((m) => m.RegisterComponent),
    data: { backTo: '/login' },
  },
  {
    path: 'forgot-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/password-recovery/password-recovery.component').then((m) => m.PasswordRecoveryComponent),
    data: { mode: 'request' },
  },
  {
    path: 'reset-password',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/password-recovery/password-recovery.component').then((m) => m.PasswordRecoveryComponent),
    data: { mode: 'update' },
  },

  // usuario
  {
    path: 'user-profile',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/user-profile/user-profile.component').then((m) => m.UserProfileComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'dashboard',
    canActivate: member,
    loadComponent: () => import('./pages/user-dashboard/user-dashboard.component').then((m) => m.UserDashboardComponent),
  },
  {
    path: 'notifications',
    canActivate: member,
    loadComponent: () => import('./pages/notifications/notifications.component').then((m) => m.NotificationsComponent),
    data: { backTo: '/dashboard' },
  },

  // centros
  {
    path: 'sports-center',
    canActivate: member,
    loadComponent: () => import('./pages/sports-center-form/sports-center-form.component').then((m) => m.SportsCenterFormComponent),
    data: { backTo: '/dashboard' },
  },

  // equipos (rutas fijas antes que las de :id)
  {
    path: 'team',
    canActivate: member,
    loadComponent: () => import('./pages/team-form/team-form.component').then((m) => m.TeamFormComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'team/join',
    canActivate: member,
    loadComponent: () => import('./pages/team-join/team-join.component').then((m) => m.TeamJoinComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'team/:id/edit',
    canActivate: member,
    loadComponent: () => import('./pages/team-form/team-form.component').then((m) => m.TeamFormComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'team/:id',
    canActivate: member,
    loadComponent: () => import('./pages/team-detail/team-detail.component').then((m) => m.TeamDetailComponent),
    data: { backTo: '/dashboard' },
  },

  // competiciones
  {
    path: 'competition',
    canActivate: member,
    loadComponent: () => import('./pages/competition-form/competition-form.component').then((m) => m.CompetitionFormComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'competition/join',
    canActivate: member,
    loadComponent: () => import('./pages/competition-join/competition-join.component').then((m) => m.CompetitionJoinComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'competition/:id/edit',
    canActivate: member,
    loadComponent: () => import('./pages/competition-form/competition-form.component').then((m) => m.CompetitionFormComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'competition/:id',
    canActivate: member,
    loadComponent: () => import('./pages/competition-detail/competition-detail.component').then((m) => m.CompetitionDetailComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'classification/:id',
    canActivate: member,
    loadComponent: () => import('./pages/classification/classification.component').then((m) => m.ClassificationComponent),
    data: { backTo: '/dashboard' },
  },

  // partidos
  {
    path: 'games',
    canActivate: member,
    loadComponent: () => import('./pages/games-list/games-list.component').then((m) => m.GamesListComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'game/:id',
    canActivate: member,
    loadComponent: () => import('./pages/game/game.component').then((m) => m.GameComponent),
    data: { backTo: '/games' },
  },

  // herramientas de prueba (solo datos simulados)
  {
    path: 'dev',
    canActivate: [mockOnlyGuard],
    loadComponent: () => import('./pages/dev/dev.component').then((m) => m.DevComponent),
    data: { backTo: '/' },
  },

  { path: '**', redirectTo: '' },
];
