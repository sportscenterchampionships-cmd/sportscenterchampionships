import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DayAvailability, Game, TimeRange } from '../../models/app.interface';
import { BackButtonComponent } from '../../components/back-button/back-button.component';

export type SportKey = 'padel' | 'tennis' | 'football' | 'basket' | 'other';

export interface SetScore {
  team1: number | null;
  team2: number | null;
}

const DEFAULT_WEEK_AVAILABILITY: DayAvailability[] = [
  { key: 'mon', label: 'Lunes', enabled: true, morning: { start: '09:00', end: '12:00' }, afternoon: { start: '16:00', end: '20:00' } },
  { key: 'tue', label: 'Martes', enabled: true, morning: { start: '09:00', end: '12:00' }, afternoon: { start: '16:00', end: '20:00' } },
  { key: 'wed', label: 'Miércoles', enabled: true, morning: { start: '09:00', end: '12:00' }, afternoon: { start: '16:00', end: '20:00' } },
  { key: 'thu', label: 'Jueves', enabled: true, morning: { start: '09:00', end: '12:00' }, afternoon: { start: '16:00', end: '20:00' } },
  { key: 'fri', label: 'Viernes', enabled: true, morning: { start: '09:00', end: '12:00' }, afternoon: { start: '16:00', end: '20:00' } },
  { key: 'sat', label: 'Sábado', enabled: true, morning: { start: '09:00', end: '12:00' }, afternoon: { start: '16:00', end: '20:00' } },
  { key: 'sun', label: 'Domingo', enabled: false, morning: { start: '10:00', end: '12:00' }, afternoon: { start: '17:00', end: '19:00' } },
];

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [CommonModule, FormsModule, BackButtonComponent],
  templateUrl: './game.component.html',
  styleUrls: ['./game.component.css'],
})
export class GameComponent implements OnInit {
  @Input() game: Game | null = null;
  @Input() sportKey: SportKey = 'other';
  @Output() gameUpdated = new EventEmitter<Game>();

  private router = inject(Router);

  availability = signal<DayAvailability[]>(DEFAULT_WEEK_AVAILABILITY);
  selectedDayKey = signal<DayAvailability['key']>('mon');
  selectedTime: TimeRange = { start: null, end: null };

  bestOf = signal<3 | 5>(3);
  setScores = signal<SetScore[]>([]);

  showAvailabilityPanel = signal<boolean>(false);
  showReservationPanel = signal<boolean>(false);

  centers = [
    { id: 'sc-1', name: 'Sports Center Norte' },
    { id: 'sc-2', name: 'Polideportivo Central' },
    { id: 'sc-3', name: 'Club Deportivo Sur' },
  ];

  courtsByCenter: Record<string, string[]> = {
    'sc-1': ['Pista 1', 'Pista 2'],
    'sc-2': ['Pista A', 'Pista B', 'Pista C'],
    'sc-3': ['Cancha 1'],
  };

  selectedCenterId: string | null = null;
  selectedCourt: string | null = null;
  selectedReservationDate: string | null = null;
  selectedReservationTime: string | null = null;

  statusMessage: string | null = null;
  statusError: string | null = null;

  plannedDate = computed(() => this.game?.date ?? null);

  isPlanned = computed(() => {
    const status = this.game?.status ?? null;
    const byStatus = status === 'scheduled' || status === 'pending';
    return !!this.plannedDate() || byStatus;
  });

  hasLocation = computed(() => !!this.game?.location);

  isPastOrNow = computed(() => {
    const d = this.plannedDate();
    if (!d) return false;
    const planned = new Date(d).getTime();
    return Number.isFinite(planned) && Date.now() >= planned;
  });

  isCompleted = computed(() => !!this.game?.result);

  showPlanning = computed(() => this.isPlanned() && !this.hasLocation() && this.showAvailabilityPanel());
  showReservation = computed(() => this.isPlanned() && !this.hasLocation() && this.showReservationPanel());
  showResultEntry = computed(() => this.isPlanned() && this.isPastOrNow() && !this.isCompleted());
  showResultInfo = computed(() => this.isCompleted());

  selectedDay = computed(() => this.availability().find((d) => d.key === this.selectedDayKey()));

  get selectedMorningStart(): string | null {
    return this.selectedDay()?.morning.start ?? null;
  }

  get selectedMorningEnd(): string | null {
    return this.selectedDay()?.morning.end ?? null;
  }

  get selectedAfternoonStart(): string | null {
    return this.selectedDay()?.afternoon.start ?? null;
  }

  get selectedAfternoonEnd(): string | null {
    return this.selectedDay()?.afternoon.end ?? null;
  }

  pageTitle = 'Partido';

  ngOnInit(): void {
    const state = (typeof window !== 'undefined' && window.history?.state)
      ? (window.history.state as { game?: Game })
      : undefined;

    if (state?.game) {
      this.game = state.game;
    }

    const sport = String(this.game?.sport_name || '').toLowerCase();
    if (sport === 'padel' || sport === 'tennis') {
      this.sportKey = sport;
    } else if (sport === 'football') {
      this.sportKey = 'football';
    } else if (sport === 'basket' || sport === 'basketball') {
      this.sportKey = 'basket';
    } else {
      this.sportKey = 'other';
    }

    if (sport) {
      this.pageTitle = `Partido de ${sport}`;
    }

    if (this.sportKey === 'padel' || this.sportKey === 'tennis') {
      this.bestOf.set(3);
      this.initSets();
    }
  }

  initSets(): void {
    const count = this.bestOf();
    this.setScores.set(Array.from({ length: count }, () => ({ team1: null, team2: null })));
  }

  onBestOfChange(value: number): void {
    const v: 3 | 5 = value === 5 ? 5 : 3;
    this.bestOf.set(v);
    this.initSets();
  }

  selectDay(day: DayAvailability): void {
    if (!day.enabled) return;
    this.selectedDayKey.set(day.key);
    this.selectedTime = { start: day.morning.start, end: day.morning.end };
  }

  pickTime(range: 'morning' | 'afternoon'): void {
    const day = this.availability().find((d) => d.key === this.selectedDayKey());
    if (!day) return;
    this.selectedTime = { start: day[range].start, end: day[range].end };
  }

  saveResult(): void {
    this.statusError = null;
    this.statusMessage = null;

    if (!this.game || (this.sportKey !== 'padel' && this.sportKey !== 'tennis')) {
      return;
    }

    const formatted = this.setScores()
      .filter((s) => s.team1 !== null && s.team2 !== null && s.team1 !== undefined && s.team2 !== undefined)
      .map((s) => `${s.team1}-${s.team2}`)
      .join(', ');

    if (!formatted) {
      this.statusError = 'Introduce al menos un set completo antes de guardar.';
      return;
    }

    this.game = {
      ...this.game,
      result: formatted,
      status: 'completed',
    };
    this.gameUpdated.emit(this.game);
    this.statusMessage = 'Resultado guardado y listo para validación del rival.';
  }

  toggleAvailabilityPanel(): void {
    if (!(this.isPlanned() && !this.hasLocation())) return;
    const next = !this.showAvailabilityPanel();
    this.showAvailabilityPanel.set(next);
    this.showReservationPanel.set(next);
  }

  onCenterChange(centerId: string | null): void {
    this.selectedCenterId = centerId;
    const courts = centerId ? this.courtsByCenter[centerId] || [] : [];
    this.selectedCourt = courts.length ? courts[0] : null;
  }

  onReservationDateChange(dateStr: string | null): void {
    this.selectedReservationDate = dateStr;
  }

  onReservationTimeChange(timeStr: string | null): void {
    this.selectedReservationTime = timeStr;
  }

  sendReservationToRival(): void {
    this.statusError = null;
    this.statusMessage = null;

    if (!this.selectedCenterId || !this.selectedCourt || !this.selectedReservationDate || !this.selectedReservationTime) {
      this.statusError = 'Completa centro, pista, día y hora para enviar la propuesta.';
      return;
    }

    if (this.game) {
      const centerName = this.centers.find((c) => c.id === this.selectedCenterId)?.name || 'Centro';
      this.game = {
        ...this.game,
        location: `${centerName} · ${this.selectedCourt}`,
        date: `${this.selectedReservationDate}T${this.selectedReservationTime}:00`,
      };
      this.gameUpdated.emit(this.game);
      this.statusMessage = 'Propuesta de pista y horario preparada para el rival.';
    }
  }
}
