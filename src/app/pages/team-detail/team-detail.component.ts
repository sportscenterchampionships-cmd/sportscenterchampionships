import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { COMPETITION_STATUS_LABEL, GENDER_LABEL, levelLabel, SPORT_LABEL, ZONE_LABEL } from '../../core/domain/constants';
import { summarizeAvailability } from '../../core/logic/availability';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';
import { InviteService } from '../../services/invite/invite.service';
import { TeamDetail, TeamService } from '../../services/team/team.service';

@Component({
  selector: 'app-team-detail',
  standalone: true,
  imports: [FormsModule, RouterLink, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './team-detail.component.html',
})
export class TeamDetailComponent implements OnInit {
  private teams = inject(TeamService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected auth = inject(AuthService);

  readonly id = this.route.snapshot.paramMap.get('id')!;
  readonly gender = GENDER_LABEL;
  readonly levelLabel = levelLabel;
  readonly sport = SPORT_LABEL;
  readonly zone = ZONE_LABEL;
  readonly compStatus = COMPETITION_STATUS_LABEL;

  readonly detail = signal<TeamDetail | null>(null);
  readonly error = signal<string | null>(null);
  readonly info = signal<string | null>(null);
  newCaptainId = '';
  guest = { name: '', phone: '' };

  get isCaptain(): boolean {
    return this.detail()?.my_role === 'captain';
  }
  get invite(): string {
    const t = this.detail()?.team;
    return t ? InviteService.link('team', t.invite_code) : '';
  }
  get availability() {
    return summarizeAvailability(this.detail()?.team.availability ?? []);
  }
  /** Jugadores con cuenta (candidatos a capitán). */
  get otherMembers() {
    return (this.detail()?.members ?? []).filter((m) => m.player_id !== this.auth.userId() && !m.is_guest);
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    try {
      this.detail.set(await this.teams.get(this.id));
      this.error.set(null);
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  private async run(action: () => Promise<unknown>, okMessage?: string): Promise<void> {
    this.error.set(null);
    this.info.set(null);
    try {
      await action();
      if (okMessage) this.info.set(okMessage);
      await this.load();
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  resolve(playerId: string, accept: boolean): Promise<void> {
    return this.run(() => this.teams.resolveRequest(this.id, playerId, accept), accept ? 'Jugador aceptado en el equipo.' : 'Solicitud rechazada.');
  }

  regenerate(): Promise<void> {
    return this.run(() => this.teams.regenerateInviteCode(this.id), 'Código nuevo generado: el anterior ya no funciona.');
  }

  transfer(): Promise<void> {
    if (!this.newCaptainId) return Promise.resolve();
    return this.run(() => this.teams.transferCaptain(this.id, this.newCaptainId), 'Capitanía cedida.');
  }

  async addGuest(): Promise<void> {
    await this.run(async () => {
      await this.teams.addGuest(this.id, this.guest);
      this.guest = { name: '', phone: '' };
    }, 'Compañero añadido al equipo.');
  }

  removeGuest(playerId: string, name: string): Promise<void> {
    if (!confirm(`¿Quitar a ${name} del equipo?`)) return Promise.resolve();
    return this.run(() => this.teams.removeGuest(this.id, playerId), 'Compañero quitado del equipo.');
  }

  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.invite);
      this.info.set('Enlace de invitación copiado.');
    } catch {
      this.info.set('Copia el enlace manualmente.');
    }
  }

  async share(): Promise<void> {
    const t = this.detail()?.team;
    if (!t) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: t.name, text: `Únete a mi equipo ${t.name}`, url: this.invite });
      } catch {
        /* cancelado */
      }
    } else {
      await this.copyLink();
    }
  }

  async leave(): Promise<void> {
    if (!confirm('¿Seguro que quieres salir del equipo?')) return;
    this.error.set(null);
    try {
      await this.teams.leave(this.id);
      await this.router.navigateByUrl('/dashboard');
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }
}
