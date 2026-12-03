import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SPORT_IMAGE } from '../../../core/domain/constants';
import { fmtDate, fmtDateTime } from '../../../core/logic/format';
import { ACTION_LABEL, primaryAction, STATUS_LABEL, statusBadgeClass } from '../../../core/logic/game-flow';
import { formatResult } from '../../../core/logic/result';
import { GameView } from '../../../models/app.interface';

@Component({
  selector: 'app-game-card',
  standalone: true,
  imports: [NgClass, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './game-card.component.html',
  styleUrls: ['./game-card.component.css'],
})
export class GameCardComponent {
  @Input({ required: true }) game!: GameView;

  get image(): string {
    return SPORT_IMAGE[this.game.sport];
  }
  get statusLabel(): string {
    return STATUS_LABEL[this.game.game.status];
  }
  get statusClass(): string {
    return statusBadgeClass(this.game.game.status);
  }
  get when(): string {
    return this.game.starts_at ? fmtDateTime(this.game.starts_at) : `Semana del ${fmtDate(this.game.game.week_start)}`;
  }
  get result(): string {
    return formatResult(this.game.game.result);
  }
  get cta(): string | null {
    const a = primaryAction(this.game.actions);
    return a ? ACTION_LABEL[a] : null;
  }
  get isMine(): boolean {
    return this.game.my_team_id !== null;
  }
}
