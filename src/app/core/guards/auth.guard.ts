import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { environment } from '../../../environments/app.environment';
import { AuthService } from '../../services/auth/auth.service';

/** Solo usuarios con sesión. Si no, al login (recordando a dónde iba). */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.ready()) await auth.init();
  return auth.isLoggedIn() ? true : router.createUrlTree(['/login'], { queryParams: { redirect: state.url } });
};

/** Exige perfil completo (nombre). Si falta, lleva al alta de perfil (onboarding). */
export const profileGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.profile()?.name?.trim() ? true : router.createUrlTree(['/user-profile'], { queryParams: { onboarding: 1 } });
};

/** Login y registro solo para quien no ha entrado todavía. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.ready()) await auth.init();
  return auth.isLoggedIn() ? router.createUrlTree(['/dashboard']) : true;
};

/** Herramientas de desarrollo: solo con datos simulados. */
export const mockOnlyGuard: CanActivateFn = () => (environment.useMock ? true : inject(Router).createUrlTree(['/']));

/** Redirección tras el login: solo rutas internas. */
export function safeRedirect(url: string | null | undefined): string | null {
  return url && url.startsWith('/') && !url.startsWith('//') ? url : null;
}
