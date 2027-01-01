import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BackButtonComponent } from '../../components/back-button/back-button.component';
import { parseLocal } from '../../core/logic/dates';
import { fmtDate, fmtDateTime } from '../../core/logic/format';
import { ACTION_LABEL, primaryAction, STATUS_LABEL, statusBadgeClass } from '../../core/logic/game-flow';
import { formatResult } from '../../core/logic/result';
import { GameStatus, GameView } from '../../models/app.interface';
import { toMessage } from '../../services/core/errors';
import { GameService } from '../../services/game/game.service';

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

  readonly statusLabel = STATUS_LABEL;
  readonly statuses = Object.entries(STATUS_LABEL).map(([value, label]) => ({ value: value as GameStatus, label }));
  readonly badge = statusBadgeClass;
  readonly dateTime = fmtDateTime;
  readonly date = fmtDate;
  readonly resultText = formatResult;
  readonly actionLabel = ACTION_LABEL;
  readonly primary = primaryAction;

  readonly all = signal<GameView[]>([]);
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);

  readonly status = signal<GameStatus | ''>('');
  readonly teamId = signal('');

  readonly teams = computed(() => {
    const names = new Map<string, string>();
    for (const game of this.all()) {
      if (!game.my_team_id) continue;
      const team = game.home.id === game.my_team_id ? game.home : game.away;
      names.set(team.id, team.name);
    }
    return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  });

  readonly filtered = computed(() => {
    const status = this.status();
    const teamId = this.teamId();

    const list = this.all().filter((v) => !!v.my_team_id && (!status || v.game.status === status) && (!teamId || v.my_team_id === teamId));

    const when = (v: GameView) => (v.starts_at ? parseLocal(v.starts_at) : parseLocal(v.game.week_start)).getTime();
    const played = status === 'finished' || status === 'walkover';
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
