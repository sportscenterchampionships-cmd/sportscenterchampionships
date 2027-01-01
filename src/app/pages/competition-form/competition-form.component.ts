import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { SportCenterComponent } from '../../components/sport-center/sport-center.component';
import { ACTIVE_SPORTS, DEFAULT_POINTS, defaultTolerance, GENDERS, isValidLevel, levelLabel, levelOptions, RULES, toleranceOptions, ZONES } from '../../core/domain/constants';
import { clearDraft, loadDraft, saveDraft } from '../../core/draft';
import { addDays, newCode, startOfDay, toDateStr } from '../../core/logic/dates';
import { roundsCount } from '../../core/logic/schedule';
import { BlackoutRange, BookingMode, Competition, CompetitionInput, CompetitionType, Gender, Level, SportCenter, SportKey, ZoneKey } from '../../models/app.interface';
import { AuthService } from '../../services/auth/auth.service';
import { CompetitionService } from '../../services/competition/competition.service';
import { toMessage } from '../../services/core/errors';

interface Model {
  name: string;
  type: CompetitionType;
  sport: SportKey | '';
  gender: Gender | '';
  level: Level | null;
  level_tolerance: number;
  booking_mode: BookingMode;
  zone: ZoneKey | '';
  access: 'open' | 'private';
  access_code: string;
  requires_approval: boolean;
  min_teams: number;
  max_teams: number;
  double_round: boolean;
  start_date: string;
  end_date: string;
  blackout_ranges: BlackoutRange[];
  center_id: string | null;
  upper_competition_id: string | null;
  promote_count: number;
  relegate_count: number;
  organizer_name: string;
  organizer_email: string;
  organizer_phone: string;
  description: string;
  rules: string;
  allow_draws: boolean;
  points_win: number;
  points_draw: number;
  points_loss: number;
}

const DRAFT = 'sc_draft_competition';

@Component({
  selector: 'app-competition-form',
  standalone: true,
  imports: [FormsModule, BackButtonComponent, SportCenterComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './competition-form.component.html',
  styleUrls: ['./competition-form.component.css'],
})
export class CompetitionFormComponent implements OnInit {
  private comps = inject(CompetitionService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly sports = ACTIVE_SPORTS;
  readonly genders = GENDERS;
  readonly zones = ZONES;
  readonly rules = RULES;

  readonly id = this.route.snapshot.paramMap.get('id');
  readonly isEdit = !!this.id;
  readonly today = toDateStr(startOfDay(new Date()));

  model: Model = this.empty();

  readonly loading = signal(false);
  readonly ready = signal(false);
  readonly error = signal<string | null>(null);
  /** Competición ya en marcha: solo se editan textos y contacto. */
  readonly locked = signal(false);
  /** Con equipos inscritos no se puede cambiar el formato ni la categoría. */
  readonly hasEntries = signal(false);
  readonly uppers = signal<Competition[]>([]);

  private empty(): Model {
    const p = this.auth.profile();
    return {
      name: '', type: 'league', sport: '', gender: '', level: null, level_tolerance: 0.5, booking_mode: 'teams', zone: (p?.zone ?? '') as ZoneKey | '',
      access: 'open', access_code: '', requires_approval: false,
      min_teams: 4, max_teams: 8, double_round: false,
      start_date: toDateStr(addDays(startOfDay(new Date()), 7)), end_date: '', blackout_ranges: [], center_id: null,
      upper_competition_id: null, promote_count: 1, relegate_count: 1,
      organizer_name: p?.name ?? '', organizer_email: p?.email ?? '', organizer_phone: p?.phone ?? '',
      description: '', rules: '', allow_draws: false,
      points_win: DEFAULT_POINTS.win, points_draw: DEFAULT_POINTS.draw, points_loss: DEFAULT_POINTS.loss,
    };
  }

  get tournament(): boolean {
    return this.model.type === 'tournament';
  }
  get levels() {
    return this.model.sport ? levelOptions(this.model.sport) : [];
  }
  get tolerances() {
    return this.model.sport ? toleranceOptions(this.model.sport) : [];
  }
  get formatLocked(): boolean {
    return this.locked() || this.hasEntries();
  }

  async ngOnInit(): Promise<void> {
    try {
      if (this.id) {
        const d = await this.comps.get(this.id);
        if (!d.is_organizer) throw new Error('Solo el organizador puede editar la competición.');
        const c = d.competition;
        this.locked.set(c.status !== 'enrolling');
        this.hasEntries.set(d.entries.length > 0);
        this.model = {
          name: c.name, type: c.type, sport: c.sport, gender: c.gender, level: c.level, level_tolerance: c.level_tolerance, booking_mode: c.booking_mode, zone: c.zone,
          access: c.access, access_code: c.access_code ?? '', requires_approval: c.requires_approval,
          min_teams: c.min_teams, max_teams: c.max_teams, double_round: c.double_round,
          start_date: c.start_date, end_date: c.end_date ?? '', blackout_ranges: c.blackout_ranges.map((b) => ({ ...b })), center_id: c.center_id,
          upper_competition_id: c.upper_competition_id, promote_count: c.promote_count, relegate_count: c.relegate_count,
          organizer_name: c.organizer_name, organizer_email: c.organizer_email, organizer_phone: c.organizer_phone,
          description: c.description, rules: c.rules, allow_draws: c.allow_draws,
          points_win: c.points_win, points_draw: c.points_draw, points_loss: c.points_loss,
        };
      } else {
        const draft = loadDraft<Model>(DRAFT);
        if (draft) this.model = draft;
      }
      const fromCenter = this.route.snapshot.queryParamMap.get('center');
      if (fromCenter) this.model.center_id = fromCenter;
      await this.loadUppers();
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.ready.set(true);
    }
  }

  /* ------------------------------------------------------------- formato */

  onTypeChange(): void {
    if (this.tournament) {
      this.model.min_teams = Math.max(this.model.min_teams, RULES.TOURNAMENT_MIN_TEAMS);
      this.model.max_teams = Math.min(Math.max(this.model.max_teams, this.model.min_teams), RULES.TOURNAMENT_MAX_TEAMS);
      this.model.double_round = false;
      this.model.upper_competition_id = null;
    }
  }

  onSportChange(): void {
    const sport = this.model.sport;
    if (!sport) return;
    if (!isValidLevel(sport, this.model.level)) this.model.level = null;
    this.model.level_tolerance = defaultTolerance(sport);
    void this.loadUppers();
  }

  /** Rango de niveles admitido, en texto. */
  get levelRange(): string {
    const { sport, level, level_tolerance } = this.model;
    if (!sport || level === null) return '';
    if (level_tolerance <= 0) return `Solo equipos de nivel ${levelLabel(sport, level)}.`;
    const lo = levelLabel(sport, Math.max(levelOptions(sport)[0].value, level - level_tolerance));
    const hi = levelLabel(sport, Math.min(levelOptions(sport).slice(-1)[0].value, level + level_tolerance));
    return `Podrán apuntarse equipos con nivel entre ${lo} y ${hi}.`;
  }

  /** Resumen del formato elegido. */
  get summary(): string {
    if (this.tournament) {
      const r = (n: number) => Math.ceil(Math.log2(Math.max(2, n)));
      const a = r(this.model.min_teams);
      const b = r(this.model.max_teams);
      return a === b ? `${a} rondas de eliminatoria (partido único)` : `entre ${a} y ${b} rondas de eliminatoria (partido único)`;
    }
    const n = roundsCount(this.model.max_teams, this.model.double_round);
    const m = roundsCount(this.model.min_teams, this.model.double_round);
    return n === m ? `${n} jornadas (una por semana)` : `entre ${m} y ${n} jornadas (una por semana)`;
  }

  onAccessChange(): void {
    if (this.model.access === 'private' && !this.model.access_code) this.model.access_code = newCode();
  }

  regenerateCode(): void {
    this.model.access_code = newCode();
  }

  /* ---------------------------------------------------------- sin juego */

  addBlackout(): void {
    this.model.blackout_ranges = [...this.model.blackout_ranges, { from: '', to: '', label: '' }];
  }

  removeBlackout(i: number): void {
    this.model.blackout_ranges = this.model.blackout_ranges.filter((_, k) => k !== i);
  }

  /* ----------------------------------------------------------- divisiones */

  async loadUppers(): Promise<void> {
    const m = this.model;
    if (this.tournament || !m.sport || !m.gender || !m.zone || m.level === null) {
      this.uppers.set([]);
      return;
    }
    try {
      this.uppers.set(await this.comps.upperCandidates({ sport: m.sport, gender: m.gender, zone: m.zone, level: m.level, selfId: this.id }));
    } catch {
      this.uppers.set([]);
    }
  }

  get selectedUpper(): Competition | undefined {
    return this.uppers().find((u) => u.id === this.model.upper_competition_id);
  }

  /* ----------------------------------------------------------- centro */

  onCenterSelected(c: SportCenter | null): void {
    this.model.center_id = c?.id ?? null;
  }

  createCenter(): void {
    saveDraft(DRAFT, this.model);
    void this.router.navigate(['/sports-center'], { queryParams: { returnTo: this.router.url.split('?')[0] } });
  }

  async submit(): Promise<void> {
    this.error.set(null);
    this.loading.set(true);
    try {
      const m = this.model;
      const input: CompetitionInput = {
        name: m.name, type: m.type, sport: m.sport as SportKey, gender: m.gender as Gender, level: m.level as Level, level_tolerance: Number(m.level_tolerance),
        booking_mode: m.booking_mode, zone: m.zone as ZoneKey,
        access: m.access, access_code: m.access === 'private' ? m.access_code : null, requires_approval: m.requires_approval,
        min_teams: Number(m.min_teams), max_teams: Number(m.max_teams), double_round: m.double_round,
        start_date: m.start_date, end_date: m.end_date || null, blackout_ranges: m.blackout_ranges, center_id: m.center_id,
        upper_competition_id: m.upper_competition_id || null, promote_count: Number(m.promote_count), relegate_count: Number(m.relegate_count), season: 1,
        organizer_name: m.organizer_name, organizer_email: m.organizer_email, organizer_phone: m.organizer_phone,
        description: m.description, rules: m.rules, allow_draws: m.allow_draws,
        points_win: Number(m.points_win), points_draw: Number(m.points_draw), points_loss: Number(m.points_loss),
        banner_url: null,
      };
      const saved = this.id ? await this.comps.update(this.id, input) : await this.comps.create(input);
      clearDraft(DRAFT);
      await this.router.navigate(['/competition', saved.id]);
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  cancel(): void {
    clearDraft(DRAFT);
    void this.router.navigateByUrl(this.id ? `/competition/${this.id}` : '/dashboard');
  }
}
