import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { ACTIVE_SPORTS, GENDER_LABEL, GENDERS, levelLabel, levelOptions, SPORT_LABEL } from '../../core/domain/constants';
import { SportKey, TeamFilter, TeamSummary } from '../../models/app.interface';
import { toMessage } from '../../services/core/errors';
import { TeamService } from '../../services/team/team.service';

@Component({
  selector: 'app-team-join',
  standalone: true,
  imports: [FormsModule, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: 'team-join.component.html',
  styleUrls: ['team-join.component.css'],
})
export class TeamJoinComponent {
  private teams = inject(TeamService);
  private router = inject(Router);

  readonly levelLabel = levelLabel;
  readonly genders = GENDERS;
  readonly sports = ACTIVE_SPORTS;
  readonly genderLabel = GENDER_LABEL;
  readonly sportLabel = SPORT_LABEL;

  filters: TeamFilter = { name: '', sport: '', level: '', gender: '', center: '' };

  /** Niveles del deporte elegido (cada deporte tiene su escala). */
  get levels() {
    return this.filters.sport ? levelOptions(this.filters.sport as SportKey) : [];
  }

  onSportChange(): void {
    this.filters.level = '';
  }
  inviteCode = '';

  readonly results = signal<TeamSummary[]>([]);
  readonly hasSearched = signal(false);
  readonly loading = signal(false);
  readonly feedback = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  async search(): Promise<void> {
    this.error.set(null);
    this.feedback.set(null);
    this.loading.set(true);
    try {
      this.results.set(await this.teams.search(this.filters));
      this.hasSearched.set(true);
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  async requestJoin(team: TeamSummary): Promise<void> {
    this.error.set(null);
    try {
      await this.teams.requestJoin(team.id);
      this.feedback.set(`Solicitud enviada al capitán de "${team.name}". Te avisaremos cuando la responda.`);
      await this.search();
      this.feedback.set(`Solicitud enviada al capitán de "${team.name}". Te avisaremos cuando la responda.`);
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  async joinWithCode(): Promise<void> {
    this.error.set(null);
    this.feedback.set(null);
    if (!/^\d{6}$/.test(this.inviteCode.trim())) {
      this.error.set('El código de invitación tiene 6 cifras.');
      return;
    }
    try {
      const team = await this.teams.joinByInvite(this.inviteCode.trim());
      await this.router.navigate(['/team', team.id]);
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }
}
