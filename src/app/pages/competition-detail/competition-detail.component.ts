import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { BOOKING_MODE_LABEL, COMPETITION_STATUS_LABEL, COMPETITION_TYPE_LABEL, GENDER_LABEL, levelLabel, levelRangeText, SPORT_LABEL, ZONE_LABEL } from '../../core/domain/constants';
import { Eligibility } from '../../core/logic/eligibility';
import { fmtDate, fmtDateTime } from '../../core/logic/format';
import { STATUS_LABEL, statusBadgeClass } from '../../core/logic/game-flow';
import { formatResult } from '../../core/logic/result';
import { CompetitionStats } from '../../core/logic/stats';
import { CompetitionDetail, GameView, Team } from '../../models/app.interface';
import { AuthService } from '../../services/auth/auth.service';
import { BracketView, CompetitionService, LadderInfo } from '../../services/competition/competition.service';
import { toMessage } from '../../services/core/errors';
import { GameService } from '../../services/game/game.service';
import { InviteService } from '../../services/invite/invite.service';
import { ClassificationComponent } from '../classification/classification.component';

type Tab = 'info' | 'bracket' | 'calendar' | 'results' | 'standings' | 'stats';
const COLORS = ['#2563eb', '#e53935', '#2e7d32', '#f59e0b', '#8e24aa', '#00897b', '#6d4c41', '#546e7a'];

@Component({
  selector: 'app-competition-detail',
  standalone: true,
  imports: [FormsModule, RouterLink, BackButtonComponent, ClassificationComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './competition-detail.component.html',
})
export class CompetitionDetailComponent implements OnInit {
  protected auth = inject(AuthService);
  private comps = inject(CompetitionService);
  private gamesApi = inject(GameService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly id = this.route.snapshot.paramMap.get('id')!;
  private readonly leagueTabs: { key: Tab; label: string }[] = [
    { key: 'info', label: 'Información' },
    { key: 'calendar', label: 'Calendario' },
    { key: 'results', label: 'Resultados' },
    { key: 'standings', label: 'Clasificación' },
    { key: 'stats', label: 'Estadísticas' },
  ];
  private readonly tournamentTabs: { key: Tab; label: string }[] = [
    { key: 'info', label: 'Información' },
    { key: 'bracket', label: 'Cuadro' },
    { key: 'calendar', label: 'Partidos' },
    { key: 'results', label: 'Resultados' },
    { key: 'stats', label: 'Estadísticas' },
  ];

  get tabs(): { key: Tab; label: string }[] {
    return this.detail()?.competition.type === 'tournament' ? this.tournamentTabs : this.leagueTabs;
  }

  readonly status = COMPETITION_STATUS_LABEL;
  readonly type = COMPETITION_TYPE_LABEL;
  readonly sport = SPORT_LABEL;
  readonly gender = GENDER_LABEL;
  readonly levelLabel = levelLabel;
  readonly levelRangeText = levelRangeText;
  readonly bookingMode = BOOKING_MODE_LABEL;
  readonly zone = ZONE_LABEL;
  readonly statusLabel = STATUS_LABEL;
  readonly badge = statusBadgeClass;
  readonly date = fmtDate;
  readonly dateTime = fmtDateTime;
  readonly resultText = formatResult;

  readonly detail = signal<CompetitionDetail | null>(null);
  readonly games = signal<GameView[]>([]);
  readonly stats = signal<CompetitionStats | null>(null);
  readonly bracket = signal<BracketView | null>(null);
  readonly ladder = signal<LadderInfo | null>(null);
  seasonStart = '';
  readonly tab = signal<Tab>('info');
  readonly error = signal<string | null>(null);
  readonly info = signal<string | null>(null);

  // inscripción
  readonly options = signal<{ team: Team; eligibility: Eligibility }[]>([]);
  joinTeamId = '';
  joinCode = this.route.snapshot.queryParamMap.get('code') ?? '';

  readonly rounds = computed(() => {
    const map = new Map<number, GameView[]>();
    for (const g of this.games()) map.set(g.game.round, [...(map.get(g.game.round) ?? []), g]);
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([round, list]) => ({ round, week: list[0].game.week_start, list }));
  });

  readonly played = computed(() =>
    this.games()
      .filter((g) => g.game.status === 'finished' || g.game.status === 'walkover')
      .sort((a, b) => b.game.round - a.game.round),
  );

  /** Líneas del gráfico de puntos acumulados por jornada. */
  readonly chart = computed(() => {
    const s = this.stats();
    if (!s || !s.rounds) return null;
    const W = 320, H = 170, pl = 26, pr = 10, pt = 10, pb = 22;
    const max = Math.max(1, ...s.points_by_round.flatMap((t) => t.points));
    const x = (i: number) => pl + (s.rounds === 1 ? 0 : (i * (W - pl - pr)) / (s.rounds - 1));
    const y = (v: number) => H - pb - (v * (H - pt - pb)) / max;
    return {
      W, H, max,
      xs: Array.from({ length: s.rounds }, (_, i) => ({ x: x(i), label: i + 1 })),
      lines: s.points_by_round.map((t, i) => ({
        team: t.team,
        color: COLORS[i % COLORS.length],
        points: t.points.map((v, k) => `${x(k)},${y(v)}`).join(' '),
      })),
      baseY: H - pb,
      topY: y(max),
    };
  });

  get d(): CompetitionDetail {
    return this.detail()!;
  }
  get isPrivate(): boolean {
    return this.detail()?.competition.access === 'private';
  }
  get inviteLink(): string {
    const c = this.detail()?.competition;
    return c?.access_code ? InviteService.link('competition', c.access_code) : '';
  }
  get accepted() {
    return this.detail()?.entries.filter((e) => e.status === 'accepted') ?? [];
  }
  get pending() {
    return this.detail()?.entries.filter((e) => e.status === 'pending') ?? [];
  }
  get canStart(): boolean {
    const c = this.detail()?.competition;
    return !!c && this.accepted.length >= Math.max(2, c.min_teams);
  }
  get selectedOption() {
    return this.options().find((o) => o.team.id === this.joinTeamId);
  }

  async ngOnInit(): Promise<void> {
    await this.load(true);
  }

  async load(first = false): Promise<void> {
    try {
      const d = await this.comps.get(this.id, this.joinCode || undefined);
      this.detail.set(d);
      const started = d.competition.status === 'running' || d.competition.status === 'finished';
      const [games, stats] = started ? await Promise.all([this.gamesApi.listByCompetition(this.id), this.comps.stats(this.id)]) : [[], null];
      this.games.set(games);
      this.stats.set(stats);
      const c = d.competition;
      this.bracket.set(c.type === 'tournament' && started ? await this.comps.bracket(this.id) : null);
      this.ladder.set(d.upper || d.lower ? await this.comps.ladderInfo(this.id) : null);
      this.options.set(d.competition.status === 'enrolling' ? await this.comps.eligibleTeams(this.id, this.joinCode || undefined) : []);
      if (first) {
        const wanted = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
        this.tab.set(wanted && this.tabs.some((t) => t.key === wanted) ? wanted : started ? (c.type === 'tournament' ? 'bracket' : 'standings') : 'info');
        const firstOk = this.options().find((o) => o.eligibility.ok);
        if (firstOk) this.joinTeamId = firstOk.team.id;
      }
      this.error.set(null);
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    void this.router.navigate([], { queryParams: { tab: t }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private async run(action: () => Promise<unknown>, ok?: string): Promise<void> {
    this.error.set(null);
    this.info.set(null);
    try {
      await action();
      if (ok) this.info.set(ok);
      await this.load();
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  join(): Promise<void> {
    return this.run(async () => {
      const r = await this.comps.join(this.id, this.joinTeamId, this.joinCode);
      this.info.set(r.status === 'accepted' ? '¡Equipo inscrito! Te avisaremos cuando empiece.' : 'Solicitud enviada: el organizador la revisará.');
    });
  }

  withdraw(teamId: string, name: string): Promise<void> {
    if (!confirm(`¿Dar de baja a "${name}" de esta competición?`)) return Promise.resolve();
    return this.run(() => this.comps.withdraw(this.id, teamId), 'Equipo dado de baja.');
  }

  resolve(entryId: string, accept: boolean): Promise<void> {
    return this.run(() => this.comps.resolveEntry(entryId, accept), accept ? 'Equipo aceptado.' : 'Solicitud rechazada.');
  }

  start(): Promise<void> {
    if (!confirm('Se generará el calendario con los equipos inscritos ahora. ¿Iniciar la competición?')) return Promise.resolve();
    return this.run(() => this.comps.start(this.id), 'Competición iniciada: calendario generado.');
  }

  async cancelCompetition(): Promise<void> {
    if (!confirm('¿Cancelar la competición? Se avisará a todos los participantes.')) return;
    await this.run(() => this.comps.cancel(this.id), 'Competición cancelada.');
  }

  reopen(): Promise<void> {
    return this.run(() => this.comps.reopen(this.id), 'Competición reabierta.');
  }

  startSeason(): Promise<void> {
    if (!confirm('Se crearán las ligas de la nueva temporada con los equipos que se quedan, suben y bajan. ¿Continuar?')) return Promise.resolve();
    return this.run(async () => {
      const created = await this.comps.startNextSeason(this.id, this.seasonStart);
      this.info.set(`Nueva temporada creada: ${created.map((c) => c.name).join(', ')}.`);
    });
  }

  /** Nombre de cada ronda del torneo (Octavos, Cuartos, Semifinales, Final). */
  roundTitle(round: number): string {
    return this.bracket()?.rounds.find((r) => r.round === round)?.name ?? `Jornada ${round}`;
  }

  regenerate(): Promise<void> {
    return this.run(() => this.comps.regenerateCode(this.id), 'Código nuevo generado: el anterior ya no funciona.');
  }

  async share(): Promise<void> {
    const c = this.detail()?.competition;
    if (!c) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: c.name, text: `Únete a ${c.name}`, url: this.inviteLink });
      } catch {
        /* cancelado */
      }
      return;
    }
    await this.copy();
  }

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.inviteLink);
      this.info.set('Enlace de invitación copiado.');
    } catch {
      this.info.set('Copia el enlace manualmente.');
    }
  }
}
