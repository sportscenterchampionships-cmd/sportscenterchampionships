import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { ACTIVE_SPORTS, SPORT_LABEL } from '../../core/domain/constants';
import { parseLocal } from '../../core/logic/dates';
import { fmtDate, fmtDateTime } from '../../core/logic/format';
import { ACTION_LABEL, primaryAction, STATUS_LABEL, statusBadgeClass } from '../../core/logic/game-flow';
import { formatResult } from '../../core/logic/result';
import { GameView, SportKey } from '../../models/app.interface';
import { toMessage } from '../../services/core/errors';
import { GameService } from '../../services/game/game.service';

type Group = '' | 'todo' | 'upcoming' | 'played' | 'rest';

@Component({
  selector: 'app-games-list',
  standalone: true,
  imports: [FormsModule, RouterLink, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  templateUrl: './games-list.component.html',
  styleUrls: ['./games-list.component.css'],
})
export class GamesListComponent implements OnInit {
  private api = inject(GameService);

  readonly sports = ACTIVE_SPORTS;
  readonly sportLabel = SPORT_LABEL;
  readonly statusLabel = STATUS_LABEL;
  readonly badge = statusBadgeClass;
  readonly dateTime = fmtDateTime;
  readonly date = fmtDate;
  readonly resultText = formatResult;
  readonly actionLabel = ACTION_LABEL;
  readonly primary = primaryAction;

  readonly all = signal<GameView[]>([]);
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);

  // filtros (señales para que el listado se recalcule solo)
  readonly text = signal('');
  readonly sport = signal<SportKey | ''>('');
  readonly group = signal<Group>('');
  readonly club = signal('');

  readonly filtered = computed(() => {
    const q = this.text().trim().toLowerCase();
    const club = this.club().trim().toLowerCase();
    const group = this.group();
    const sport = this.sport();

    const list = this.all().filter((v) => {
      const s = v.game.status;
      if (sport && v.sport !== sport) return false;
      if (q && !`${v.home.name} ${v.away.name} ${v.competition_name}`.toLowerCase().includes(q)) return false;
      if (club && !(v.location ?? '').toLowerCase().includes(club)) return false;
      if (group === 'todo') return v.actions.some((a) => ['propose_booking', 'accept_booking', 'report_result', 'confirm_result'].includes(a)) && v.my_team_id !== null;
      if (group === 'upcoming') return ['scheduled', 'booking_proposed', 'booked'].includes(s);
      if (group === 'played') return s === 'finished' || s === 'walkover';
      if (group === 'rest') return s === 'rest';
      return true;
    });

    const when = (v: GameView) => (v.starts_at ? parseLocal(v.starts_at) : parseLocal(v.game.week_start)).getTime();
    const played = group === 'played';
    return list.sort((a, b) => (played ? when(b) - when(a) : when(a) - when(b)));
  });

  async ngOnInit(): Promise<void> {
    try {
      this.all.set(await this.api.listMine());
    } catch (e) {
      this.error.set(toMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  cta(v: GameView): string | null {
    const a = v.my_team_id ? this.primary(v.actions) : null;
    return a ? this.actionLabel[a] : null;
  }
}
