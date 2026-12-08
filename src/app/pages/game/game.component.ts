import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { Clock } from '../../core/data/clock';
import { RULES, SPORT_IMAGE } from '../../core/domain/constants';
import { addDays, addHours, parseLocal, toDateStr } from '../../core/logic/dates';
import { fmtDate, fmtDateTime, fmtInstant } from '../../core/logic/format';
import { STATUS_LABEL, statusBadgeClass } from '../../core/logic/game-flow';
import { formatResult, validateSets } from '../../core/logic/result';
import { GameAction, GameDetail, SetScore, SportCenter } from '../../models/app.interface';
import { toMessage } from '../../services/core/errors';
import { GameService } from '../../services/game/game.service';
import { SportsCenterService } from '../../services/sports-center/sports-center.service';

interface SetRow {
  home: number | null;
  away: number | null;
}
const emptySets = (): SetRow[] => [
  { home: null, away: null },
  { home: null, away: null },
  { home: null, away: null },
];

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [FormsModule, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './game.component.html',
  styleUrls: ['./game.component.css'],
})
export class GameComponent implements OnInit {
  private games = inject(GameService);
  private centersApi = inject(SportsCenterService);
  private route = inject(ActivatedRoute);
  private clock = inject(Clock);

  readonly id = this.route.snapshot.paramMap.get('id')!;
  readonly postponeDays = RULES.POSTPONE_MAX_DAYS;
  readonly statusLabel = STATUS_LABEL;
  readonly badge = statusBadgeClass;
  readonly date = fmtDate;
  readonly dateTime = fmtDateTime;
  readonly instant = fmtInstant;
  readonly resultText = formatResult;

  readonly detail = signal<GameDetail | null>(null);
  readonly centers = signal<SportCenter[]>([]);
  readonly error = signal<string | null>(null);
  readonly info = signal<string | null>(null);
  readonly busy = signal(false);

  // formularios
  booking = { centerId: '' as string, centerName: '', court: '', date: '', time: '20:00' };
  sets: SetRow[] = emptySets();
  rejectReason = '';
  postponeForm: { to_week: string; reason_type: 'injury' | 'schedule' | 'other'; reason: string } = { to_week: '', reason_type: 'schedule', reason: '' };
  disputeReason = '';
  orgSets: SetRow[] = emptySets();
  orgWalkover: '' | 'home' | 'away' = '';

  readonly winnerName = computed(() => {
    const d = this.detail();
    const w = d?.game.result?.winner_team_id;
    return w ? (w === d?.home.id ? d.home.name : d?.away.name) : null;
  });

  readonly mine = computed(() => this.detail()?.my_team_id ?? null);
  readonly rival = computed(() => {
    const d = this.detail();
    if (!d || !d.my_team_id) return null;
    return d.my_team_id === d.home.id ? d.away : d.home;
  });

  /** Huecos en los que ambos equipos están disponibles (dentro de la semana, aún por llegar). */
  readonly suggestions = computed(() => {
    const d = this.detail();
    if (!d) return [];
    const order = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const now = this.clock.now().getTime();
    return d.overlap
      .map((o) => {
        const date = toDateStr(addDays(parseLocal(d.game.week_start), order.indexOf(o.day)));
        return { label: `${o.label} ${fmtDate(date)} · ${o.start}–${o.end}`, date, time: o.start, end: o.end };
      })
      .filter((s) => parseLocal(`${s.date}T${s.end}`).getTime() > now);
  });

  readonly timeline = computed(() => {
    const d = this.detail();
    if (!d) return [];
    const idx: Record<string, number> = { scheduled: 0, booking_proposed: 1, booked: 2, no_show_reported: 2, result_reported: 3, disputed: 3, finished: 4, walkover: 4, rest: 0 };
    const cur = idx[d.game.status] ?? 0;
    const steps = ['Jornada programada', 'Reserva de pista informada', 'Reserva aceptada', 'Resultado informado', 'Resultado confirmado'];
    return steps.map((label, i) => ({ label, cls: i < cur || (cur === 4 && i === 4) ? 'done' : i === cur ? 'current' : '' }));
  });

  has(a: GameAction): boolean {
    return this.detail()?.actions.includes(a) ?? false;
  }

  /** Cuándo se dará por aceptada/confirmada sola una acción pendiente de respuesta. */
  get autoBookingAt(): string | null {
    const b = this.detail()?.game.booking;
    return b && !b.accepted_at ? fmtInstant(addHours(new Date(b.proposed_at), RULES.BOOKING_AUTO_ACCEPT_HOURS).toISOString()) : null;
  }
  get autoResultAt(): string | null {
    const r = this.detail()?.game.result;
    return r && !r.confirmed_at ? fmtInstant(addHours(new Date(r.reported_at), RULES.RESULT_AUTO_CONFIRM_HOURS).toISOString()) : null;
  }

  get filledSets(): SetScore[] {
    return this.sets.filter((s) => s.home !== null && s.away !== null) as SetScore[];
  }
  get setsCheck() {
    return this.filledSets.length ? validateSets(this.filledSets) : null;
  }
  get orgFilledSets(): SetScore[] {
    return this.orgSets.filter((s) => s.home !== null && s.away !== null) as SetScore[];
  }
  get sport(): string {
    return SPORT_IMAGE[this.detail()?.sport ?? 'padel'];
  }
  get minDate(): string {
    const d = this.detail();
    const today = toDateStr(this.clock.now());
    return d && d.game.week_start > today ? d.game.week_start : today;
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    try {
      const d = await this.games.get(this.id);
      this.detail.set(d);
      if (this.centers().length === 0) this.centers.set(await this.centersApi.list({ zone: d.competition.zone }));
      // reserva ya propuesta: precargar el formulario por si el local quiere cambiarla
      const b = d.game.booking;
      if (b) {
        this.booking = { centerId: b.center_id ?? '', centerName: b.center_id ? '' : b.center_name, court: b.court ?? '', date: b.starts_at.slice(0, 10), time: b.starts_at.slice(11, 16) };
      } else if (!this.booking.date) {
        this.booking.date = this.suggestions()[0]?.date ?? this.minDate;
        this.booking.time = this.suggestions()[0]?.time ?? '20:00';
      }
      if (!this.postponeForm.to_week || !d.postpone_options.includes(this.postponeForm.to_week)) this.postponeForm.to_week = d.postpone_options[0] ?? '';
      // plazo por defecto: el club del equipo local
      if (!this.booking.centerId && !this.booking.centerName && d.home_team.center_id) this.booking.centerId = d.home_team.center_id;
      this.error.set(null);
    } catch (e) {
      this.error.set(toMessage(e));
    }
  }

  useSuggestion(s: { date: string; time: string }): void {
    this.booking.date = s.date;
    this.booking.time = s.time;
  }

  private async run(action: () => Promise<unknown>, ok: string): Promise<void> {
    this.error.set(null);
    this.info.set(null);
    this.busy.set(true);
    try {
      await action();
      this.info.set(ok);
      await this.load();
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  proposeBooking(): Promise<void> {
    const center = this.centers().find((c) => c.id === this.booking.centerId);
    return this.run(
      () =>
        this.games.proposeBooking(this.id, {
          center_id: center?.id ?? null,
          center_name: center?.name ?? this.booking.centerName,
          court: this.booking.court,
          date: this.booking.date,
          time: this.booking.time,
        }),
      'Reserva enviada al equipo rival. Se dará por aceptada si no responde a tiempo.',
    );
  }

  /** Reserva hecha por el organizador (modo "el organizador reserva"). */
  organizerBook(): Promise<void> {
    const center = this.centers().find((c) => c.id === this.booking.centerId);
    return this.run(
      () =>
        this.games.organizerBook(this.id, {
          center_id: center?.id ?? null,
          center_name: center?.name ?? this.booking.centerName,
          court: this.booking.court,
          date: this.booking.date,
          time: this.booking.time,
        }),
      'Pista reservada: se ha avisado a los dos equipos.',
    );
  }

  /** Envía la reserva según quién reserve en esta competición. */
  submitBooking(): Promise<void> {
    return this.has('organizer_book') ? this.organizerBook() : this.proposeBooking();
  }

  postponeGame(): Promise<void> {
    if (!confirm('¿Aplazar el partido? Si no se juega antes del plazo máximo, perderá el equipo que lo aplazó.')) return Promise.resolve();
    return this.run(() => this.games.postpone(this.id, this.postponeForm), 'Partido aplazado. Se ha avisado al rival y al organizador.');
  }

  accept(): Promise<void> {
    return this.run(() => this.games.respondBooking(this.id, true), 'Reserva aceptada.');
  }
  reject(): Promise<void> {
    return this.run(() => this.games.respondBooking(this.id, false, this.rejectReason), 'Reserva rechazada: el equipo local propondrá otro horario.');
  }
  reportResult(): Promise<void> {
    return this.run(() => this.games.reportResult(this.id, this.filledSets), 'Resultado informado. El rival debe confirmarlo.');
  }
  confirmResult(): Promise<void> {
    return this.run(() => this.games.confirmResult(this.id), 'Resultado confirmado.');
  }
  disputeResult(): Promise<void> {
    return this.run(() => this.games.disputeResult(this.id, this.disputeReason), 'Has discutido el resultado: decidirá el organizador.');
  }
  noShow(): Promise<void> {
    if (!confirm('¿Confirmas que el equipo rival no se ha presentado? El organizador lo revisará.')) return Promise.resolve();
    return this.run(() => this.games.reportNoShow(this.id), 'Incomparecencia denunciada.');
  }
  organizerSet(): Promise<void> {
    return this.run(
      () => this.games.organizerSetResult(this.id, this.orgWalkover ? { walkover_absent: this.orgWalkover } : { sets: this.orgFilledSets }),
      'Resultado fijado por el organizador.',
    );
  }
  confirmNoShow(): Promise<void> {
    return this.run(() => this.games.confirmNoShow(this.id), 'Incomparecencia confirmada: derrota para el equipo ausente.');
  }
  rejectNoShow(): Promise<void> {
    return this.run(() => this.games.rejectNoShow(this.id), 'Incomparecencia rechazada.');
  }
}
