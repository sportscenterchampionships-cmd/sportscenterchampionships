import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Competition, SportCenter, SportCenterZone } from '../../models/app.interface';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { SportCenterComponent } from '../../components/sport-center/sport-center.component';

@Component({
  selector: 'app-competition-form',
  standalone: true,
  imports: [CommonModule, FormsModule, BackButtonComponent, SportCenterComponent],
  templateUrl: './competition-form.component.html',
  styleUrls: ['./competition-form.component.css'],
})
export class CompetitionFormComponent implements OnInit {
  @Output() saved = new EventEmitter<Competition>();

  competition: Competition = {
    sport_id: null,
    name: '',
    type: null,
    level: null,
    min_teams: null,
    max_teams: null,
    min_players_per_team: null,
    max_players_per_team: null,
    start_date: null,
    end_date: null,
    location: null,
    timezone: 'Europe/Madrid',
    organizer_name: '',
    organizer_email: '',
    organizer_phone: '',
    is_open: true,
    status: 'en_espera',
    back_to_back: false,
    allow_draws: true,
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
    fee_amount: null,
    fee_currency: 'EUR',
    description: '',
    rules_url: '',
    prizes: '',
    banner_url: '',
    is_public: true,
    is_private: false,
    access_code: null,
  };

  saving = false;
  error: string | null = null;
  success = false;

  selectedCenter?: SportCenter;
  selectedZone?: SportCenterZone | null;

  ngOnInit(): void {
    const state = history.state as { competition?: Partial<Competition> } | undefined;
    const comp = state?.competition;

    if (comp) {
      this.competition = {
        ...this.competition,
        id: comp.id,
        sport_id: comp.sport_id ?? null,
        name: comp.name ?? '',
        type: comp.type ?? null,
        level: comp.level ?? null,
        start_date: comp.start_date ?? null,
        location: comp.location ?? null,
        is_open: comp.is_open ?? true,
        is_private: comp.is_private ?? false,
        access_code: comp.access_code ?? null,
      };
    }
  }

  onCenterZoneSelected(sel: { center: SportCenter; zone: SportCenterZone | null }): void {
    this.selectedCenter = sel.center;
    this.selectedZone = sel.zone;
    this.competition.location = sel.zone?.id ?? sel.center.id ?? null;
  }

  async save(): Promise<void> {
    this.error = null;
    this.success = false;
    this.saving = true;

    try {
      const payload: Competition = { ...this.competition };

      if (!payload.name || !payload.name.trim()) {
        throw new Error('Indica el nombre de la competición');
      }

      if (!payload.is_private) {
        payload.access_code = null;
      } else {
        const code = String(payload.access_code ?? '').trim();
        if (!/^\d{6}$/.test(code)) {
          throw new Error('Introduce un código de acceso de 6 cifras');
        }
        payload.access_code = code;
      }

      (Object.keys(payload) as Array<keyof Competition>).forEach((key) => {
        if (payload[key] === '') {
          (payload[key] as unknown) = null;
        }
      });

      this.competition = payload;
      this.saved.emit(payload);
      this.success = true;
    } catch (e: unknown) {
      this.error = e instanceof Error ? e.message : 'Error al guardar';
    } finally {
      this.saving = false;
    }
  }
}
