import { Routes } from '@angular/router';
import { HomeComponent } from './pages/home/home.component';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  {
    path: 'user-profile',
    loadComponent: () => import('./pages/user-profile/user-profile.component').then(m => m.UserProfileComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'dashboard',
    loadComponent: () => import('./pages/user-dashboard/user-dashboard.component').then(m => m.UserDashboardComponent),
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent),
    data: { backTo: '/' },
  },
  {
    path: 'sports-center',
    loadComponent: () => import('./pages/sports-center-form/sports-center-form.component').then(m => m.SportsCenterFormComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'team',
    loadComponent: () => import('./pages/team-form/team-form.component').then(m => m.TeamFormComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'team/join',
    loadComponent: () => import('./pages/team-join/team-join.component').then(m => m.TeamJoinComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'competition',
    loadComponent: () => import('./pages/competition-form/competition-form.component').then(m => m.CompetitionFormComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'competition/join',
    loadComponent: () => import('./pages/competition-join/competition-join.component').then(m => m.CompetitionJoinComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'classification/:id',
    loadComponent: () => import('./pages/classification/classification.component').then(m => m.ClassificationComponent),
  },
  {
    path: 'notifications',
    loadComponent: () => import('./pages/notifications/notifications.component').then(m => m.NotificationsComponent),
    data: { backTo: '/dashboard' },
  },
  {
    path: 'game',
    loadComponent: () => import('./pages/game/game.component').then(m => m.GameComponent),
  },
  {
    path: 'games',
    loadComponent: () => import('./pages/games-list/games-list.component').then(m => m.GamesListComponent),
    data: { backTo: '/dashboard' },
  },
  { path: '**', redirectTo: '' },
];
