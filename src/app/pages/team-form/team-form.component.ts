import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DayAvailability, SportCenter, SportCenterZone, Team } from '../../models/app.interface';
import { TeamAvailabilityComponent } from '../team-availability/team-availability.component';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { SportCenterComponent } from '../../components/sport-center/sport-center.component';

export interface PlayerOption {
  id: number | string;
  name: string;
}

export interface TeamFormModel {
  id?: number;
  name: string;
  gender: 'mixed' | 'male' | 'female' | '';
  level: string;
  category: string;
  sport_id: number | null;
  max_players: number | null;
  image: string;
  center_id?: number | string | null;
  players: PlayerOption[];
  availability?: DayAvailability[];
}

const LEVELS = ['Principiante', 'Intermedio', 'Avanzado', 'Competición'];

@Component({
  selector: 'app-team-form',
  standalone: true,
  imports: [CommonModule, FormsModule, TeamAvailabilityComponent, BackButtonComponent, SportCenterComponent],
  templateUrl: './team-form.component.html',
  styleUrls: ['./team-form.component.css'],
})
export class TeamFormComponent implements OnInit {
  @Input() team: TeamFormModel = {
    name: '',
    gender: 'mixed',
    level: 'Principiante',
    category: '',
    sport_id: null,
    max_players: null,
    image: '',
    center_id: null,
    players: [],
  };

  @Output() teamSaved = new EventEmitter<TeamFormModel>();
  @Output() cancelled = new EventEmitter<void>();

  private router = inject(Router);

  levels = LEVELS;

  availablePlayers: PlayerOption[] = [
    { id: 1, name: 'Juan Pérez' },
    { id: 2, name: 'María López' },
    { id: 3, name: 'Carlos Ruiz' },
    { id: 4, name: 'Laura Gómez' },
  ];

  playerSearch = '';
  errorMessage: string | null = null;
  savedMessage: string | null = null;

  ngOnInit(): void {
    const state = (typeof window !== 'undefined' && window.history?.state)
      ? (window.history.state as { team?: Team })
      : undefined;

    if (state?.team) {
      this.team = {
        ...this.team,
        id: state.team.id,
        name: state.team.name ?? '',
        gender: (state.team.gender as TeamFormModel['gender']) ?? 'mixed',
        sport_id: state.team.sport_id ?? null,
        image: state.team.image ?? '',
      };
    }
  }

  get filteredPlayers(): PlayerOption[] {
    const q = this.playerSearch.trim().toLowerCase();
    const selectedIds = new Set(this.team.players.map((p) => p.id));

    return this.availablePlayers.filter((p) => {
      if (selectedIds.has(p.id)) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q);
    });
  }

  selectLevel(level: string): void {
    this.team.level = level;
  }

  onCenterSelected(sel: { center: SportCenter; zone: SportCenterZone | null }): void {
    this.team.center_id = sel.zone?.id ?? sel.center.id ?? null;
  }

  addPlayer(player: PlayerOption): void {
    if (this.team.players.some((p) => p.id === player.id)) return;
    this.team.players = [...this.team.players, player];
    this.playerSearch = '';
  }

  removePlayer(playerId: number | string): void {
    this.team.players = this.team.players.filter((p) => p.id !== playerId);
  }

  onAvailabilityChange(days: DayAvailability[]): void {
    this.team.availability = days;
  }

  submit(): void {
    this.errorMessage = null;
    this.savedMessage = null;

    const trimmedName = this.team.name.trim();
    if (!trimmedName) {
      this.errorMessage = 'El nombre del equipo es obligatorio.';
      return;
    }

    const payload: TeamFormModel = {
      ...this.team,
      name: trimmedName,
    };

    this.team = payload;
    this.teamSaved.emit(payload);
    this.savedMessage = 'Equipo preparado correctamente.';
  }

  cancel(): void {
    this.cancelled.emit();
    this.router.navigate(['/dashboard']);
  }
}
