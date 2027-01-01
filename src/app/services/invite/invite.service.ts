import { inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { TeamService } from '../team/team.service';

export type InviteKind = 'team' | 'competition';
export interface Invite {
  kind: InviteKind;
  code: string;
}

const KEY = 'sc_pending_invite';

/**
 * Invitaciones: un enlace con código que, tras registrarse o entrar, mete al usuario directamente
 * en el equipo o le lleva a la competición privada. El código se guarda en localStorage porque el
 * login con Google recarga la página.
 *
 *   …/#/login?invite=team-123456        -> entra en el equipo
 *   …/#/login?invite=comp-123456        -> abre la inscripción en la competición privada
 */
@Injectable({ providedIn: 'root' })
export class InviteService {
  private router = inject(Router);
  private auth = inject(AuthService);
  private teams = inject(TeamService);

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe(() => {
      const raw = this.router.parseUrl(this.router.url).queryParams['invite'];
      if (typeof raw === 'string') this.capture(raw);
    });
  }

  static link(kind: InviteKind, code: string): string {
    const base = document.baseURI.split('#')[0];
    return `${base}#/login?invite=${kind === 'team' ? 'team' : 'comp'}-${code}`;
  }

  capture(raw: string): void {
    const m = /^(team|comp)-(\d{6})$/.exec(raw.trim());
    if (!m) return;
    const invite: Invite = { kind: m[1] === 'team' ? 'team' : 'competition', code: m[2] };
    try {
      localStorage.setItem(KEY, JSON.stringify(invite));
    } catch {
      /* sin almacenamiento */
    }
  }

  pending(): Invite | null {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as Invite) : null;
    } catch {
      return null;
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* sin almacenamiento */
    }
  }

  /**
   * Aplica la invitación pendiente (si hay y el perfil está completo).
   * Devuelve la ruta a la que llevar al usuario, o null si no había nada que hacer.
   */
  async consume(): Promise<string | null> {
    const invite = this.pending();
    if (!invite || !this.auth.profile()?.name) return null;
    this.clear();
    if (invite.kind === 'competition') return `/competition/join?code=${invite.code}`;
    try {
      const team = await this.teams.joinByInvite(invite.code);
      return `/team/${team.id}`;
    } catch {
      return '/team/join';
    }
  }
}
