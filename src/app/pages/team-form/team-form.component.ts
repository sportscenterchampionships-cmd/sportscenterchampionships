import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { SportCenterComponent } from '../../components/sport-center/sport-center.component';
import { clearDraft, loadDraft, saveDraft } from '../../core/draft';
import { ACTIVE_SPORTS, GENDERS, isValidLevel, levelOptions } from '../../core/domain/constants';
import { cloneAvailability, defaultAvailability } from '../../core/logic/availability';
import { DayAvailability, Gender, Level, SportCenter, SportKey } from '../../models/app.interface';
import { AuthService } from '../../services/auth/auth.service';
import { toMessage } from '../../services/core/errors';
import { TeamService } from '../../services/team/team.service';
import { TeamAvailabilityComponent } from '../team-availability/team-availability.component';

interface TeamModel {
  name: string;
  gender: Gender | '';
  level: Level | null;
  sport: SportKey | '';
  center_id: string | null;
  image: string | null;
  availability: DayAvailability[];
}

const DRAFT = 'sc_draft_team';

@Component({
  selector: 'app-team-form',
  standalone: true,
  imports: [FormsModule, TeamAvailabilityComponent, BackButtonComponent, SportCenterComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './team-form.component.html',
  styleUrls: ['./team-form.component.css'],
})
export class TeamFormComponent implements OnInit {
  private teams = inject(TeamService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly genders = GENDERS;
  readonly sports = ACTIVE_SPORTS;

  readonly teamId = this.route.snapshot.paramMap.get('id');
  readonly isEdit = !!this.teamId;

  team: TeamModel = { name: '', gender: '', level: null, sport: '', center_id: null, image: null, availability: defaultAvailability() };

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly ready = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      const draft = loadDraft<TeamModel>(DRAFT);
      if (draft && !this.isEdit) {
        this.team = draft;
      } else if (this.teamId) {
        const d = await this.teams.get(this.teamId);
        if (d.my_role !== 'captain') throw new Error('Solo el capitán puede editar el equipo.');
        const t = d.team;
        this.team = { name: t.name, gender: t.gender, level: t.level, sport: t.sport, center_id: t.center_id, image: t.image, availability: cloneAvailability(t.availability) };
      }
      const fromCenter = this.route.snapshot.queryParamMap.get('center');
      if (fromCenter) this.team.center_id = fromCenter;
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.ready.set(true);
    }
  }

  /** Niveles del deporte elegido (cada deporte tiene su escala). */
  get levels() {
    return this.team.sport ? levelOptions(this.team.sport) : [];
  }

  onSportChange(): void {
    if (this.team.sport && !isValidLevel(this.team.sport, this.team.level)) this.team.level = null;
  }

  onCenterSelected(c: SportCenter | null): void {
    this.team.center_id = c?.id ?? null;
  }

  onAvailabilityChange(days: DayAvailability[]): void {
    this.team.availability = days;
  }

  /** Guarda lo escrito y va a dar de alta un centro; al terminar vuelve aquí con el centro elegido. */
  createCenter(): void {
    saveDraft(DRAFT, this.team);
    void this.router.navigate(['/sports-center'], { queryParams: { returnTo: this.router.url.split('?')[0] } });
  }

  async onImageSelected(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement | null)?.files?.[0];
    if (!file) return;
    try {
      this.team.image = await this.auth.uploadAvatar(file);
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  async submit(): Promise<void> {
    this.error.set(null);
    this.loading.set(true);
    try {
      const input = {
        name: this.team.name,
        sport: this.team.sport as SportKey,
        gender: this.team.gender as Gender,
        level: this.team.level as Level,
        center_id: this.team.center_id,
        image: this.team.image,
        availability: this.team.availability,
      };
      const saved = this.teamId ? await this.teams.update(this.teamId, input) : await this.teams.create(input);
      clearDraft(DRAFT);
      await this.router.navigate(['/team', saved.id]);
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  cancel(): void {
    clearDraft(DRAFT);
    void this.router.navigateByUrl(this.teamId ? `/team/${this.teamId}` : '/dashboard');
  }
}
